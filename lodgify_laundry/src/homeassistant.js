// Intégration Home Assistant (API Core via le Supervisor) :
// - notifications push (service notify.*), avec boutons d'action pour
//   l'application mobile (Envoyer le correctif, Acquitter, Linge revenu…) ;
// - événements lodgify_laundry_* pour les automatisations ;
// - capteurs sensor.blanchisserie_* pour les tableaux de bord ;
// - écoute des boutons touchés (événement mobile_app_notification_action)
//   par le WebSocket de Home Assistant.
//
// Le Supervisor fournit SUPERVISOR_TOKEN quand config.yaml déclare
// homeassistant_api: true. Sans jeton (développement, tests), rien ne part.

import { hostname } from 'node:os';
import { addDays, formatDay } from './linen.js';

const DEDUP_PREFIX = 'notified:';
const ACTION = 'LL';
const SENSOR_PREFIX = 'hasensor:';

export const haAvailable = (env) => Boolean(env.SUPERVISOR_TOKEN);
const base = (env) => env.HA_URL || 'http://supervisor/core';

async function ha(env, path, body, method = 'POST') {
  const res = await fetch(`${base(env)}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.SUPERVISOR_TOKEN}`, 'content-type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(10000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Home Assistant ${path} : HTTP ${res.status} ${text.slice(0, 200)}`);
  try { return text ? JSON.parse(text) : {}; } catch { return {}; }
}

/** Commande ponctuelle sur le WebSocket de Home Assistant (ex. cloud/status). */
export function haWsCommand(env, type, payload = {}, { WebSocketImpl = globalThis.WebSocket, timeoutMs = 8000 } = {}) {
  if (!haAvailable(env) || !WebSocketImpl) return Promise.reject(new Error('API Home Assistant indisponible'));
  return new Promise((resolve, reject) => {
    const ws = new WebSocketImpl(`${base(env).replace(/^http/, 'ws')}/websocket`);
    const done = (fn, v) => { clearTimeout(timer); try { ws.close(); } catch { /* déjà fermé */ } fn(v); };
    const timer = setTimeout(() => done(reject, new Error(`Home Assistant ne répond pas (${type})`)), timeoutMs);
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: env.SUPERVISOR_TOKEN }));
      else if (msg.type === 'auth_ok') ws.send(JSON.stringify({ id: 1, type, ...payload }));
      else if (msg.type === 'auth_invalid') done(reject, new Error('Home Assistant a refusé le jeton du module'));
      else if (msg.type === 'result' && msg.id === 1) {
        if (msg.success) done(resolve, msg.result);
        else done(reject, new Error(`Home Assistant ${type} : ${msg.error?.message ?? 'refusé'}`));
      }
    });
    ws.addEventListener('error', () => done(reject, new Error('WebSocket Home Assistant injoignable')));
  });
}

