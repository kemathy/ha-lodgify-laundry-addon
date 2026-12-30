// Module ménage, partie « vivante » : stockage des intervenants et des absences,
// envoi des rappels SMS de la veille (avec changements et annulations), alertes
// au gérant, capteurs Home Assistant et ping healthchecks.io du soir.

import { inSendWindow } from './config.js';
import { brevo, brevoErrorText, loadState, logSent, refreshDeliveries, sendMail } from './app.js';
import {
  HASH_VERSION, assignRotations, computeRotations, groupByStaff, maskPhone, normalizeStaff, normalizeUnavail,
  reminderHash, sendMinutes, smsFor,
} from './cleaning.js';
import { haAvailable, haEvent, haNotify, haState } from './homeassistant.js';
import { smsHookParams } from './brevoHook.js';
import { addDays, formatDay, todayIn } from './linen.js';

const STAFF_KEY = 'cleaning:staff';
const UNAVAIL_KEY = 'cleaning:unavail';
const MANUAL_KEY = 'cleaning:manual';
export const REM_PREFIX = 'cleaning:rem:';
const ONCE_PREFIX = 'cleaning:once:';
const SMS_TTL = 365 * 86400; // historique des SMS : 12 mois
const MAX_ATTEMPTS = 3;
const RETRY_MS = 10 * 60 * 1000;
const CHANGE_GAP_MS = 60 * 60 * 1000; // au plus un SMS de changement par heure et par intervenant
const MAX_PER_DAY = 3; // au-delà : plus d'envoi automatique, alerte au gérant

// Un seul traitement à la fois (passage horaire, minuterie et actions de l'interface)
let chain = Promise.resolve();

// --- Stockage -----------------------------------------------------------------------

export async function loadCleaningData(env, config) {
  const siteIds = new Set(config.sites.map((s) => s.id));
  const [staffRaw, unavailRaw, manualRaw] = await Promise.all([
    env.STATE.get(STAFF_KEY, 'json'), env.STATE.get(UNAVAIL_KEY, 'json'), env.STATE.get(MANUAL_KEY, 'json'),
  ]);
  const staff = normalizeStaff(staffRaw ?? [], siteIds);
  const unavail = normalizeUnavail(unavailRaw ?? [], new Set(staff.map((s) => s.id)));
  return { staff, unavail, manual: manualRaw && typeof manualRaw === 'object' ? manualRaw : {} };
}

export const saveStaff = (env, staff) => env.STATE.put(STAFF_KEY, JSON.stringify(normalizeStaff(staff)));
export const saveUnavail = (env, list) => env.STATE.put(UNAVAIL_KEY, JSON.stringify(normalizeUnavail(list)));
export const saveManual = (env, manual) => env.STATE.put(MANUAL_KEY, JSON.stringify(manual));

/**
 * Supprime un intervenant : ses absences, ses affectations manuelles et son numéro
 * dans l'historique des SMS. Les rappels passés n'affichent plus qu'« intervenant supprimé ».
 */
export async function deleteStaff(env, config, id) {
  const data = await loadCleaningData(env, config);
  await saveStaff(env, data.staff.filter((s) => s.id !== id));
  await saveUnavail(env, data.unavail.filter((u) => u.staffId !== id));
  const manual = Object.fromEntries(Object.entries(data.manual).filter(([, m]) => m.staffId !== id));
  await saveManual(env, manual);
  const logs = await env.STATE.list({ prefix: 'log:' });
  for (const { name } of logs.keys) {
    const e = await env.STATE.get(name, 'json');
    if (e?.staffId !== id) continue;
    const { trackPhone, ...rest } = e;
    await env.STATE.put(name, JSON.stringify({ ...rest, to: ['intervenant supprimé'], staffId: null }), { expirationTtl: SMS_TTL });
  }
}

export async function loadReminders(env, from) {
  const page = await env.STATE.list({ prefix: REM_PREFIX });
  const out = new Map();
  for (const { name } of page.keys) {
    const date = name.slice(REM_PREFIX.length, REM_PREFIX.length + 10);
    if (from && date < from) continue;
    const r = await env.STATE.get(name, 'json');
    if (r) out.set(name.slice(REM_PREFIX.length), r);
  }
  return out;
}

