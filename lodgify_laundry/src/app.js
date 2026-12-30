// Cœur du module : prévient les blanchisseries à chaque départ Lodgify,
// pour un ou plusieurs logements regroupés en lieux.
//
// - Un passage toutes les heures : correctifs et annulations envoyés dans
//   l'heure ; nouveaux ramassages annoncés les jours ouvrés, dans la plage
//   d'envoi (9 h – 19 h par défaut). Signal healthchecks.io à chaque passage.
// - Interface web servie par Home Assistant (Ingress) : état, stock, logements,
//   lieux, articles, calculs, calendrier, réglages, journal.
// - Données : magasin clé-valeur (env.STATE), un fichier JSON dans /data.

import { calendarResponse, clearCalendarCache } from './calendar.js';
import { inSendWindow, loadConfig, saveConfig, siteProperties } from './config.js';
import { addDays, formatDay, hourIn, isLaundryDay, laundryDaysAfter, normalizeBooking, todayIn } from './linen.js';
import { afterRun, haNotify, notifyRunFailed } from './homeassistant.js';
import { smsHookParams } from './brevoHook.js';
import { archiveLots, moveNote, moveWashes } from './lots.js';
import { duePickups, isNeedWarning, needLines, pickupOverride, planSite, renderPickupCancellation, renderPickups } from './planning.js';
import { handleUi } from './ui.js';

const LODGIFY = 'https://api.lodgify.com';
const PAGE_SIZE = 50;
const MAX_PAGES = 10;
export const PICKUP_PREFIX = 'pickup:';
const RETENTION_DAYS = 30;
export const LOG_PREFIX = 'log:';
const LOG_TTL = 90 * 86400;
export const LAST_RUN_KEY = 'meta:lastRun';
const LAST_ALERTS_KEY = 'meta:lastAlerts';

// --- Lodgify ---------------------------------------------------------------------

const RETRIES = 4;
const LODGIFY_CACHE_KEY = 'cache:lodgify';
const LODGIFY_CACHE_FRESH_MS = 5 * 60 * 1000; // l'interface réutilise les données de moins de 5 min
const LODGIFY_CACHE_TTL = 24 * 3600; // secours si Lodgify refuse (429) : données de moins de 24 h

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Erreur passagère (Lodgify injoignable, lent, limité ou en panne) : un nouvel essai a des chances de passer. */
const transientError = (message) => Object.assign(new Error(message), { transient: true });

/**
 * Appel Lodgify, avec nouvelles tentatives espacées si Lodgify limite le débit (429),
 * flanche (5xx), ne répond pas à temps ou si la connexion échoue.
 */