/** Adresse externe de HA : accès à distance Nabu Casa s'il est actif, sinon l'URL externe configurée. */
export async function haExternalBase(env, opts) {
  try {
    const st = await haWsCommand(env, 'cloud/status', {}, opts);
    if (st?.logged_in && st?.remote_domain && st?.remote_enabled !== false) return { url: `https://${st.remote_domain}`, source: 'Nabu Casa' };
  } catch { /* pas de cloud ou commande refusée */ }
  try {
    const c = await ha(env, '/config', undefined, 'GET');
    if (/^https:\/\//.test(c?.external_url ?? '')) return { url: new URL(c.external_url).origin, source: 'URL externe de Home Assistant' };
  } catch { /* ignoré */ }
  return null;
}

/** Crée ou remplace une automatisation (éditeur d'automatisations de HA, rechargé par HA). */
export async function haSaveAutomation(env, id, config) {
  return ha(env, `/config/automation/config/${encodeURIComponent(id)}`, { id, ...config });
}

/** Services de notification disponibles (notify.mobile_app_…, notify.notify…). */
export async function notifyServices(env) {
  const domains = await ha(env, '/services', undefined, 'GET');
  const notify = (Array.isArray(domains) ? domains : []).find((d) => d.domain === 'notify');
  return Object.keys(notify?.services ?? {}).filter((s) => s !== 'send_message').sort().map((s) => `notify.${s}`);
}

/** Adresse de secours, devinée depuis le nom d'hôte du conteneur. */
export function panelUrl(env) {
  const slug = env.ADDON_SLUG || hostname().replace(/-/g, '_');
  return `/hassio/ingress/${slug}`;
}

/**
 * Adresse du panneau, lue auprès du Supervisor (/addons/self/info) :
 * le panneau de la barre latérale est servi sous /<slug> ; sans lui,
 * l'interface du module s'ouvre sous /hassio/ingress/<slug>.
 */
export async function resolvePanelUrl(env) {
  if (env._panelUrl) return env._panelUrl;
  try {
    const res = await fetch(`${env.SUPERVISOR_URL || 'http://supervisor'}/addons/self/info`, {
      headers: { Authorization: `Bearer ${env.SUPERVISOR_TOKEN}` },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const info = (await res.json())?.data ?? {};
      if (info.slug) {
        env._panelUrl = info.ingress_panel ? `/${info.slug}` : `/hassio/ingress/${info.slug}`;
        return env._panelUrl;
      }
    }
  } catch { /* adresse de secours */ }
  return panelUrl(env);
}

/**
 * Notification push. `actions` : [{ action, title }] (boutons de l'application mobile).
 * `tag` remplace une notification précédente portant le même tag.
 */
export async function haNotify(env, service, { title, message, tag, actions = [] }) {
  if (!haAvailable(env) || !service) return false;
  const [domain, name] = service.split('.');
  const url = await resolvePanelUrl(env);
  const data = { tag, group: 'lodgify-laundry', url, clickAction: url };
  if (actions.length) data.actions = [...actions, { action: 'URI', title: 'Ouvrir', uri: url }].slice(0, 3);
  await ha(env, `/services/${domain}/${name}`, { title, message, data });
  return true;
}

export async function haEvent(env, type, data) {
  if (!haAvailable(env)) return;
  await ha(env, `/events/lodgify_laundry_${type}`, data);
}

export async function haState(env, entity, state, attributes) {
  if (!haAvailable(env)) return;
  const body = { state: String(state), attributes };
  // Gardé de côté : Home Assistant oublie ces capteurs à chaque redémarrage.
  await env.STATE?.put(SENSOR_PREFIX + entity, JSON.stringify(body));
  await ha(env, `/states/${entity}`, body);
}

/** Renvoie les dernières valeurs des capteurs, sans relancer de passage (donc sans mail). */
export async function republishSensors(env) {
  if (!haAvailable(env)) return 0;
  const { keys } = await env.STATE.list({ prefix: SENSOR_PREFIX });
  const sent = await Promise.allSettled(keys.map(async ({ name }) => {
    const body = JSON.parse(await env.STATE.get(name));
    await ha(env, `/states/${name.slice(SENSOR_PREFIX.length)}`, body);
  }));
  const failed = sent.find((r) => r.status === 'rejected');
  if (failed) console.error('Capteurs Home Assistant :', failed.reason.message);
  return sent.filter((r) => r.status === 'fulfilled').length;
}

/** Une seule notification par clé (alerte, retour du jour…), pendant `ttl` secondes. */
export async function once(env, key, ttl = 30 * 86400) {
  const k = DEDUP_PREFIX + key;
  if (await env.STATE.get(k)) return false;
  await env.STATE.put(k, '1', { expirationTtl: ttl });
  return true;
}

const pieces = (items) => Object.values(items ?? {}).reduce((a, b) => a + b, 0);
const act = (...parts) => [ACTION, ...parts].join('|');

// --- Après chaque passage -------------------------------------------------------------------

/**
 * Notifications, événements et capteurs après un passage.
 * @param ctx { state, report, alerts: [{ id, siteId, text, anchor }], pending: [{ site, date, anchor }] }
 */
export async function afterRun(env, { state, report, alerts, pending }) {
  if (!haAvailable(env)) return;
  const cfg = state.config.general.ha;
  const n = cfg.notify;
  const svc = cfg.service;
  const plansById = new Map(state.plans.map((pl) => [pl.site.id, pl]));
  const siteName = (id) => plansById.get(id)?.site.name ?? id;
  const pickupOf = (siteId, date) => plansById.get(siteId)?.pickups.find((p) => p.date === date);
  const tasks = [];
  const safe = (fn) => tasks.push(fn().catch((err) => console.error('Home Assistant :', err.message)));

  for (const r of report.sites) {
    for (const date of r.announced) {
      const p = pickupOf(r.site, date);
      if (cfg.events) safe(() => haEvent(env, 'announced', { site: r.site, site_name: siteName(r.site), date, pieces: pieces(p?.items), return_by: p?.returnBy ?? null }));
      if (n.announce) safe(() => haNotify(env, svc, { title: 'Blanchisserie : annonce envoyée', message: `Ramassage du ${formatDay(date)} · ${siteName(r.site)}`, tag: `ll-pickup-${r.site}-${date}` }));
    }
    for (const date of r.corrected) {
      if (cfg.events) safe(() => haEvent(env, 'corrected', { site: r.site, site_name: siteName(r.site), date }));
      if (n.correction) safe(() => haNotify(env, svc, { title: 'Blanchisserie : correctif envoyé', message: `Ramassage du ${formatDay(date)} · ${siteName(r.site)}`, tag: `ll-pickup-${r.site}-${date}` }));
    }
    for (const date of r.cancelled) {
      if (cfg.events) safe(() => haEvent(env, 'cancelled', { site: r.site, site_name: siteName(r.site), date }));
      if (n.cancel) safe(() => haNotify(env, svc, { title: 'Blanchisserie : ramassage annulé', message: `Ramassage du ${formatDay(date)} · ${siteName(r.site)}`, tag: `ll-pickup-${r.site}-${date}` }));
    }
  }

  // Correctifs à valider (mode « à valider ») : une notification par version du ramassage
  for (const c of pending) {
    const p = pickupOf(c.site, c.date);
    if (!p || !(await once(env, `corr:${c.site}:${c.date}:${p.fingerprint}:${p.override?.at ?? ''}`))) continue;
    if (cfg.events) safe(() => haEvent(env, 'correction_pending', { site: c.site, site_name: siteName(c.site), date: c.date }));
    if (n.correction) {
      safe(() => haNotify(env, svc, {
        title: 'Blanchisserie : correctif à valider', message: `Le ramassage du ${formatDay(c.date)} a changé depuis l’annonce (${siteName(c.site)}).`,
        tag: `ll-pickup-${c.site}-${c.date}`, actions: cfg.actions && p.anchor ? [{ action: act('SEND', c.site, p.anchor), title: 'Envoyer le correctif' }] : [],
      }));
    }
  }

  // Nouvelles alertes (non acquittées, jamais notifiées)
  for (const a of alerts) {
    if (!(await once(env, `alert:${a.id}`))) continue;
    if (cfg.events) safe(() => haEvent(env, 'alert', { site: a.siteId, site_name: siteName(a.siteId), id: a.id, text: a.text }));
    if (n.alert) {
      const actions = [];
      if (cfg.actions && a.anchor && /^blanchisserie indisponible/.test(a.text)) actions.push({ action: act('MANUAL', a.siteId, a.anchor), title: 'Gérer à la main' });
      if (cfg.actions) actions.push({ action: act('ACK', a.id), title: 'Acquitter' });
      safe(() => haNotify(env, svc, { title: `Blanchisserie : alerte · ${siteName(a.siteId)}`, message: `${a.text.charAt(0).toUpperCase()}${a.text.slice(1)}${a.why ? `\n${a.why}` : ''}`, tag: `ll-alert-${a.id}`, actions }));
    }
  }

  // Retours attendus aujourd'hui : une fois par jour, à partir de l'heure d'envoi
  const hour = state.hour ?? 12;
  if (hour >= state.config.general.sendFrom) {
    for (const plan of state.plans) {
      for (const r of plan.awaiting ?? []) {
        if (r.expectedReturn !== state.today || !(await once(env, `ret:${plan.site.id}:${r.date}:${state.today}`, 2 * 86400))) continue;
        if (cfg.events) safe(() => haEvent(env, 'return_due', { site: plan.site.id, site_name: plan.site.name, date: r.date, pieces: pieces(r.items) }));
        if (n.returnToday) {
          safe(() => haNotify(env, svc, {
            title: 'Blanchisserie : retour de linge attendu', message: `Linge du ramassage du ${formatDay(r.date)} · ${plan.site.name}`,
            tag: `ll-return-${plan.site.id}-${r.date}`,
            actions: cfg.actions ? [{ action: act('RETURNED', plan.site.id, r.date), title: 'Linge revenu' }, { action: act('DELAY', plan.site.id, r.date), title: 'Reporter d’un jour' }] : [],
          }));
        }
      }
    }
  }

  if (cfg.sensors) safe(() => publishSensors(env, state, alerts));
  await Promise.all(tasks);
}

/** Échec d'un passage : une notification par message d'erreur et par jour. */
export async function notifyRunFailed(env, config, error, today) {
  if (!haAvailable(env) || !config?.general.ha.notify.runFailed) return;
  try {
    if (!(await once(env, `fail:${today}:${String(error).slice(0, 80)}`, 86400))) return;
    if (config.general.ha.events) await haEvent(env, 'run_failed', { error: String(error) });
    await haNotify(env, config.general.ha.service, { title: 'Blanchisserie : passage en échec', message: String(error).slice(0, 300), tag: 'll-run-failed' });
  } catch (err) {
    console.error('Home Assistant :', err.message);
  }
}

/** Données illisibles au démarrage : toujours signalé, une fois par reprise. */
export async function notifyRecovery(env, config, { message, key }) {
  if (!haAvailable(env) || !config?.general.ha.service) return false;
  if (!(await once(env, `recovery:${key}`))) return false;
  return haNotify(env, config.general.ha.service, { title: 'Blanchisserie : données à vérifier', message, tag: 'll-recovery' });
}

/** Capteurs pour les tableaux de bord et automatisations. */
export async function publishSensors(env, state, alerts = []) {
  const { plans, today } = state;
  const upcoming = plans.flatMap((pl) => pl.pickups.filter((p) => p.date >= today && p.departures.length).map((p) => ({ pl, p })))
    .sort((a, b) => a.p.date.localeCompare(b.p.date));
  const next = upcoming[0];
  const awaiting = plans.flatMap((pl) => (pl.awaiting ?? []).map((r) => ({ pl, r }))).sort((a, b) => a.r.expectedReturn.localeCompare(b.r.expectedReturn));
  const toAnnounce = upcoming.filter(({ p }) => !p.announced && !p.skipped);
  const common = { attribution: 'Lodgify Laundry' };
  await haState(env, 'sensor.blanchisserie_prochain_ramassage', next ? next.p.date : 'unknown', {
    ...common, friendly_name: 'Blanchisserie · prochain ramassage', device_class: 'date', icon: 'mdi:truck-outline',
    ...(next ? { lieu: next.pl.site.name, pieces: pieces(next.p.items), annonce: next.p.announced ? 'envoyée' : `prévue le ${next.p.notifyBy}`, retour_avant: next.p.returnBy ?? null } : {}),
  });
  await haState(env, 'sensor.blanchisserie_alertes', alerts.length, {
    ...common, friendly_name: 'Blanchisserie · alertes', icon: alerts.length ? 'mdi:alert' : 'mdi:check-circle-outline', unit_of_measurement: 'alertes',
    alertes: alerts.slice(0, 10).map((a) => a.text),
  });
  await haState(env, 'sensor.blanchisserie_a_annoncer', toAnnounce.length, {
    ...common, friendly_name: 'Blanchisserie · ramassages non annoncés', icon: 'mdi:email-fast-outline', unit_of_measurement: 'ramassages',
  });
  await haState(env, 'sensor.blanchisserie_retours_attendus', awaiting.length, {
    ...common, friendly_name: 'Blanchisserie · retours attendus', icon: 'mdi:tshirt-crew-outline', unit_of_measurement: 'lots',
    prochain_retour: awaiting[0]?.r.expectedReturn ?? null, pieces: awaiting.reduce((n, { r }) => n + pieces(r.items), 0),
  });
  // Article le plus tendu dans les 14 jours : marge minimale au-dessus de la réserve
  let worst = null;
  for (const pl of plans) {
    const reserve = pl.stockNow.reserve;
    let clean = { ...pl.stockNow.clean };
    const events = (pl.projection ?? []).filter((e) => e.date <= addDays(today, 14));
    const check = (date) => {
      for (const k of pl.keys) {
        const m = clean[k] - (reserve[k] ?? 0);
        if (!worst || m < worst.margin) worst = { margin: m, value: clean[k], key: k, date, site: pl.site.name };
      }
    };
    check(today);
    for (const e of events) { clean = e.clean; check(e.date); }
  }
  const label = worst ? state.config.items.find((i) => i.key === worst.key)?.label ?? worst.key : null;
  await haState(env, 'sensor.blanchisserie_stock_marge', worst ? worst.margin : 'unknown', {
    ...common, friendly_name: 'Blanchisserie · marge de stock (14 j)', icon: 'mdi:package-variant', unit_of_measurement: 'pièces',
    ...(worst ? { article: label, stock_propre: worst.value, date: worst.date, lieu: worst.site } : {}),
  });
}

// --- Boutons des notifications ---------------------------------------------------------------

/** Analyse « LL|COMMANDE|arg1|arg2 ». */
export function parseAction(action) {
  const parts = String(action ?? '').split('|');
  if (parts[0] !== ACTION || parts.length < 2) return null;
  const [, cmd, ...args] = parts;
  if (!['SEND', 'ACK', 'RETURNED', 'DELAY', 'MANUAL'].includes(cmd)) return null;
  if (args.some((a) => !/^[A-Za-z0-9_.:-]{1,80}$/.test(a))) return null;
  return { cmd, args };
}

/**
 * Écoute les boutons touchés dans l'application mobile (WebSocket de Home Assistant).
 * Reconnexion automatique. Renvoie une fonction d'arrêt.
 */
export function listenActions(env, handler, { WebSocketImpl = globalThis.WebSocket, onSmsEvent = null, onConnect = null } = {}) {
  if (!haAvailable(env) || !WebSocketImpl) return () => {};
  let ws = null;
  let stopped = false;
  let retry = null;
  const connect = () => {
    if (stopped) return;
    ws = new WebSocketImpl(`${base(env).replace(/^http/, 'ws')}/websocket`);
    ws.addEventListener('message', async (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: env.SUPERVISOR_TOKEN }));
      else if (msg.type === 'auth_ok') {
        ws.send(JSON.stringify({ id: 1, type: 'subscribe_events', event_type: 'mobile_app_notification_action' }));
        if (onSmsEvent) ws.send(JSON.stringify({ id: 2, type: 'subscribe_events', event_type: 'lodgify_laundry_brevo_sms' }));
        if (onConnect) Promise.resolve().then(onConnect).catch((err) => console.error('Reconnexion à Home Assistant :', err.message));
      } else if (msg.type === 'event' && msg.id === 2 && onSmsEvent) {
        try { await onSmsEvent(msg.event?.data ?? {}); } catch (err) { console.error('Suivi SMS (webhook) en échec :', err.message); }
      } else if (msg.type === 'event') {
        const parsed = parseAction(msg.event?.data?.action);
        if (parsed) {
          try { await handler(parsed); } catch (err) { console.error('Action de notification en échec :', err.message); }
        }
      }
    });
    ws.addEventListener('close', () => { if (!stopped) retry = setTimeout(connect, 15000); });
    ws.addEventListener('error', () => { try { ws.close(); } catch { /* déjà fermé */ } });
  };
  connect();
  return () => { stopped = true; clearTimeout(retry); try { ws?.close(); } catch { /* déjà fermé */ } };
}