const remKey = (date, staffId) => `${REM_PREFIX}${date}:${staffId}`;
const saveRem = (env, rec) => env.STATE.put(remKey(rec.date, rec.staffId), JSON.stringify(rec), { expirationTtl: 60 * 86400 });

async function once(env, key, ttl = 400 * 86400) {
  if (await env.STATE.get(ONCE_PREFIX + key)) return false;
  await env.STATE.put(ONCE_PREFIX + key, '1', { expirationTtl: ttl });
  return true;
}

// --- Vue calculée -------------------------------------------------------------------

/** Rotations affectées, avec l'état de leur rappel SMS. */
export async function cleaningView(env, state, data = null) {
  const c = state.config.cleaning;
  const d = data ?? await loadCleaningData(env, state.config);
  const rotations = computeRotations(state.plans, { today: state.today, horizonDays: c.horizonDays, cleaning: c });
  const assigned = assignRotations(rotations, d);
  const reminders = await loadReminders(env, state.today);
  // État de remise chez Brevo (délivré, non délivré…), tenu à jour dans le Journal
  for (const rec of reminders.values()) {
    if (rec.logKey) rec.delivery = (await env.STATE.get(rec.logKey, 'json'))?.status ?? null;
  }
  const withSms = assigned.map((r) => {
    const rec = r.staffId ? reminders.get(`${r.date}:${r.staffId}`) : null;
    return { ...r, sms: smsState(rec, r, state, c), smsLog: rec?.logKey ?? null };
  });
  return { ...d, rotations: withSms, reminders, cleaning: c };
}

const minutesIn = (tz, now) => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).split(':').map(Number);
  return h * 60 + m;
};
const departMinutes = (t) => { const m = /^(\d{1,2})\D*(\d{2})?/.exec(String(t ?? '')); return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : 11 * 60; };
const hhmm = (c) => `${c.sendHour}h${String(c.sendMinute).padStart(2, '0')}`;

/** État du rappel d'une rotation, pour l'affichage. */
function smsState(rec, r, state, c) {
  if (!r.staffId) return { tone: 'bad', label: 'personne', short: '—' };
  if (c.mode === 'off') return { tone: 'neutral', label: 'SMS désactivés', short: 'off' };
  const included = rec?.keys?.includes(r.key);
  if (rec?.status === 'sent' && included && rec.delivery?.tone === 'bad') return { tone: 'bad', label: `non délivré : ${rec.delivery.label.toLowerCase()}`, short: 'non délivré' };
  if (rec?.status === 'sent' && included && rec.delivery?.event === 'delivered') return { tone: 'ok', label: `délivré${rec.test ? ' (rodage)' : ''}`, short: 'délivré' };
  if (rec?.status === 'sent' && included) return { tone: 'ok', label: `envoyé ${rec.sentAt ? new Date(rec.sentAt).toLocaleString('fr-FR', { timeZone: state.tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}${rec.test ? ' (rodage)' : ''}`, short: 'envoyé' };
  if (rec?.status === 'failed') return { tone: 'bad', label: `échec : ${rec.error ?? ''}`.slice(0, 120), short: 'échec' };
  if (rec?.status === 'sent' && !included) return { tone: 'warn', label: 'changement à envoyer', short: 'à jour ?' };
  if (rec?.attempts) return { tone: 'warn', label: `nouvel essai (${rec.attempts}/${MAX_ATTEMPTS})`, short: 'essai' };
  const eve = addDays(r.date, -1);
  return { tone: 'info', label: r.date <= state.today ? 'à envoyer maintenant' : `à envoyer le ${formatDay(eve)} à ${hhmm(c)}`, short: 'prévu' };
}

// --- Envoi ---------------------------------------------------------------------------

