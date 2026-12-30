// Tâches du logement : réparations, achats, entretien, améliorations, administratif.
//
// Clés du magasin, toutes nouvelles (une version antérieure les ignore) :
//   task:<id>         une tâche
//   message:<id>      un message noté (SMS, vocal, appel) et ce qu'il a déclenché
//   menagefait:<clé>  ménage signalé terminé
//   tasks:settings    réglages des tâches (jamais dans « config », qu'une 3.x réécrirait)

import { addDays, formatDay } from './linen.js';

export const TASK_PREFIX = 'task:';
export const MESSAGE_PREFIX = 'message:';
export const CLEAN_DONE_PREFIX = 'menagefait:';
const SETTINGS_KEY = 'tasks:settings';
const KEEP_DONE = 400 * 86400;

export const TYPES = {
  reparation: { label: 'Réparation', icon: 'alert' },
  achat: { label: 'Achat', icon: 'stock' },
  entretien: { label: 'Entretien', icon: 'refresh' },
  amelioration: { label: 'Amélioration', icon: 'home' },
  administratif: { label: 'Administratif', icon: 'list' },
};
export const STATUSES = { open: 'À faire', blocked: 'Bloquée', done: 'Terminée', cancelled: 'Annulée' };
export const WHO = { menage: 'Ménage', laverie: 'Laverie', moi: 'Moi' };
export const DEFAULT_SETTINGS = { remind: true, remindHour: 9 };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9]{6,24}$/;
const str = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);
export const isDate = (v) => ISO.test(v ?? '') && !Number.isNaN(Date.parse(v)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
export const isId = (v) => ID.test(v ?? '');
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8).padEnd(6, '0');

/** Montant saisi (« 12,50 ») → nombre, ou null. */
export function amount(v) {
  if (v == null || String(v).trim() === '') return null;
  const n = Number(String(v).replace(',', '.').replace(/[\s €]/g, ''));
  return Number.isFinite(n) && n >= 0 && n < 1e6 ? Math.round(n * 100) / 100 : null;
}

/** Toute tâche lue ou saisie passe par ici. */
export function normalizeTask(t = {}) {
  const kind = ['arrival', 'date'].includes(t.due?.kind) ? t.due.kind : 'none';
  const due = kind === 'none' ? { kind } : { kind, date: isDate(t.due.date) ? t.due.date : null, ...(kind === 'arrival' ? { bookingId: t.due.bookingId ? String(t.due.bookingId) : null } : {}) };
  return {
    id: isId(t.id) ? t.id : newId(),
    type: TYPES[t.type] ? t.type : 'reparation',
    title: str(t.title, 140) || 'Tâche sans titre',
    note: str(t.note, 2000),
    status: STATUSES[t.status] ? t.status : 'open',
    date: isDate(t.date) ? t.date : null,
    due: kind === 'date' && !due.date ? { kind: 'none' } : due,
    siteId: str(t.siteId, 60),
    propertyId: str(t.propertyId, 40),
    messageId: isId(t.messageId) ? t.messageId : null,
    photos: (Array.isArray(t.photos) ? t.photos : []).filter((p) => /^[a-z0-9-]+\.jpg$/.test(p)).slice(0, 8),
    cost: typeof t.cost === 'number' ? t.cost : amount(t.cost),
    createdAt: t.createdAt ?? new Date().toISOString(),
    createdBy: str(t.createdBy, 60),
    doneAt: t.doneAt ?? null,
    events: (Array.isArray(t.events) ? t.events : []).slice(-20),
  };
}

export const isOpen = (t) => t.status === 'open' || t.status === 'blocked';

export async function loadTasks(env) {
  const { keys } = await env.STATE.list({ prefix: TASK_PREFIX });
  const out = [];
  for (const { name } of keys) {
    const t = await env.STATE.get(name, 'json');
    if (t) out.push(normalizeTask(t));
  }
  return out;
}

export async function loadTask(env, id) {
  if (!isId(id)) return null;
  const t = await env.STATE.get(TASK_PREFIX + id, 'json');
  return t ? normalizeTask(t) : null;
}