async function lodgifyGet(env, url, label) {
  const base = Number(env.LODGIFY_RETRY_MS ?? 1000);
  const timeoutMs = Number(env.LODGIFY_TIMEOUT_MS ?? 30000);
  for (let attempt = 1; ; attempt += 1) {
    let res;
    try {
      res = await fetch(url, {
        headers: { 'X-ApiKey': env.LODGIFY_API_KEY, Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      // Délai dépassé, coupure réseau, DNS… : on réessaie comme pour un 5xx
      const why = err?.name === 'TimeoutError' || err?.name === 'AbortError'
        ? `pas de réponse en ${Math.round(timeoutMs / 1000)} s`
        : `connexion impossible (${err?.cause?.code ?? err?.message ?? err})`;
      if (attempt >= RETRIES) throw transientError(`Lodgify ${label} : ${why} après ${RETRIES} essais`);
      await sleep(base * 2 ** (attempt - 1));
      continue;
    }
    if (res.ok) return res.json();
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable) throw new Error(`Lodgify ${label} : HTTP ${res.status}`);
    if (attempt >= RETRIES) throw transientError(`Lodgify ${label} : HTTP ${res.status}`);
    const after = Number(res.headers.get('retry-after'));
    await sleep(Number.isFinite(after) && after > 0 ? Math.min(after, 20) * 1000 : base * 2 ** (attempt - 1));
  }
}

async function lodgifyList(env, path, params = {}) {
  const items = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url = new URL(path, LODGIFY);
    for (const [k, v] of Object.entries({ page, size: PAGE_SIZE, ...params })) url.searchParams.set(k, String(v));
    const data = await lodgifyGet(env, url, `${path} ${params.stayFilter ?? ''}`.trim());
    const batch = Array.isArray(data) ? data : (data.items ?? data.Items ?? []);
    items.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return items;
}

export async function fetchProperties(env) {
  const list = await lodgifyList(env, '/v2/properties');
  return list
    .map((p) => ({ id: String(p.id ?? p.Id ?? ''), name: String(p.name ?? p.Name ?? '') }))
    .filter((p) => p.id);
}

/**
 * Séjours en cours + à venir + départs des derniers jours (linge sale peut-être
 * pas encore ramassé). Le filtre « Current » de Lodgify peut exclure une
 * réservation qui part aujourd'hui : on interroge donc les départs par date.
 * Appels l'un après l'autre : Lodgify refuse les rafales (429).
 */
export async function fetchBookings(env, today, daysBack = 3) {
  const common = { includeCount: true, includeTransactions: false, includeExternal: true, includeQuoteDetails: false, trash: false };
  const filters = [
    { stayFilter: 'Current' },
    { stayFilter: 'Upcoming' },
    ...Array.from({ length: daysBack + 1 }, (_, i) => ({ stayFilter: 'DepartureDate', stayFilterDate: addDays(today, -i) })),
  ];
  const byId = new Map();
  for (const f of filters) {
    for (const raw of await lodgifyList(env, '/v2/reservations/bookings', { ...common, ...f })) {
      const b = normalizeBooking(raw);
      if (b) byId.set(b.id, b);
    }
  }
  return [...byId.values()];
}

/** Liste des logements pour l'interface : depuis le cache s'il existe, sinon Lodgify. */
export async function cachedProperties(env) {
  const cached = await env.STATE.get(LODGIFY_CACHE_KEY, 'json').catch(() => null);
  if (cached && Date.now() - new Date(cached.fetchedAt) < LODGIFY_CACHE_FRESH_MS) return cached.properties;
  try {
    return await fetchProperties(env);
  } catch (err) {
    if (cached) return cached.properties;
    throw err;
  }
}

/** Message lisible pour une erreur Lodgify. */
export function lodgifyErrorText(message) {
  return /HTTP 429/.test(message)
    ? `Lodgify limite le nombre d'appels et refuse pour l'instant (HTTP 429). Réessaie dans une minute. (${message})`
    : `Lodgify ne répond pas : ${message}`;
}

/**
 * Logements et réservations Lodgify, mis en cache dans le magasin.
 * - fresh : toujours interroger Lodgify (passages planifiés et manuels) ;
 * - sinon (interface, calendrier) : cache de moins de 5 min, et en cas de refus
 *   de Lodgify, dernières données connues (moins de 24 h), signalées comme anciennes.
 */
export async function fetchLodgify(env, today, daysBack, { fresh = false, now = new Date(), maxAgeMs = LODGIFY_CACHE_FRESH_MS } = {}) {
  const cached = await env.STATE.get(LODGIFY_CACHE_KEY, 'json').catch(() => null);
  const usable = cached && cached.today === today && cached.daysBack >= daysBack;
  if (!fresh && usable && now - new Date(cached.fetchedAt) < maxAgeMs) return { ...cached, stale: false };
  try {
    const properties = await fetchProperties(env);
    const bookings = await fetchBookings(env, today, daysBack);
    const data = { today, daysBack, fetchedAt: now.toISOString(), properties, bookings };
    await env.STATE.put(LODGIFY_CACHE_KEY, JSON.stringify(data), { expirationTtl: LODGIFY_CACHE_TTL }).catch(() => {});
    return { ...data, stale: false };
  } catch (err) {
    if (!fresh && usable) return { ...cached, stale: true, error: err.message };
    throw err;
  }
}

// --- Envois (Brevo) -----------------------------------------------------------------

const BREVO_RETRIES = 3;
// Codes où Brevo n'a pas traité la demande : on peut la renvoyer sans risque de doublon
const BREVO_RETRY_STATUS = new Set([429, 502, 503, 504]);

/**
 * Appel Brevo. Un refus passager (débit limité, passerelle indisponible, connexion
 * impossible) est réessayé quelques secondes plus tard ; s'il persiste, l'erreur est
 * marquée passagère pour que le passage planifié soit refait plus tard.
 */
export async function brevo(env, path, body, method = 'POST') {
  if (!env.BREVO_API_KEY) throw new Error('Brevo : clé API absente (onglet Configuration du module dans Home Assistant)');
  const base = Number(env.BREVO_RETRY_MS ?? 2000);
  for (let attempt = 1; ; attempt += 1) {
    let res;
    try {
      res = await fetch(`https://api.brevo.com/v3${path}`, {
        method,
        headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(20000),
      });
    } catch (err) {
      // Délai dépassé : Brevo a peut-être envoyé le mail, on ne le renvoie pas tout de suite
      const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      if (timeout || attempt >= BREVO_RETRIES) throw transientError(`Brevo ${path} : ${timeout ? 'pas de réponse en 20 s' : `connexion impossible (${err?.cause?.code ?? err?.message ?? err})`}`);
      await sleep(base * 2 ** (attempt - 1));
      continue;
    }
    const text = await res.text();
    if (res.ok) {
      try { return text ? JSON.parse(text) : {}; } catch { return {}; }
    }
    const message = `Brevo ${path} : HTTP ${res.status} ${text}`;
    if (!BREVO_RETRY_STATUS.has(res.status) && res.status < 500) throw new Error(message);
    if (!BREVO_RETRY_STATUS.has(res.status) || attempt >= BREVO_RETRIES) throw transientError(message);
    const after = Number(res.headers.get('retry-after'));
    await sleep(Number.isFinite(after) && after > 0 ? Math.min(after, 20) * 1000 : base * 2 ** (attempt - 1));
  }
}

/** Explication lisible d'une erreur Brevo. */
export function brevoErrorText(message) {
  const m = String(message);
  if (/clé API absente/.test(m)) return m;
  if (/HTTP 401/.test(m) && /ip/i.test(m)) return `Brevo refuse l'adresse IP de ta connexion : autorise-la dans Brevo → Paramètres → Sécurité → Adresses IP autorisées (ou désactive ce blocage). (${m})`;
  if (/HTTP 401/.test(m)) return `Clé API Brevo refusée : vérifie-la ou crée-en une nouvelle (Brevo → SMTP & API → Clés API), puis mets à jour l'option du module. (${m})`;
  if (/HTTP 403/.test(m)) return `Brevo bloque l'envoi : compte non activé ou suspendu, ou IP non autorisée. (${m})`;
  if (/HTTP 400/.test(m) && /sender/i.test(m)) return `Adresse d'expédition refusée par Brevo : elle doit appartenir à un domaine authentifié ou à un expéditeur validé. (${m})`;
  if (/HTTP 429/.test(m)) return `Brevo limite le débit : réessaie dans une minute. (${m})`;
  if (/HTTP 5\d\d/.test(m)) return `Brevo est momentanément indisponible. (${m})`;
  if (/fetch failed|ENOTFOUND|ECONN|timeout|aborted/i.test(m)) return `Brevo injoignable depuis Home Assistant : vérifie la connexion internet. (${m})`;
  return m;
}

/**
 * Vérifie la clé Brevo sans rien envoyer : compte, crédits, expéditeurs et
 * domaine de l'adresse d'expédition.
 */
export async function checkBrevo(env, general) {
  const account = await brevo(env, '/account', null, 'GET');
  const [senders, domains] = await Promise.all([
    brevo(env, '/senders', null, 'GET').catch(() => ({ senders: [] })),
    brevo(env, '/senders/domains', null, 'GET').catch(() => ({ domains: [] })),
  ]);
  const from = String(general.mailFrom || '').toLowerCase();
  const domain = from.split('@')[1] ?? '';
  const sender = (senders.senders ?? []).find((x) => String(x.email).toLowerCase() === from);
  const dom = (domains.domains ?? []).find((d) => String(d.domain_name ?? d.domainName ?? d.name ?? '').toLowerCase() === domain);
  return {
    email: account.email,
    company: account.companyName,
    plans: (account.plan ?? []).map((pl) => ({ type: pl.type, credits: pl.credits, creditsType: pl.creditsType })),
    from,
    senderActive: sender ? sender.active !== false : null,
    domain,
    domainAuthenticated: dom ? Boolean(dom.authenticated ?? dom.verified) : null,
  };
}

/** Mail de test, journalisé comme les autres envois. */
export async function sendTestMail(env, general, to, by = '') {
  if (!general.mailFrom) throw new Error('Adresse d\'expédition non configurée (Réglages)');
  const at = new Date();
  const msg = {
    subject: 'Test – Lodgify Laundry',
    text: `Bonjour,\n\nCe mail de test confirme que l'envoi par Brevo fonctionne depuis le module Lodgify Laundry.\n\nExpéditeur : ${general.mailFromName || 'Blanchisserie'} <${general.mailFrom}>\nEnvoyé le : ${at.toISOString()}${by ? `\nDemandé par : ${by}` : ''}\n\nAucune action n'est nécessaire.`,
  };
  msg.html = `<p>${msg.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>')}</p>`;
  const res = await brevo(env, '/smtp/email', {
    sender: { email: general.mailFrom, name: general.mailFromName || 'Blanchisserie' },
    to: [{ email: to }],
    replyTo: { email: general.mailFrom },
    subject: msg.subject,
    htmlContent: msg.html,
    textContent: msg.text,
  });
  await logSent(env, { kind: 'test', channel: 'email', messageId: res.messageId ?? null, to: [to], subject: msg.subject, text: msg.text }).catch(() => {});
  return { messageId: res.messageId ?? null };
}

export async function logSent(env, { ttl = LOG_TTL, ...entry }) {
  const at = new Date().toISOString();
  const key = `${LOG_PREFIX}${at}:${Math.random().toString(36).slice(2, 8)}`;
  await env.STATE.put(key, JSON.stringify({ at, ...entry, ttl }), { expirationTtl: ttl });
  if (entry.channel === 'sms') await notifySms(env, entry).catch(() => {});
  return key;
}

/** Notification Home Assistant à chaque SMS envoyé (ou refusé), quel qu'en soit le motif. */
async function notifySms(env, entry) {
  const ha = (await loadConfig(env)).general.ha;
  if (!ha.service || !ha.notify.smsSent) return;
  const who = entry.toName ?? entry.to?.[0] ?? '';
  const what = String(entry.subject ?? '').replace(/^SMS( envoyé| manuel · | · )?/, '').trim();
  await haNotify(env, ha.service, {
    title: `${entry.failed ? '⚠️ SMS non envoyé' : 'SMS envoyé'}${who ? ` · ${who}` : ''}`,
    message: [what, String(entry.text ?? '').slice(0, 300)].filter(Boolean).join('\n'),
    tag: `ll-sms-${Date.now().toString(36)}`,
  });
}

export async function loadLog(env, limit = 30) {
  const page = await env.STATE.list({ prefix: LOG_PREFIX });
  const names = page.keys.map((k) => k.name).sort().reverse().slice(0, limit);
  return (await Promise.all(names.map(async (n) => {
    const e = await env.STATE.get(n, 'json');
    return e ? { ...e, key: n } : null;
  }))).filter(Boolean);
}

// --- Suivi des envois (événements Brevo) ---------------------------------------------

// [ton, libellé, rang] : le rang ordonne le parcours (plus haut = plus avancé)
const EMAIL_EVENTS = {
  requests: ['neutral', 'Accepté par Brevo', 1], deferred: ['warn', 'Différé, Brevo réessaie', 2],
  delivered: ['ok', 'Délivré', 3], loadedByProxy: ['ok', 'Ouvert (via un service de confidentialité)', 4],
  opened: ['ok', 'Ouvert', 5], clicks: ['ok', 'Lien cliqué', 6], unsubscribed: ['warn', 'Désabonné', 7],
  softBounces: ['warn', 'Rejet temporaire', 8], hardBounces: ['bad', 'Rejeté', 9], bounces: ['bad', 'Rejeté', 9],
  invalid: ['bad', 'Adresse invalide', 9], blocked: ['bad', 'Bloqué par Brevo', 9], spam: ['bad', 'Signalé comme indésirable', 9],
  error: ['bad', 'Erreur', 9],
};
const SMS_EVENTS = {
  sent: ['neutral', 'Envoyé', 1], accepted: ['neutral', 'Accepté par l’opérateur', 2], delivered: ['ok', 'Délivré', 3],
  replies: ['info', 'Réponse', 4], unsubscription: ['warn', 'Désabonnement (STOP)', 7], skipped: ['warn', 'Ignoré', 7],
  softBounces: ['warn', 'Non délivré (temporaire)', 8], hardBounces: ['bad', 'Non délivré', 9], bounces: ['bad', 'Non délivré', 9],
  rejected: ['bad', 'Refusé', 9], blocked: ['bad', 'Bloqué', 9],
};
const FINAL_EMAIL = new Set(['opened', 'clicks', 'hardBounces', 'bounces', 'invalid', 'blocked', 'spam', 'error', 'unsubscribed']);
const FINAL_SMS = new Set(['delivered', 'replies', 'hardBounces', 'bounces', 'rejected', 'blocked', 'skipped', 'unsubscription']);

/** État résumé : le pire problème s'il y en a un, sinon l'étape la plus avancée. */
function deliveryStatus(events, table) {
  if (!events.length) return null;
  const ranked = events.map((e) => ({ e, d: table[e.event] ?? ['neutral', e.event, 0] }));
  const bad = ranked.filter((r) => r.d[0] === 'bad');
  const pick = (bad.length ? bad : ranked).reduce((a, b) => (b.d[2] >= a.d[2] ? b : a));
  return { tone: pick.d[0], label: pick.d[1], event: pick.e.event };
}

/**
 * Événements Brevo d'un envoi du journal (mail ou SMS), avec un état résumé.
 * Le résultat est mémorisé dans l'entrée du journal pour l'afficher sans rappeler Brevo.
 */
/**
 * Événements Brevo d'un SMS. Le filtre par numéro de l'API n'est pas fiable selon le
 * format (« 336… », « 00336… ») : on essaie plusieurs requêtes sur la période de
 * l'envoi, puis sans filtre de numéro, et on garde les événements de ce messageId.
 */
async function smsEvents(env, entry) {
  // Événements reçus en direct par le webhook : rien à demander à l'API (en retard)
  if (entry.hookEvents?.length) return { events: entry.hookEvents, diag: 'Reçu en direct de Brevo.' };
  const ids = new Set([entry.messageId, entry.reference].filter((x) => x != null && x !== '').map(String));
  // Identifiants numériques longs : Brevo peut les arrondir (nombre JSON) → on compare aussi le début
  const near = (a, b) => /^\d{14,}$/.test(a) && /^\d{14,}$/.test(b) && a.length === b.length && a.slice(0, 13) === b.slice(0, 13);
  const isMine = (e) => { const m = String(e.messageId ?? ''); return ids.has(m) || [...ids].some((x) => near(x, m)); };
  const norm = (p) => String(p ?? '').replace(/\D/g, '').replace(/^00/, '');
  const digits = norm(entry.trackPhone ?? entry.to?.[0]);
  // « days » (jours passés, aujourd'hui compris) plutôt que startDate/endDate : Brevo refuse
  // une date de fin postérieure à sa date du jour, et son fuseau n'est pas connu.
  // Brevo : « days » n'inclut pas les événements du jour, et une date de fin
  // postérieure à sa date du jour est refusée → période explicite jusqu'à aujourd'hui (UTC).
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  const range = `startDate=${day(new Date(entry.at).getTime() - 86400e3)}&endDate=${day(Date.now())}&limit=100&sort=desc`;
  const days = Math.min(90, Math.max(2, Math.ceil((Date.now() - new Date(entry.at)) / 86400e3) + 2));
  const tries = [
    digits ? `phoneNumber=${encodeURIComponent(digits)}&${range}` : null,
    range, `${range}&offset=100`,
    digits ? `phoneNumber=${encodeURIComponent(digits)}&days=${days}&limit=100&sort=desc` : null,
  ].filter(Boolean);
  const seen = new Map();
  let lastErr = null;
  let ok = 0;
  for (const q of tries) {
    let data;
    try {
      data = await brevo(env, `/transactionalSMS/statistics/events?${q}`, null, 'GET');
      ok += 1;
    } catch (err) {
      lastErr = err;
      continue;
    }
    const all = data?.events ?? [];
    for (const e of all) seen.set(`${e.messageId}|${e.event}|${e.date}`, e);
    const mine = all.filter(isMine);
    if (mine.length) return { events: mine, diag: '' };
    if (q.startsWith('startDate') && !q.includes('offset') && all.length < 100) { tries.splice(tries.indexOf(`${range}&offset=100`), 1); } // rien à paginer
  }
  if (!ok && lastErr) throw lastErr;
  // Dernier recours : même numéro, dans l'heure qui suit l'envoi, un seul SMS dans ce créneau
  const sent = new Date(entry.at).getTime();
  const byPhone = [...seen.values()].filter((e) => digits && norm(e.phoneNumber) === digits
    && new Date(e.date).getTime() >= sent - 5 * 60e3 && new Date(e.date).getTime() <= sent + 3600e3);
  const msgIds = new Set(byPhone.map((e) => String(e.messageId)));
  if (byPhone.length && msgIds.size === 1) return { events: byPhone, diag: `Retrouvé par numéro et heure (identifiant Brevo de l’événement : ${[...msgIds][0]}).` };
  const latest = [...seen.values()].map((e) => String(e.date)).sort().at(-1);
  const sample = [...seen.values()].slice(0, 3).map((e) => `${e.event} ${String(e.date).slice(0, 16)} · id ${e.messageId} · …${norm(e.phoneNumber).slice(-2)}`).join(' ; ');
  return { events: [], diag: `Brevo a renvoyé ${seen.size} événement${seen.size > 1 ? 's' : ''} SMS sur la période, aucun avec l’identifiant ${[...ids].join(' / ')}${latest ? ` (le plus récent date du ${latest.slice(0, 16).replace('T', ' à ')} UTC)` : ''}.${sample ? ` Exemples : ${sample}.` : ''}` };
}

export async function deliveryEvents(env, key) {
  const entry = await env.STATE.get(key, 'json');
  if (!entry?.messageId) return { entry, events: [], status: null };
  const sms = entry.channel === 'sms';
  let events;
  let diag = '';
  if (sms) {
    ({ events, diag } = await smsEvents(env, entry));
  } else {
    const data = await brevo(env, `/smtp/statistics/events?messageId=${encodeURIComponent(entry.messageId)}&days=90&limit=100&sort=asc`, null, 'GET');
    events = data.events ?? [];
  }
  const table = sms ? SMS_EVENTS : EMAIL_EVENTS;
  const list = events
    .map((e) => ({ date: e.date, event: e.event, who: e.email ?? (e.phoneNumber ? `+${String(e.phoneNumber).replace(/^\+/, '')}` : ''), reason: e.reason ?? '', reply: e.reply ?? '',
      tone: (table[e.event] ?? ['neutral'])[0], label: (table[e.event] ?? [null, e.event])[1] }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  // L'état résumé suit les destinataires principaux (pas la copie à soi-même)
  const primary = (entry.primaryTo ?? []).map((x) => x.toLowerCase());
  const main = primary.length ? list.filter((e) => primary.includes(String(e.who).toLowerCase())) : [];
  const status = deliveryStatus(main.length ? main : list, table);
  if (status) {
    const final = (sms ? FINAL_SMS : FINAL_EMAIL).has(status.event);
    const age = (Date.now() - new Date(entry.at)) / 1000;
    await env.STATE.put(key, JSON.stringify({ ...entry, status, statusFinal: final, checkedAt: new Date().toISOString() }), {
      expirationTtl: Math.max(60, Math.round((entry.ttl ?? LOG_TTL) - age)),
    }).catch(() => {});
  }
  return { entry, events: list, status, diag };
}

/** Enregistre les événements d'un SMS reçus par le webhook (voir brevoHook.js). */
export async function saveHookEvents(env, entry, hookEvents) {
  const { key, ...rest } = entry;
  const list = hookEvents.map((e) => ({ ...e, tone: (SMS_EVENTS[e.event] ?? ['neutral'])[0], label: (SMS_EVENTS[e.event] ?? [null, e.event])[1] }));
  const status = deliveryStatus(list, SMS_EVENTS);
  const age = (Date.now() - new Date(rest.at)) / 1000;
  await env.STATE.put(key, JSON.stringify({ ...rest, hookEvents, ...(status ? { status, statusFinal: FINAL_SMS.has(status.event) } : {}), checkedAt: new Date().toISOString() }), {
    expirationTtl: Math.max(60, Math.round((rest.ttl ?? LOG_TTL) - age)),
  });
  return status;
}

/** Met à jour l'état des envois récents (3 jours) encore en cours, après chaque passage. */
export async function refreshDeliveries(env, { max = 10, filter = () => true, minAgeMs = 0 } = {}) {
  const log = await loadLog(env, 40);
  const since = Date.now() - 3 * 86400e3;
  // minAgeMs : ne pas réinterroger Brevo pour une entrée vérifiée il y a peu
  const todo = log.filter((e) => e.messageId && !e.statusFinal && new Date(e.at) >= since && filter(e)
    && (!minAgeMs || !e.checkedAt || Date.now() - new Date(e.checkedAt) >= minAgeMs)).slice(0, max);
  for (const e of todo) await deliveryEvents(env, e.key).catch((err) => console.error('Suivi Brevo :', err.message));
}

export async function sendMail(env, general, { to, cc = [] }, msg, meta) {
  if (!to.length) return;
  if (!general.mailFrom) throw new Error('Adresse d\'expédition non configurée (Réglages généraux)');
  const res = await brevo(env, '/smtp/email', {
    sender: { email: general.mailFrom, name: general.mailFromName || 'Blanchisserie' },
    to: to.map((email) => ({ email })),
    ...(cc.length ? { cc: cc.map((email) => ({ email })) } : {}),
    replyTo: { email: general.mailFrom },
    subject: msg.subject,
    htmlContent: msg.html,
    textContent: msg.text,
  });
  const messageId = res?.messageId ?? res?.messageIds?.[0] ?? null;
  await logSent(env, { ...meta, channel: 'email', messageId, to: [...to, ...cc], primaryTo: to, subject: msg.subject, text: msg.text }).catch(() => {});
}

async function notifyLaundry(env, general, site, msg, kind) {
  await sendMail(env, general, { to: site.laundry.to, cc: site.laundry.cc }, msg, { kind, siteId: site.id, siteName: site.name });
  if (site.laundry.smsTo && site.laundry.smsSender) {
    // Le mail est parti : un SMS refusé (crédits épuisés, expéditeur refusé…) ne doit pas
    // faire échouer le passage, sinon le mail serait renvoyé à chaque passage.
    const meta = { kind: `${kind}-sms`, channel: 'sms', siteId: site.id, siteName: site.name, to: [site.laundry.smsTo], toName: `Blanchisserie · ${site.name}`, text: msg.sms };
    try {
      const hookP = await smsHookParams(env);
      const res = await brevo(env, '/transactionalSMS/sms', {
        sender: site.laundry.smsSender,
        recipient: site.laundry.smsTo,
        content: msg.sms,
        type: 'transactional',
        ...hookP.body,
      });
      await logSent(env, { ...meta, subject: { annonce: 'SMS · annonce du ramassage', correctif: 'SMS · correctif du ramassage', annulation: 'SMS · annulation du ramassage' }[kind] ?? 'SMS envoyé', messageId: res?.messageId != null ? String(res.messageId) : null, reference: res?.reference ?? null, ...hookP.log,
        smsCount: res?.smsCount ?? null, remainingCredits: res?.remainingCredits ?? null }).catch(() => {});
    } catch (err) {
      console.error('SMS non envoyé :', err.message);
      await logSent(env, { ...meta, subject: `SMS non envoyé : ${brevoErrorText(err.message)}`, failed: true }).catch(() => {});
    }
  }
}

// --- Registre des ramassages annoncés -------------------------------------------

export async function loadRegistry(env) {
  const entries = new Map();
  let cursor;
  do {
    const page = await env.STATE.list({ prefix: PICKUP_PREFIX, cursor });
    for (const key of page.keys) {
      const value = await env.STATE.get(key.name, 'json');
      if (value) entries.set(key.name.slice(PICKUP_PREFIX.length), value);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return entries;
}

export const regKey = (siteId, date) => `${siteId}:${date}`;

// --- Ajustements manuels (fusions, ramassages gérés à la main, linge, retour, mail) ----------

export const ADJUST_PREFIX = 'adjust:';

/** { merges: [{ id, ids: [réservations], at, by }], overrides: { <réservation>: {...} } } */
export async function loadAdjust(env, siteId) {
  const a = await env.STATE.get(ADJUST_PREFIX + siteId, 'json').catch(() => null);
  return { merges: Array.isArray(a?.merges) ? a.merges : [], overrides: a?.overrides && typeof a.overrides === 'object' ? a.overrides : {}, outFixes: Array.isArray(a?.outFixes) ? a.outFixes : [] };
}

export async function saveAdjust(env, siteId, adjust) {
  await env.STATE.put(ADJUST_PREFIX + siteId, JSON.stringify(adjust));
}

async function remember(env, siteId, pickup, nowIso, previous, { unsent = false } = {}) {
  const expires = new Date(`${pickup.date}T00:00:00Z`).getTime() / 1000 + RETENTION_DAYS * 86400;
  await env.STATE.put(
    PICKUP_PREFIX + regKey(siteId, pickup.date),
    JSON.stringify({
      siteId,
      date: pickup.date,
      departures: pickup.departures.map((s) => s.id),
      // Instantané des séjours (pour la vue Lots, une fois les réservations passées)
      stays: pickup.departures.map((s) => ({ id: s.id, guestName: s.guestName ?? '', propertyName: s.propertyName, arrival: s.arrival, departure: s.departure, setup: s.setup })),
      items: pickup.items,
      returnBy: pickup.returnBy,
      fingerprint: pickup.fingerprint,
      overrideAt: pickup.override?.at ?? null,
      notifiedAt: previous?.notifiedAt ?? nowIso,
      updatedAt: nowIso,
      // Changement enregistré ici sans que la blanchisserie en soit prévenue
      ...(unsent ? { unsent: true } : {}),
    }),
    { expiration: Math.max(Math.floor(expires), Math.floor(Date.now() / 1000) + 3600) },
  );
}

/**
 * Change à la main la date d'un ramassage (ou la rétablit). La date calculée est
 * gardée (« prévu initialement le … »). Déjà annoncé : l'annonce suit la nouvelle
 * date dans le registre et un correctif part à la blanchisserie.
 * @returns { from, to, reset }
 */
export async function movePickup(env, { siteId, anchor, date, by = '' }) {
  const state = await loadState(env);
  const plan = state.plans.find((pl) => pl.site.id === siteId);
  const p = plan?.pickups.find((x) => x.departures.some((s) => String(s.id) === String(anchor)));
  if (!p) throw new Error('Ramassage introuvable');
  const original = p.originalDate ?? p.date;
  const target = date || original;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(target)) throw new Error('Date invalide');
  if (target < state.today) throw new Error('La date est passée');
  if (target > addDays(state.today, 180)) throw new Error('Date trop lointaine');
  const last = p.departures.reduce((m, s) => (s.departure > m ? s.departure : m), '');
  if (target < last) throw new Error(`Le linge du départ du ${formatDay(last)} ne peut pas partir avant`);
  const adjust = await loadAdjust(env, siteId);
  const cur = pickupOverride(p, adjust.overrides) ?? { anchor: String(anchor) };
  const { anchor: key, ...o } = cur;
  const reset = target === original;
  if (reset) { delete o.date; delete o.originalDate; } else Object.assign(o, { date: target, originalDate: original });
  // Annonce déjà envoyée : elle suit la nouvelle date (un correctif partira)
  const before = state.registry.get(regKey(siteId, p.date));
  if (before && target !== p.date) {
    if (state.registry.has(regKey(siteId, target))) throw new Error(`Un ramassage est déjà annoncé le ${formatDay(target)} : fusionne plutôt les deux`);
    const expires = new Date(`${target}T00:00:00Z`).getTime() / 1000 + RETENTION_DAYS * 86400;
    await env.STATE.put(PICKUP_PREFIX + regKey(siteId, target), JSON.stringify({ ...before, date: target, movedFrom: p.date }),
      { expiration: Math.max(Math.floor(expires), Math.floor(Date.now() / 1000) + 3600) });
    await env.STATE.delete(PICKUP_PREFIX + regKey(siteId, p.date));
  }
  const meaningful = Object.keys(o).some((k) => !['at', 'by'].includes(k));
  if (meaningful) adjust.overrides[key] = { ...o, at: new Date().toISOString(), by };
  else delete adjust.overrides[key];
  await saveAdjust(env, siteId, adjust);
  await moveNote(env, siteId, p.date, target).catch(() => {});
  await moveWashes(env, siteId, p.date, target).catch(() => {});
  await saveConfig(env, await loadConfig(env), { by, what: reset ? `Ramassage remis à sa date calculée (${formatDay(target)})` : `Ramassage déplacé du ${formatDay(p.date)} au ${formatDay(target)}` });
  await clearCalendarCache(env).catch(() => {});
  return { from: p.date, to: target, reset };
}

/**
 * Lot auquel rattacher une correction du linge sorti : d'abord le linge sale qui attend
 * au gîte (prochain ramassage dont un départ a eu lieu), sinon le dernier lot à la blanchisserie.
 * @returns { anchor, label, ids, items } ou null (rien de sorti hors des lits en place)
 */
export function outFixTarget(plan, today) {
  const dirty = plan.pickups.find((p) => p.departures.some((s) => s.departure <= today) && p.date >= today && p.departures.length);
  if (dirty) return { anchor: String(dirty.departures[0].id), ids: dirty.departures.map((s) => String(s.id)), items: dirty.stockItems ?? dirty.items, label: `linge sale du ramassage du ${formatDay(dirty.date)}` };
  const lot = [...(plan.awaiting ?? [])].sort((a, b) => b.date.localeCompare(a.date))[0];
  if (lot) return { anchor: String((lot.departures ?? [])[0] ?? ''), ids: (lot.departures ?? []).map(String), items: lot.stockItems ?? lot.items ?? {}, label: `lot du ${formatDay(lot.date)} à la blanchisserie` };
  return null;
}

/**
 * Correction manuelle du stock d'un article, les calculs automatiques continuant :
 * - total : stock possédé ;
 * - propre : on garde le linge sorti, le total s'ajuste (inventaire du placard) ;
 * - sorti : le total ne bouge pas, l'écart est rattaché au lot concerné (revient propre avec lui) ;
 * - reserve : réserve fixée à la main (vide = automatique).
 */
export async function correctStock(env, { siteId, key, field, value, reason = '', by = '' }) {
  const config = await loadConfig(env);
  const site = config.sites.find((x) => x.id === siteId);
  const item = config.items.find((i) => i.key === key);
  if (!site || !item) throw new Error('Article ou lieu inconnu');
  const v = value === '' || value === null || value === undefined ? null : Number.parseInt(value, 10);
  if (v !== null && (!Number.isFinite(v) || v < 0 || v > 9999)) throw new Error('Valeur invalide');
  const state = await loadState(env);
  const plan = state.plans.find((pl) => pl.site.id === siteId);
  const out = plan?.stockNow.out[key] ?? 0;
  const total = site.stock[key] ?? 0;
  let what;
  if (field === 'total' || field === 'propre') {
    if (v === null) throw new Error('Valeur manquante');
    const next = field === 'total' ? v : v + out;
    if (next === total) return { message: 'Aucun changement' };
    site.stock[key] = next;
    what = field === 'total' ? `${item.label} : total ${total} → ${next}` : `${item.label} : propre au placard ${total - out} → ${v} (total ${total} → ${next})`;
    await saveConfig(env, config, { by, what: `Stock ${site.name}`, details: { changes: { [item.label]: [total, next] }, reason: String(reason).slice(0, 200) } });
    return { message: what };
  }
  if (field === 'reserve') {
    const before = plan?.stockNow.reserve[key];
    if (v === null) delete site.reserveOverride[key]; else site.reserveOverride[key] = v;
    what = v === null ? `${item.label} : réserve automatique` : `${item.label} : réserve ${before} → ${v}`;
    await saveConfig(env, config, { by, what: `Réserve ${site.name}`, details: { reason: what } });
    return { message: what };
  }
  if (field === 'sorti') {
    if (v === null) throw new Error('Valeur manquante');
    const delta = v - out;
    if (!delta) return { message: 'Aucun changement' };
    const target = plan ? outFixTarget(plan, state.today) : null;
    if (!target) throw new Error('Aucun lot en cours : seul le linge des lits en place est compté comme sorti');
    if ((target.items[key] ?? 0) + delta < 0) throw new Error(`Le ${target.label} ne compte que ${target.items[key] ?? 0} ${item.label.toLowerCase()} : impossible d’en retirer ${-delta}`);
    if (v > total) throw new Error(`Plus que le total (${total}) : corrige d’abord le total`);
    const adjust = await loadAdjust(env, siteId);
    const live = new Set([...plan.pickups.flatMap((p) => p.departures.map((s) => String(s.id))), ...(plan.awaiting ?? []).flatMap((r) => (r.departures ?? []).map(String))]);
    adjust.outFixes = (adjust.outFixes ?? []).filter((f) => live.has(String(f.anchor))); // corrections des lots revenus : plus utiles
    const cur = adjust.outFixes.find((f) => f.key === key && target.ids.includes(String(f.anchor)));
    if (cur) cur.delta += delta; else adjust.outFixes.push({ key, delta, anchor: target.anchor, at: new Date().toISOString(), by });
    adjust.outFixes = adjust.outFixes.filter((f) => f.delta);
    await saveAdjust(env, siteId, adjust);
    what = `${item.label} : sorti ${out} → ${v} (${delta > 0 ? '+' : ''}${delta} sur le ${target.label})`;
    await saveConfig(env, config, { by, what: `Stock ${site.name}`, details: { reason: what } });
    return { message: what };
  }
  throw new Error('Champ inconnu');
}

// --- Inventaires ----------------------------------------------------------------------

const INV_PREFIX = 'inventory:';

/** Inventaires par lieu, du plus récent au plus ancien. */
export async function loadInventories(env) {
  const config = await loadConfig(env);
  const out = {};
  for (const site of config.sites) out[site.id] = (await env.STATE.get(INV_PREFIX + site.id, 'json')) ?? [];
  return out;
}

/**
 * Inventaire du placard : pour chaque article compté, le total devient « compté + sorti »
 * (le linge sorti reste calculé). Journalisé (modifications de configuration + historique).
 * @param counts { [key]: nombre propre compté }
 */
export async function applyInventory(env, { siteId, counts, reason = '', by = '' }) {
  const config = await loadConfig(env);
  const site = config.sites.find((x) => x.id === siteId);
  if (!site) throw new Error('Lieu inconnu');
  const state = await loadState(env);
  const plan = state.plans.find((pl) => pl.site.id === siteId);
  if (!plan) throw new Error('Lieu sans logement suivi');
  const changes = {};
  const lines = [];
  for (const item of config.items) {
    if (!(item.key in counts)) continue;
    const c = Number.parseInt(counts[item.key], 10);
    if (!Number.isFinite(c) || c < 0 || c > 9999) throw new Error(`Valeur invalide pour ${item.label}`);
    const expected = plan.stockNow.clean[item.key] ?? 0;
    const out = plan.stockNow.out[item.key] ?? 0;
    lines.push({ key: item.key, label: item.label, expected, counted: c });
    const next = c + out;
    const total = site.stock[item.key] ?? 0;
    if (next !== total) { changes[item.label] = [total, next]; site.stock[item.key] = next; }
  }
  if (!lines.length) throw new Error('Aucun article compté');
  const diffs = lines.filter((l) => l.counted !== l.expected).length;
  await saveConfig(env, config, { by, what: `Inventaire ${site.name} : ${lines.length} article(s) compté(s), ${diffs} écart(s)`, details: { changes, reason: String(reason).slice(0, 200) } });
  const list = (await env.STATE.get(INV_PREFIX + siteId, 'json')) ?? [];
  list.unshift({ at: new Date().toISOString(), by, counted: lines.length, diffs, reason: String(reason).slice(0, 200), lines });
  await env.STATE.put(INV_PREFIX + siteId, JSON.stringify(list.slice(0, 24)));
  return { diffs, counted: lines.length };
}

export async function forgetPickups(env, keys) {
  for (const k of keys) await env.STATE.delete(PICKUP_PREFIX + k);
}

// --- Calcul de l'état ------------------------------------------------------------------

/** Tout ce qu'il faut pour planifier (et pour la page d'état). */
export async function loadState(env, now = new Date(), { fresh = false, maxAgeMs } = {}) {
  const config = await loadConfig(env);
  const tz = env.TZ || 'Europe/Paris';
  const today = todayIn(tz, now);
  const hour = hourIn(tz, now);
  const daysBack = Math.max(3, ...config.sites.map((s) => s.dirtyMaxDays));
  const [lodgify, registry, adjusts] = await Promise.all([
    fetchLodgify(env, today, daysBack, { fresh, now, ...(maxAgeMs ? { maxAgeMs } : {}) }),
    loadRegistry(env),
    Promise.all(config.sites.map((site) => loadAdjust(env, site.id))),
  ]);
  const { properties: lodgifyProperties, bookings } = lodgify;
  const names = new Map(lodgifyProperties.map((p) => [p.id, p.name]));
  const plans = config.sites.map((site, i) => {
    const properties = siteProperties(config, site.id).map((p) => ({ ...p, name: names.get(p.id) || p.name || `Logement ${p.id}` }));
    const announced = [...registry.values()].filter((e) => e.siteId === site.id);
    const plan = planSite(bookings, {
      site,
      properties,
      items: config.items,
      today,
      announced,
      includeTentative: config.general.includeTentative,
      calc: config.calc,
      adjust: adjusts[i],
    });
    // Variante pessimiste (tous les lits doubles faits à chaque séjour), pour l'affichage du stock
    const pess = properties.some((p) => p.bedsDouble > 1) ? planSite(bookings, {
      site, properties, items: config.items, today, announced, includeTentative: config.general.includeTentative,
      calc: { ...config.calc, allDoubles: true }, adjust: adjusts[i],
    }) : null;
    return { ...plan, properties, multi: properties.length > 1, adjust: adjusts[i], pess };
  });
  return { config, tz, today, hour, now, lodgifyProperties, bookings, registry, plans,
    lodgifyAt: lodgify.fetchedAt, lodgifyStale: lodgify.stale ? lodgify.error : null };
}

// --- Retours du linge (ramassages passés) ---------------------------------------------------

/**
 * Retour du linge d'un ramassage déjà fait : revenu (date) ou reporté (nouvelle
 * date attendue). Aucun mail : c'est une information pour le stock.
 * @param change { returnedAt } | { returnDelayTo } | { clear: true }
 */
/** Trace d'une action manuelle sur un ramassage (historique du panneau). */
const pushEvent = (entry, text, by) => { entry.events = [...(entry.events ?? []), { at: new Date().toISOString(), text, by: by || '' }].slice(-20); };

export async function setReturnStatus(env, siteId, date, change, by = '') {
  const key = PICKUP_PREFIX + regKey(siteId, date);
  const entry = await env.STATE.get(key, 'json');
  if (!entry) throw new Error('Ramassage introuvable dans le registre');
  delete entry.returnedAt;
  delete entry.returnDelayTo;
  if (change.returnedAt) entry.returnedAt = change.returnedAt;
  if (change.returnDelayTo) entry.returnDelayTo = change.returnDelayTo;
  pushEvent(entry, change.returnedAt ? `Retour confirmé : reçu le ${formatDay(change.returnedAt)}` : change.returnDelayTo ? `Pas reçu : retour attendu le ${formatDay(change.returnDelayTo)}` : 'Retour remis à la date prévue', by);
  const expiration = Math.floor(Date.parse(`${addDays(entry.returnDelayTo ?? entry.date, 30)}T00:00:00Z`) / 1000);
  await env.STATE.put(key, JSON.stringify(entry), { expiration });
  return entry;
}

/**
 * Enlèvement confirmé à la main (sinon considéré fait à la date prévue).
 * @param change { pickedUpOn } | { clear: true }
 */
export async function setPickupDone(env, siteId, date, change, by = '') {
  const key = PICKUP_PREFIX + regKey(siteId, date);
  const entry = await env.STATE.get(key, 'json');
  if (!entry) throw new Error('Ramassage pas encore annoncé : rien à confirmer');
  delete entry.pickedUpOn;
  if (change.pickedUpOn) entry.pickedUpOn = change.pickedUpOn;
  pushEvent(entry, change.pickedUpOn ? `Enlèvement confirmé${change.pickedUpOn !== date ? ` (fait le ${formatDay(change.pickedUpOn)})` : ''}` : 'Confirmation d’enlèvement annulée', by);
  const expiration = Math.floor(Date.parse(`${addDays(entry.returnDelayTo ?? entry.date, 30)}T00:00:00Z`) / 1000);
  await env.STATE.put(key, JSON.stringify(entry), { expiration: Math.max(expiration, Math.floor(Date.now() / 1000) + 3600) });
  return entry;
}

// --- Alertes acquittées ---------------------------------------------------------------------

export const ACK_PREFIX = 'ack:';
const ACK_TTL = 90 * 86400;

/** Identifiant stable d'une alerte : un texte différent (autre date, autre réservation) donne une nouvelle alerte. */
export function alertId(siteId, text) {
  let h = 0x811c9dc5;
  for (const ch of `${siteId}|${text}`) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export async function loadAcks(env) {
  const page = await env.STATE.list({ prefix: ACK_PREFIX });
  const entries = await Promise.all(page.keys.map(async (k) => [k.name.slice(ACK_PREFIX.length), await env.STATE.get(k.name, 'json')]));
  return new Map(entries.filter(([, v]) => v));
}

export async function ackAlert(env, id, { by = '', text = '', site = '', ttl = ACK_TTL, until = null } = {}) {
  await env.STATE.put(ACK_PREFIX + id, JSON.stringify({ at: new Date().toISOString(), by, text, site, ...(until ? { until } : {}) }), { expirationTtl: ttl });
}

export async function unackAlert(env, id) {
  await env.STATE.delete(ACK_PREFIX + id);
}

// --- Traitement --------------------------------------------------------------------------

/** Ramassages annoncés qui ont changé depuis l'annonce : correctif, mise à jour silencieuse ou annulation. */
export function classifyChanges(plan, registry) {
  const corrections = [];
  const silent = [];
  const cancellations = [];
  for (const p of plan.pickups.filter((x) => x.announced && !x.skipped)) {
    const before = registry.get(regKey(plan.site.id, p.date));
    if (!before) continue;
    if (!p.departures.length) cancellations.push(p.date);
    else if ((p.override?.at ?? null) !== (before.overrideAt ?? null)) corrections.push(p); // ajustement manuel
    else if (p.fingerprint !== before.fingerprint) {
      const itemsChanged = JSON.stringify(p.items) !== JSON.stringify(before.items);
      const earlier = p.returnBy && (!before.returnBy || p.returnBy < before.returnBy);
      (itemsChanged || earlier ? corrections : silent).push(p);
    }
  }
  return { corrections, silent, cancellations };
}

/** Correctifs en attente d'envoi : aucun quand ils sont désactivés. */
export const pendingCorrections = (state, plan) => (state.config.general.correctionMode === 'off' ? [] : classifyChanges(plan, state.registry).corrections);
/** Ramassage annoncé puis modifié sans prévenir la blanchisserie. */
export const isUnsent = (state, plan, p) => Boolean(p.announced && (state.registry.get(regKey(plan.site.id, p.date))?.unsent
  || (state.config.general.correctionMode === 'off' && classifyChanges(plan, state.registry).corrections.includes(p))));

/**
 * Envoi immédiat, depuis l'interface, de l'annonce (ou du correctif si déjà
 * annoncé) d'un ramassage, même avant la date d'annonce prévue.
 */
export async function sendPickupNow(env, { siteId, anchor, now = new Date() }) {
  const state = await loadState(env, now, { fresh: true });
  const plan = state.plans.find((pl) => pl.site.id === siteId);
  const p = plan?.pickups.find((x) => x.departures.some((s) => String(s.id) === String(anchor)));
  if (!p) throw new Error('Ramassage introuvable');
  if (p.skipped) throw new Error('Ramassage géré à la main : rien n\'est envoyé');
  const { site, multi } = plan;
  if (!site.laundry.to.length) throw new Error('Aucune adresse de blanchisserie pour ce lieu');
  const nowIso = now.toISOString();
  const before = state.registry.get(regKey(site.id, p.date));
  const msgOpts = { site, items: state.config.items, multi };
  if (before) {
    await notifyLaundry(env, state.config.general, site, renderPickups([p], { ...msgOpts, correction: true }), 'correctif');
    await remember(env, site.id, p, nowIso, before);
  } else {
    await notifyLaundry(env, state.config.general, site, renderPickups([p], msgOpts), 'annonce');
    await remember(env, site.id, p, nowIso);
  }
  await clearCalendarCache(env).catch(() => {});
  return { kind: before ? 'correctif' : 'annonce', date: p.date };
}

/**
 * @param opts
 *   - force : envoyer même hors de la plage horaire d'envoi (bouton « Lancer maintenant »)
 *   - dryRun : calcule sans rien envoyer ni enregistrer
 */
export async function runPipeline(env, { now = new Date(), force = false, dryRun = false } = {}) {
  const state = await loadState(env, now, { fresh: !dryRun });
  const { config, today, hour, registry, plans } = state;
  const { general } = config;
  const nowIso = now.toISOString();
  const report = { today, sites: [], warnings: [], pending: [], details: {} };
  const acks = await loadAcks(env).catch(() => new Map());
  const haAlerts = [];

  for (const plan of plans) {
    const { site, pickups, shortages, rules, multi } = plan;
    const msgOpts = { site, items: config.items, multi };
    const { corrections: changed, silent, cancellations: toCancel } = classifyChanges(plan, registry);
    // Mode « à valider » : les correctifs attendent un envoi manuel depuis l'interface
    const inHours = inSendWindow(general, hour * 60);
    const canSend = inHours || force;
    const review = general.correctionMode === 'review';
    // Mode « désactivés » : le changement est suivi ici (linge, stock), la blanchisserie n'est pas prévenue
    const off = general.correctionMode === 'off';
    // Hors de la plage d'envoi, correctifs et annulations attendent son ouverture
    const corrections = review || off || !canSend ? [] : changed;
    const cancellations = canSend ? toCancel : [];
    if (review && changed.length) report.pending.push(...changed.map((p) => ({ site: site.id, date: p.date })));
    for (const p of pickups) for (const w of p.warnings) if (!acks.has(alertId(site.id, w))) haAlerts.push({ id: alertId(site.id, w), siteId: site.id, text: w, anchor: p.anchor, why: isNeedWarning(w) ? needLines(p, { multi })[0] : undefined });
    for (const w of shortages) if (!acks.has(alertId(site.id, w))) haAlerts.push({ id: alertId(site.id, w), siteId: site.id, text: w });
    // Pendant une fermeture, les annonces partent quand même (la blanchisserie les lira à son retour)
    const canAnnounce = isLaundryDay(today, { ...rules, closures: [] }) && (inHours || force);
    const pending = canAnnounce ? duePickups(pickups, today).filter((p) => !p.announced && !p.skipped) : [];

    // Les alertes acquittées ne sont plus envoyées par mail
    const warnings = [...new Set([...pickups.flatMap((p) => p.warnings), ...shortages])].filter((w) => !acks.has(alertId(site.id, w)));
    const noRecipient = !site.laundry.to.length && Boolean(pending.length || corrections.length || cancellations.length);
    if (noRecipient) warnings.push('aucune adresse de blanchisserie, rien n\'a été envoyé');
    report.sites.push({
      site: site.id,
      announced: noRecipient ? [] : pending.map((p) => p.date),
      corrected: noRecipient ? [] : corrections.map((p) => p.date),
      cancelled: noRecipient ? [] : cancellations,
    });
    report.warnings.push(...warnings.map((w) => `${site.name} : ${w}`));
    // Le pourquoi des dates de retour (arrivée, voyageurs, lits, articles qui manqueraient)
    for (const p of pickups) {
      const why = needLines(p, { multi });
      if (why.length) for (const w of p.warnings) if (isNeedWarning(w) && warnings.includes(w)) report.details[`${site.name} : ${w}`] = [`Ramassage du ${formatDay(p.date)}.`, ...why];
    }
    if (!dryRun && off) for (const p of changed) await remember(env, site.id, p, nowIso, registry.get(regKey(site.id, p.date)), { unsent: true });
    if (dryRun || noRecipient) continue;

    if (pending.length) {
      await notifyLaundry(env, general, site, renderPickups(pending, msgOpts), 'annonce');
      for (const p of pending) await remember(env, site.id, p, nowIso);
    }
    if (corrections.length) {
      await notifyLaundry(env, general, site, renderPickups(corrections, { ...msgOpts, correction: true }), 'correctif');
      for (const p of corrections) await remember(env, site.id, p, nowIso, registry.get(regKey(site.id, p.date)));
    }
    for (const p of silent) {
      const before = registry.get(regKey(site.id, p.date));
      await remember(env, site.id, p, nowIso, before, { unsent: before?.unsent });
    }
    if (cancellations.length) {
      await notifyLaundry(env, general, site, renderPickupCancellation(cancellations, msgOpts), 'annulation');
      await forgetPickups(env, cancellations.map((d) => regKey(site.id, d)));
    }
  }

  if (!dryRun && report.sites.some((x) => x.announced.length || x.corrected.length || x.cancelled.length)) {
    await clearCalendarCache(env).catch(() => {});
  }

  const escHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // Alertes : un mail seulement quand la liste change (le cron tourne toutes les heures)
  if (!dryRun && general.alertTo.length) {
    const signature = JSON.stringify([...report.warnings].sort());
    const last = await env.STATE.get(LAST_ALERTS_KEY);
    if (report.warnings.length && signature !== last) {
      await sendMail(env, general, { to: general.alertTo }, {
        subject: `⚠️ Blanchisserie : point à vérifier (${formatDay(today)})`,
        text: `À vérifier :\n${report.warnings.map((w) => `- ${w}${(report.details[w] ?? []).map((l) => `\n    · ${l}`).join('')}`).join('\n')}`,
        html: `<p>À vérifier :</p><ul>${report.warnings.map((w) => `<li>${escHtml(w)}${report.details[w] ? `<div style="margin:6px 0 10px;padding:8px 12px;border-left:3px solid #d0d7de;color:#444;font-size:14px"><b>Pourquoi cette date ?</b><ul style="margin:4px 0 0;padding-left:18px">${report.details[w].map((l) => `<li>${escHtml(l)}</li>`).join('')}</ul></div>` : ''}</li>`).join('')}</ul>`,
      }, { kind: 'alerte' });
    }
    if (signature !== last) await env.STATE.put(LAST_ALERTS_KEY, signature);
  }

  // Home Assistant : notifications, événements, capteurs
  if (!dryRun) {
    const seen = new Set();
    const alerts = haAlerts.filter((a) => !seen.has(a.id) && seen.add(a.id));
    await afterRun(env, { state, report, alerts, pending: report.pending }).catch((err) => console.error('Home Assistant :', err.message));
  }
  return report;
}

export function summarize(report) {
  const sum = (k) => report.sites.reduce((n, s) => n + s[k].length, 0);
  return `ramassages annoncés ${sum('announced')}, correctifs ${sum('corrected')}, annulations ${sum('cancelled')}`;
}

/** Exécute le traitement et mémorise le résultat du passage. */
export async function tracked(env, mode, now = new Date(), { silent = false, ...opts } = {}) {
  try {
    const report = await runPipeline(env, { now, ...opts });
    await env.STATE.put(LAST_RUN_KEY, JSON.stringify({ at: now.toISOString(), mode, ok: true, summary: summarize(report) }));
    return report;
  } catch (err) {
    await env.STATE.put(LAST_RUN_KEY, JSON.stringify({ at: now.toISOString(), mode, ok: false, error: String(err?.message || err) }))
      .catch(() => {});
    if (!silent) {
      const config = await loadConfig(env).catch(() => null);
      await notifyRunFailed(env, config, err?.message || err, todayIn(env.TZ || 'Europe/Paris', now));
    }
    throw err;
  }
}

// --- Boutons des notifications Home Assistant -------------------------------------------------

/** Exécute l'action touchée dans une notification et confirme par une nouvelle notification. */
export async function handleNotificationAction(env, { cmd, args }, now = new Date()) {
  const config = await loadConfig(env);
  const svc = config.general.ha.service;
  const by = 'Notification Home Assistant';
  let title;
  let message;
  let tag;
  if (cmd === 'SEND') {
    const [siteId, anchor] = args;
    const r = await sendPickupNow(env, { siteId, anchor, now });
    title = r.kind === 'correctif' ? '✓ Correctif envoyé' : '✓ Annonce envoyée';
    message = `Ramassage du ${formatDay(r.date)}`;
    tag = `ll-pickup-${siteId}-${r.date}`;
  } else if (cmd === 'ACK') {
    const [id] = args;
    await ackAlert(env, id, { by });
    title = '✓ Alerte acquittée';
    message = 'Elle reviendra si elle change.';
    tag = `ll-alert-${id}`;
  } else if (cmd === 'RETURNED' || cmd === 'DELAY') {
    const [siteId, date] = args;
    const state = await loadState(env, now);
    const plan = state.plans.find((pl) => pl.site.id === siteId);
    const r = plan?.awaiting.find((x) => x.date === date);
    if (cmd === 'RETURNED') {
      await setReturnStatus(env, siteId, date, { returnedAt: state.today });
      title = '✓ Linge revenu';
      message = `Lot du ${formatDay(date)} remis dans le stock.`;
    } else {
      const to = laundryDaysAfter(r?.expectedReturn ?? state.today, 1, plan?.rules ?? { workdays: [1, 2, 3, 4, 5], publicHolidays: true });
      await setReturnStatus(env, siteId, date, { returnDelayTo: to });
      title = '✓ Retour reporté';
      message = `Lot du ${formatDay(date)} attendu le ${formatDay(to)}.`;
    }
    tag = `ll-return-${siteId}-${date}`;
  } else if (cmd === 'MANUAL') {
    const [siteId, anchor] = args;
    const adjust = await loadAdjust(env, siteId);
    adjust.overrides[anchor] = { ...(adjust.overrides[anchor] ?? {}), skip: true, at: now.toISOString(), by };
    await saveAdjust(env, siteId, adjust);
    title = '✓ Ramassage géré à la main';
    message = 'Plus aucun mail automatique pour ce ramassage.';
    tag = `ll-manual-${siteId}-${anchor}`;
  } else {
    throw new Error(`Action inconnue : ${cmd}`);
  }
  await saveConfig(env, config, { by, what: `${title.replace('✓ ', '')} (${message})` });
  await clearCalendarCache(env).catch(() => {});
  await haNotify(env, svc, { title, message, tag }).catch(() => {});
  return { title, message };
}

// --- Healthchecks.io ---------------------------------------------------------------------

async function ping(env, suffix = '', body = '') {
  if (!env.HC_PING_URL) return;
  try {
    await fetch(`${env.HC_PING_URL}${suffix}`, { method: 'POST', body, signal: AbortSignal.timeout(10000) });
  } catch (err) {
    console.error('healthchecks injoignable', err);
  }
}

/**
 * Passage planifié. Si Lodgify est momentanément injoignable, un second essai a lieu
 * quelques minutes plus tard : l'échec n'est signalé (Healthchecks, Home Assistant)
 * que s'il persiste.
 */
export async function runScheduled(env, now = new Date()) {
  await ping(env, '/start');
  const retryMs = Number(env.RUN_RETRY_MS ?? 5 * 60 * 1000);
  try {
    let report;
    try {
      report = await tracked(env, 'cron', now, { silent: true });
    } catch (err) {
      if (!err?.transient) {
        const config = await loadConfig(env).catch(() => null);
        await notifyRunFailed(env, config, err?.message || err, todayIn(env.TZ || 'Europe/Paris', now));
        throw err;
      }
      console.warn(`Lodgify indisponible, nouvel essai dans ${Math.round(retryMs / 60000)} min : ${err.message}`);
      await sleep(retryMs);
      report = await tracked(env, 'cron', new Date(now.getTime() + retryMs));
    }
    await ping(env, '', summarize(report));
    await refreshDeliveries(env).catch(() => {});
    await loadState(env, now).then((st) => archiveLots(env, st)).catch(() => {});
    return report;
  } catch (err) {
    await ping(env, '/fail', String(err?.stack || err));
    throw err;
  }
}

// --- HTTP --------------------------------------------------------------------------------

const text = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

/**
 * Interface web, derrière Home Assistant (Ingress) : Home Assistant authentifie
 * l'utilisateur avant de transmettre la requête.
 * @param opts { user, calendarBase, calendarLan }
 */
export async function handleIngress(request, env, { user = 'Home Assistant', calendarBase = '', calendarLan = false } = {}) {
  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname === '/health') return text('ok');
  // Protection CSRF : refuser un formulaire envoyé depuis un autre site
  if (request.method === 'POST' && request.headers.get('sec-fetch-site') === 'cross-site') return text('Origine refusée', 403);
  try {
    return await handleUi(request, env, null, { user, url, calendarBase, calendarLan });
  } catch (err) {
    console.error(err);
    return text(`Erreur : ${err?.message || err}`, 500);
  }
}

/** Calendrier par abonnement : port séparé, protégé par un jeton propre à chaque abonné. */
export async function handleCalendar(request, env) {
  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname === '/health') return text('ok');
  const cal = url.pathname.match(/^\/calendrier\/([A-Za-z0-9_-]+)\.ics$/);
  if (request.method !== 'GET' || !cal) return text('Introuvable', 404);
  try {
    return await calendarResponse(env, cal[1], loadState);
  } catch (err) {
    console.error(err);
    return text('Calendrier momentanément indisponible', 503);
  }
}