async function sendSms(env, c, { to, text, staff, date, kind }) {
  if (!c.sender) throw new Error('expéditeur SMS non renseigné (Configuration → Ménage)');
  if (!to) throw new Error(c.mode === 'test' ? 'numéro du gérant non renseigné (Configuration → Ménage)' : `pas de numéro pour ${staff?.name ?? 'l’intervenant'}`);
  const hookP = await smsHookParams(env);
  const res = await brevo(env, '/transactionalSMS/sms', { sender: c.sender, recipient: to, content: text, type: 'transactional', tag: 'menage', ...hookP.body });
  const messageId = res?.messageId != null ? String(res.messageId) : null;
  const logKey = await logSent(env, {
    kind: `menage-${kind}`, channel: 'sms', to: [maskPhone(to)], toName: staff?.name ? `${staff.name}${c.mode === 'test' && kind !== 'test' ? ' (rodage : vers toi)' : ''}` : undefined, trackPhone: to, staffId: staff?.id ?? null,
    subject: `${{ reminder: 'Rappel', change: 'Changement', cancel: 'Annulation', test: 'Test' }[kind] ?? 'SMS'} ménage${date ? ` du ${formatDay(date)}` : ''}${c.mode === 'test' && kind !== 'test' ? ' (rodage)' : ''}`,
    text, messageId, reference: res?.reference ?? null, ...hookP.log, smsCount: res?.smsCount ?? null, remainingCredits: res?.remainingCredits ?? null, ttl: SMS_TTL,
  }).catch(() => null);
  return { messageId, logKey };
}

/** SMS de test vers un intervenant (vérifie son numéro et l'expéditeur). */
export async function sendStaffTest(env, config, staff) {
  const c = config.cleaning;
  const text = smsFor([], { cleaning: { ...c, cancel: 'Test : vous recevrez ici les rappels de menage la veille de chaque intervention. Questions : {gerant}' }, today: todayIn(env.TZ || 'Europe/Paris'), kind: 'cancel', labels: { date: todayIn(env.TZ || 'Europe/Paris'), logements: [] } });
  return sendSms(env, c, { to: staff.phone, text, staff, kind: 'test' });
}

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400e3);

/**
 * Traitement ménage, toutes les 10 minutes : rappels de la veille (envoi à l'heure
 * réglée, ou tout de suite si la rotation apparaît après), changements et
 * annulations après envoi, nouveaux essais, alertes, capteurs et ping du soir.
 * @param opts.force { date, staffId } renvoie ce rappel tout de suite
 */
export function processCleaning(env, now = new Date(), opts = {}) {
  const run = chain.then(() => processCleaningNow(env, now, opts));
  chain = run.catch(() => {});
  return run;
}