/** Enregistre une tâche. `what` : ligne d'historique facultative. */
export async function saveTask(env, task, { by = '', what = '' } = {}) {
  const t = normalizeTask(task);
  if (what) t.events = [...t.events, { at: new Date().toISOString(), by, text: what }].slice(-20);
  // Une tâche en cours n'expire jamais ; une tâche close est gardée environ 13 mois
  await env.STATE.put(TASK_PREFIX + t.id, JSON.stringify(t), isOpen(t) ? {} : { expirationTtl: KEEP_DONE });
  return t;
}

export async function setStatus(env, id, status, by = '') {
  const t = await loadTask(env, id);
  if (!t) throw new Error('Tâche introuvable');
  if (!STATUSES[status]) throw new Error('Statut inconnu');
  return saveTask(env, { ...t, status, doneAt: status === 'done' ? new Date().toISOString() : null }, { by, what: STATUSES[status] });
}

// --- Séjours, échéances et jours libres -------------------------------------------------

const staysOf = (state, propertyId = '') => state.plans.flatMap((pl) => pl.stays)
  .filter((s) => !propertyId || s.propertyId === propertyId)
  .sort((a, b) => a.arrival.localeCompare(b.arrival));

/** Prochaine arrivée : celle du jour compte tant que son heure n'est pas passée. */
export function nextArrival(state, propertyId = '') {
  const hourOf = (s) => {
    const plan = state.plans.find((pl) => pl.stays.includes(s));
    return Number.parseInt(state.config.cleaning?.sites?.[plan?.site.id]?.arriveTime, 10) || 16;
  };
  return staysOf(state, propertyId).find((s) => s.arrival > state.today || (s.arrival === state.today && state.hour < hourOf(s))) ?? null;
}

/**
 * Échéance « avant la prochaine arrivée », attachée à une réservation précise : elle suit
 * une date qui change, passe à l'arrivée suivante si la réservation est annulée, et reste
 * en retard une fois l'arrivée passée (au lieu de glisser au séjour suivant).
 * Une tâche reprogrammée après cette arrivée (ici ou dans Todoist) vise celle qui suit sa date.
 */
export function refreshDue(task, state) {
  if (!isOpen(task) || task.due.kind !== 'arrival') return task;
  const { due } = task;
  const postponed = Boolean(task.date && due.date && task.date > due.date);
  const same = due.bookingId ? staysOf(state, task.propertyId).find((s) => s.id === due.bookingId) : null;
  if (same && !postponed) return same.arrival === due.date ? task : { ...task, due: { ...due, date: same.arrival } };
  if (!postponed && due.bookingId && due.date && due.date <= state.today) return task;
  const next = task.date > state.today ? staysOf(state, task.propertyId).find((s) => s.arrival >= task.date) : nextArrival(state, task.propertyId);
  const wanted = { kind: 'arrival', date: next?.arrival ?? null, bookingId: next?.id ?? null };
  return wanted.date === due.date && wanted.bookingId === due.bookingId ? task : { ...task, due: wanted };
}

/** Tâches à jour des réservations ; n'écrit que celles dont l'échéance a changé. */
export async function tasksFor(env, state) {
  const out = [];
  for (const t of await loadTasks(env)) {
    // Données Lodgify anciennes : ne rien déplacer
    const r = state.lodgifyStale ? t : refreshDue(t, state);
    if (r !== t) await saveTask(env, r);
    out.push(r);
  }
  return out;
}

/** Jours sans voyageurs entre deux séjours : [{ from, to, days }]. */
export function freeWindows(state, propertyId = '', horizon = 120, max = 5) {
  const stays = staysOf(state, propertyId);
  const out = [];
  let start = null;
  for (let i = 0; i <= horizon; i += 1) {
    const d = addDays(state.today, i);
    const busy = i === horizon || stays.some((s) => s.arrival <= d && d <= s.departure);
    if (!busy && !start) start = d;
    if (busy && start) {
      const to = addDays(d, -1);
      out.push({ from: start, to, days: Math.round((Date.parse(to) - Date.parse(start)) / 864e5) + 1 });
      start = null;
    }
  }
  return out.slice(0, max);
}

export const dueText = (t) => (t.due.kind === 'arrival'
  ? (t.due.date ? `avant l’arrivée du ${formatDay(t.due.date)}` : 'avant la prochaine arrivée')
  : t.due.kind === 'date' ? `au plus tard le ${formatDay(t.due.date)}` : '');