async function processCleaningNow(env, now = new Date(), { state: given = null, force = null } = {}) {
  // Réservations du dernier passage horaire (pas d'appel Lodgify en plus toutes les 10 minutes)
  const state = given ?? await loadState(env, now, { maxAgeMs: 70 * 60 * 1000 });
  const { config, today } = state;
  const c = config.cleaning;
  const tz = env.TZ || 'Europe/Paris';
  // Suivi Brevo des SMS de rappel récents (délivré / non délivré) avant d'évaluer les alertes
  await refreshDeliveries(env, { max: 5, filter: (e) => String(e.kind).startsWith('menage-'), minAgeMs: 9 * 60 * 1000 }).catch(() => {});
  const view = await cleaningView(env, state);
  const staffById = new Map(view.staff.map((s) => [s.id, s]));
  const tomorrow = addDays(today, 1);
  const nowMin = minutesIn(tz, now);
  const out = { sent: [], failed: [], cancelled: [], uncovered: [], capped: [] };

  const attempt = async (rec, kind, rots) => {
    const staff = staffById.get(rec.staffId);
    const to = c.mode === 'test' ? c.managerPhone : staff?.phone;
    let text = smsFor(rots, { cleaning: c, today, kind, staffName: staff?.name ?? '', labels: { date: rec.date, logements: rec.labels ?? [] } });
    if (c.mode === 'test') text = `[TEST ${staff?.name ?? 'intervenant supprime'}] ${text}`;
    try {
      const { messageId, logKey } = await sendSms(env, c, { to, text, staff, date: rec.date, kind });
      Object.assign(rec, { status: kind === 'cancel' ? 'cancelled' : 'sent', sentAt: new Date(now).toISOString(), messageId, logKey, attempts: 0, error: '', everSent: true, test: c.mode === 'test', text, phone: to, count: (rec.count ?? 0) + 1 });
      out[kind === 'cancel' ? 'cancelled' : 'sent'].push(rec);
    } catch (err) {
      rec.attempts = (rec.attempts ?? 0) + 1;
      rec.lastAttempt = new Date(now).toISOString();
      rec.error = brevoErrorText(err.message).slice(0, 200);
      if (rec.attempts >= MAX_ATTEMPTS) {
        rec.status = 'failed';
        out.failed.push(rec);
      }
    }
    await saveRem(env, rec);
  };
  // Hors de la plage d'envoi : attendre son ouverture. Deux exceptions : le rappel de la veille, à l'heure
  // choisie pour lui, et un ménage du jour qui aurait lieu avant l'ouverture de la plage.
  let held = false;
  const hold = (date, kind, rots = []) => {
    if (inSendWindow(config.general, nowMin)) return false;
    if (kind === 'reminder' && date === tomorrow && nowMin >= sendMinutes(c) && nowMin < sendMinutes(c) + 60) return false;
    if (date === today && rots.length && Math.min(...rots.map((r) => departMinutes(r.departTime))) <= config.general.sendFrom * 60) return false;
    if (date === tomorrow) held = true;
    return true;
  };
  const waiting = (rec) => rec?.lastAttempt && now - new Date(rec.lastAttempt) < RETRY_MS;

  if (c.mode !== 'off') {
    const dates = [today, tomorrow];
    if (force?.date && !dates.includes(force.date)) dates.push(force.date);
    for (const date of dates) {
      const due = date === today || (date === tomorrow && nowMin >= sendMinutes(c));
      const groups = groupByStaff(view.rotations, date);
      for (const [staffId, rots] of groups) {
        const forced = force && force.date === date && force.staffId === staffId;
        if (!due && !forced) continue;
        const hash = reminderHash(rots);
        const key = `${date}:${staffId}`;
        let rec = view.reminders.get(key);
        const phone = c.mode === 'test' ? c.managerPhone : staffById.get(staffId)?.phone;
        // Empreinte d'une ancienne version du module : mise à jour sans SMS
        if (rec?.status === 'sent' && rec.hashV !== HASH_VERSION && !forced) {
          await saveRem(env, { ...rec, hash, hashV: HASH_VERSION, keys: rots.map((r) => r.key), labels: rots.map((r) => r.label) });
          continue;
        }
        // Même numéro déjà prévenu pour ces rotations (intervenant recréé, doublon) : pas de nouvel SMS
        if (!rec && !forced) {
          const twin = [...view.reminders.values()].find((x) => x.date === date && x.status === 'sent' && x.phone && x.phone === phone && x.hash === hash);
          if (twin) {
            await saveRem(env, { ...twin, staffId, adoptedFrom: twin.staffId });
            continue;
          }
        }
        if (forced && rec) rec = { ...rec, status: 'pending', attempts: 0, lastAttempt: null };
        if (rec?.status === 'sent' && rec.hash === hash) continue;
        if (rec?.status === 'failed' && rec.hash === hash && !forced) continue;
        if (rec && rec.hash !== hash) {
          // Changement après un envoi : pas plus d'un SMS par heure, et 3 par jour au maximum
          if (!forced && rec.sentAt && now - new Date(rec.sentAt) < CHANGE_GAP_MS) continue;
          if (!forced && (rec.count ?? 1) >= MAX_PER_DAY) {
            if (await once(env, `cap:${key}`, 3 * 86400)) out.capped.push({ ...rec, staffId });
            continue;
          }
          rec = { ...rec, status: 'pending', attempts: 0, lastAttempt: null };
        }
        if (!forced && waiting(rec)) continue;
        if (!forced && hold(date, rec?.everSent ? 'change' : 'reminder', rots)) continue;
        const next = { date, staffId, ...(rec ?? {}), keys: rots.map((r) => r.key), labels: rots.map((r) => r.label), hash, hashV: HASH_VERSION, phone, status: 'pending' };
        await attempt(next, rec?.everSent ? 'change' : 'reminder', rots);
      }
      // Rappel déjà envoyé, mais l'intervenant n'a plus rien ce jour-là : annulation
      for (const [k, rec] of view.reminders) {
        if (!k.startsWith(`${date}:`) || groups.has(rec.staffId)) continue;
        if (!rec.everSent || rec.status === 'cancelled') continue;
        if (rec.status === 'failed' || waiting(rec) || hold(date, 'cancel')) continue;
        await attempt({ ...rec, status: 'pending' }, 'cancel', []);
      }
    }
  }

  // Alertes au gérant : rotations non couvertes (à la détection, puis à J-7 et J-2), échecs d'envoi
  const messages = [];
  for (const r of view.rotations) {
    if (r.covered) continue;
    const left = daysBetween(today, r.date);
    if (left > c.alertDays) continue;
    out.uncovered.push(r);
    const what = `${formatDay(r.date)} · ${r.label}${r.priority ? ' (arrivée le même jour)' : ''}`;
    if (await once(env, `unc:${r.key}:detect`)) {
      messages.push(`Personne pour le ménage du ${what}.`);
      // Détectée déjà dans la fenêtre J-7 ou J-2 : pas de rappel en double
      if (left <= 7) await once(env, `unc:${r.key}:j7`);
      if (left <= 2) await once(env, `unc:${r.key}:j2`);
    }
    else if (left <= 2 && await once(env, `unc:${r.key}:j2`)) messages.push(`Toujours personne pour le ménage du ${what} (dans ${left} jour${left > 1 ? 's' : ''}).`);
    else if (left <= 7 && await once(env, `unc:${r.key}:j7`)) messages.push(`Toujours personne pour le ménage du ${what} (dans ${left} jours).`);
  }
  // Rappel envoyé mais que l'opérateur n'a pas pu remettre (numéro invalide, téléphone éteint…)
  for (const rec of view.reminders.values()) {
    if (rec.status !== 'sent' || rec.delivery?.tone !== 'bad' || rec.date < today) continue;
    if (!await once(env, `undelivered:${rec.date}:${rec.staffId}:${rec.messageId}`)) continue;
    const s = staffById.get(rec.staffId);
    messages.push(`SMS de rappel non délivré à ${s?.name ?? 'un intervenant'} pour le ${formatDay(rec.date)} (${rec.delivery.label.toLowerCase()}). Préviens-le à la main.`);
  }
  for (const rec of out.capped) {
    const s = staffById.get(rec.staffId);
    messages.push(`Le ménage du ${formatDay(rec.date)} a encore changé pour ${s?.name ?? 'un intervenant'}, mais ${MAX_PER_DAY} SMS lui ont déjà été envoyés pour ce jour : préviens-le à la main (ou « Renvoyer » dans l’onglet Ménage).`);
  }
  for (const rec of out.failed) {
    const s = staffById.get(rec.staffId);
    messages.push(`SMS de rappel non envoyé à ${s?.name ?? 'un intervenant'} pour le ${formatDay(rec.date)} (${rec.error}). Préviens-le à la main.`);
  }
  if (messages.length) await alertManager(env, config, messages).catch((err) => console.error('Alerte ménage :', err.message));

  // Lodgify : synchronisation en échec depuis plus de 6 h
  if (state.lodgifyStale && state.lodgifyAt && now - new Date(state.lodgifyAt) > 6 * 3600e3
    && await once(env, `stale:${Math.floor(now / (6 * 3600e3))}`, 7 * 86400)) {
    await alertManager(env, config, [`Les réservations Lodgify ne sont plus à jour depuis le ${new Date(state.lodgifyAt).toLocaleString('fr-FR', { timeZone: tz })} : les rotations et rappels peuvent être faux.`], { mail: false }).catch(() => {});
  }

  // Ping du soir : une fois les rappels du lendemain partis (ou rien à envoyer)
  if (c.mode !== 'off' && env.HC_CLEANING_URL && nowMin >= sendMinutes(c)) {
    const recs = [...(await loadReminders(env, tomorrow))].filter(([k]) => k.startsWith(`${tomorrow}:`)).map(([, r]) => r);
    const groups = groupByStaff(view.rotations, tomorrow);
    const pending = [...groups.keys()].some((id) => !recs.some((r) => r.staffId === id && r.status === 'sent'));
    const failed = recs.filter((r) => r.status === 'failed');
    if ((!pending || held || failed.length) && await once(env, `hc:${today}`, 3 * 86400)) {
      const body = failed.length ? `Rappels non envoyés : ${failed.length}` : `Rappels du ${tomorrow} : ${groups.size} intervenant(s)`;
      await fetch(`${env.HC_CLEANING_URL}${failed.length ? '/fail' : ''}`, { method: 'POST', body, signal: AbortSignal.timeout(10000) }).catch((err) => console.error('healthchecks ménage injoignable', err.message));
    }
  }

  await publishCleaningSensors(env, state, view).catch(() => {});
  return { ...out, rotations: view.rotations };
}

async function alertManager(env, config, messages, { mail = true } = {}) {
  const ha = config.general.ha;
  if (haAvailable(env) && ha.service) {
    await haNotify(env, ha.service, { title: 'Ménage : à traiter', message: messages.join('\n').slice(0, 600), tag: 'll-menage' });
    if (ha.events) await haEvent(env, 'cleaning_alert', { messages });
  }
  if (mail && config.general.alertTo.length && config.general.mailFrom) {
    await sendMail(env, config.general, { to: config.general.alertTo }, {
      subject: `🧹 Ménage : ${messages.length > 1 ? `${messages.length} points` : 'un point'} à traiter`,
      text: `${messages.map((m) => `- ${m}`).join('\n')}\n\nDétail dans l’onglet Ménage du module.`,
      html: `<ul>${messages.map((m) => `<li>${m.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</li>`).join('')}</ul><p>Détail dans l’onglet Ménage du module.</p>`,
    }, { kind: 'alerte' });
  }
}

async function publishCleaningSensors(env, state, view) {
  if (!haAvailable(env) || !state.config.general.ha.sensors) return;
  const next = view.rotations.find((r) => r.date >= state.today);
  await haState(env, 'sensor.blanchisserie_prochaine_rotation', next?.date ?? 'aucune', {
    friendly_name: 'Ménage : prochaine rotation', icon: 'mdi:broom', device_class: next ? 'date' : undefined,
    logement: next?.label ?? null, intervenant: next?.staffName || null, sms: next?.sms?.label ?? null, prioritaire: next?.priority ?? false,
  });
  const unc = view.rotations.filter((r) => !r.covered && daysBetween(state.today, r.date) <= state.config.cleaning.alertDays);
  await haState(env, 'sensor.blanchisserie_rotations_non_couvertes', unc.length, {
    friendly_name: 'Ménage : rotations non couvertes', icon: 'mdi:account-alert', unit_of_measurement: 'rotations',
    dates: unc.slice(0, 10).map((r) => `${r.date} ${r.label}`),
  });
}

/** Aperçu d'une absence : rotations qui changeraient d'intervenant ou deviendraient non couvertes. */
export function previewUnavail(state, data, period) {
  const c = state.config.cleaning;
  const rotations = computeRotations(state.plans, { today: state.today, horizonDays: c.horizonDays, cleaning: c })
    .filter((r) => r.date >= period.from && r.date <= period.to);
  const before = assignRotations(rotations, data);
  const after = assignRotations(rotations, { ...data, unavail: [...data.unavail, period] });
  return before.map((b, i) => ({ rotation: b, before: b, after: after[i] }))
    .filter((x) => x.before.staffId !== x.after.staffId || Boolean(x.after.warning) !== Boolean(x.before.warning));
}