export const isLate = (t, today) => isOpen(t) && Boolean(t.due.date) && t.due.date < today;

const sortKey = (t) => [t.date, t.due.date].filter(Boolean).sort()[0] ?? '9999';
export const byDate = (a, b) => sortKey(a).localeCompare(sortKey(b)) || a.createdAt.localeCompare(b.createdAt);

/** À finir avant cette arrivée, sauf si la tâche est prévue plus tard. */
export const isBefore = (t, arrival) => Boolean(t.due.date) && t.due.date <= arrival && !(t.date > arrival);

/** Listes de l'onglet Tâches ; chaque tâche n'apparaît qu'une fois. */
export function groupTasks(tasks, state) {
  const { today } = state;
  const next = nextArrival(state);
  const g = { late: [], arrival: [], dated: [], undated: [], improve: [], blocked: [], done: [] };
  for (const t of [...tasks].sort(byDate)) {
    if (!isOpen(t)) g.done.push(t);
    else if (t.status === 'blocked') g.blocked.push(t);
    else if (isLate(t, today)) g.late.push(t);
    else if (next && isBefore(t, next.arrival)) g.arrival.push(t);
    else if (t.type === 'amelioration') g.improve.push(t);
    else if (t.date || t.due.date) g.dated.push(t);
    else g.undated.push(t);
  }
  g.done.sort((a, b) => String(b.doneAt ?? b.createdAt).localeCompare(String(a.doneAt ?? a.createdAt)));
  return { ...g, next };
}

/** Tâches à montrer un jour donné : prévues ce jour-là, sinon à leur échéance. En retard : aujourd'hui. */
export function tasksOn(tasks, date, today) {
  return tasks.filter((t) => {
    if (!isOpen(t)) return false;
    const day = t.date ?? t.due.date;
    return day && (day === date || (date === today && day < today));
  });
}

// --- Messages notés ------------------------------------------------------------------------

export async function saveMessage(env, m) {
  await env.STATE.put(MESSAGE_PREFIX + m.id, JSON.stringify(m), { expirationTtl: KEEP_DONE });
  return m;
}
export const loadMessage = async (env, id) => (isId(id) ? env.STATE.get(MESSAGE_PREFIX + id, 'json') : null);
export async function loadMessages(env, limit = 60) {
  const { keys } = await env.STATE.list({ prefix: MESSAGE_PREFIX });
  const out = [];
  for (const { name } of keys) { const m = await env.STATE.get(name, 'json'); if (m) out.push(m); }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

// --- Ménage terminé -------------------------------------------------------------------------

export async function loadCleanDone(env) {
  const { keys } = await env.STATE.list({ prefix: CLEAN_DONE_PREFIX });
  const out = {};
  for (const { name } of keys) out[name.slice(CLEAN_DONE_PREFIX.length)] = await env.STATE.get(name, 'json');
  return out;
}
export async function setCleanDone(env, key, rec) {
  if (!/^[\w-]+:\d{4}-\d{2}-\d{2}$/.test(key)) throw new Error('Ménage inconnu');
  if (rec) await env.STATE.put(CLEAN_DONE_PREFIX + key, JSON.stringify(rec), { expirationTtl: KEEP_DONE });
  else await env.STATE.delete(CLEAN_DONE_PREFIX + key);
}

// --- Réglages et rappels --------------------------------------------------------------------

export async function loadSettings(env) {
  const s = await env.STATE.get(SETTINGS_KEY, 'json').catch(() => null);
  const h = Number.parseInt(s?.remindHour, 10);
  return { remind: s?.remind !== false, remindHour: h >= 6 && h <= 21 ? h : DEFAULT_SETTINGS.remindHour };
}
export const saveSettings = (env, s) => env.STATE.put(SETTINGS_KEY, JSON.stringify({ remind: Boolean(s.remind), remindHour: Number(s.remindHour) }));

/** Tâches à rappeler aujourd'hui : prévues ce jour, ou échéance aujourd'hui ou demain. */
export function toRemind(tasks, today) {
  const lim = addDays(today, 1);
  return tasks.filter((t) => t.status === 'open' && (t.date === today || (t.due.date && t.due.date >= today && t.due.date <= lim)));
}
