// Todoist : découverte des projets, réglages, envoi des tâches et suivi.
//
// - Lecture du catalogue (projets, sections, étiquettes) et écritures par /sync. Chaque
//   commande porte un uuid enregistré AVANT l'envoi : la renvoyer ne crée pas de doublon.
// - Suivi tâche par tâche de celles créées par ce module.
// - Affichage (au choix) des autres tâches planifiées des projets ou sections choisis.
// Clés du magasin : todoist:settings, todoist:catalog, todoist:status, todoist:others, todoist:link:<tâche>.

import { randomUUID } from 'node:crypto';
import { loadState } from './app.js';
import { addDays, formatDay } from './linen.js';
import { TYPES, WHO, freeWindows, isOpen, loadMessage, loadTask, refreshDue, saveTask, setStatus, tasksFor } from './tasks.js';

const API = 'https://api.todoist.com/api/v1';
const SETTINGS_KEY = 'todoist:settings';
const CATALOG_KEY = 'todoist:catalog';
const STATUS_KEY = 'todoist:status';
const OTHERS_KEY = 'todoist:others';
const LINK_PREFIX = 'todoist:link:';
const DAY = 86400e3;
const REF = (id) => `Réf. Intendance ${id}`;

export const MODES = { off: 'Désactivé', test: 'Rodage', live: 'En service' };
export const SENDS = { auto: 'Automatique', ask: 'À la demande', never: 'Jamais' };
export const DATE_RULES = { none: 'Aucune', today: 'Le jour même', tomorrow: 'Le lendemain', weekend: 'Le prochain samedi', due: 'Avant l’échéance', free: 'Premier jour sans voyageurs', departure: 'Au prochain départ' };
export const PRIORITIES = { auto: 'P1 si échéance sous 48 h, sinon P2', 1: 'P1', 2: 'P2', 3: 'P3', 4: 'P4' };

const base = { dest: '', time: '', deadline: true, eve: 1, before: 0, duration: 0, reminder: false };
export const TYPE_DEFAULTS = {
  reparation: { ...base, send: 'auto', date: 'today', priority: 'auto' },
  achat: { ...base, send: 'auto', date: 'due', before: 2, priority: '2' },
  entretien: { ...base, send: 'auto', date: 'due', before: 7, priority: '3' },
  amelioration: { ...base, send: 'ask', date: 'free', priority: '4' },
  administratif: { ...base, send: 'auto', date: 'tomorrow', priority: '3' },
};

const int = (v, d, min, max) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Destination : '' (réglage général), 'p:<projet>' ou 's:<section>'. */
const DEST = /^(?:[ps]:[\w-]{1,40})?$/;

export function normalizeSettings(s = {}) {
  const types = {};
  for (const [k, d] of Object.entries(TYPE_DEFAULTS)) {
    const t = { ...d, ...(s?.types?.[k] ?? {}) };
    const time = TIME.test(t.time) ? t.time : '';
    types[k] = { send: SENDS[t.send] ? t.send : d.send, dest: DEST.test(t.dest) ? t.dest : '', date: DATE_RULES[t.date] ? t.date : d.date, before: int(t.before, d.before, 0, 60), time,
      deadline: Boolean(t.deadline), eve: int(t.eve, 1, 0, 14), priority: PRIORITIES[t.priority] ? String(t.priority) : d.priority, duration: int(t.duration, 0, 0, 1440), reminder: Boolean(t.reminder) && Boolean(time) };
  }
  return {
    mode: MODES[s?.mode] ? s.mode : 'off',
    dest: DEST.test(s?.dest ?? '') ? s.dest ?? '' : '',
    labels: [...new Set((Array.isArray(s?.labels) ? s.labels : ['gite']).map((l) => String(l).trim().replace(/^@/, '').slice(0, 60)).filter(Boolean))].slice(0, 10),
    // Montrer aussi les tâches planifiées déjà présentes dans ces projets ou sections
    show: s?.show !== false,
    // Seules les tâches créées après la mise en service partent d'elles-mêmes
    enabledAt: s?.enabledAt ?? null,
    types,
  };
}
export const loadSettings = async (env) => normalizeSettings(await env.STATE.get(SETTINGS_KEY, 'json') ?? {});
export async function saveSettings(env, next) {
  const cur = await loadSettings(env);
  const s = normalizeSettings(next);
  s.enabledAt = s.mode === 'live' ? (cur.mode === 'live' && cur.enabledAt ? cur.enabledAt : new Date().toISOString()) : null;
  await env.STATE.put(SETTINGS_KEY, JSON.stringify(s));
  return s;
}

// --- Appels -----------------------------------------------------------------------------------

export class TodoistError extends Error {
  constructor(message, { status = 0, transient = false } = {}) { super(message); this.status = status; this.transient = transient; }
}

async function call(env, path, { form = null } = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      method: form ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${env.TODOIST_API_TOKEN}`, ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
      ...(form ? { body: new URLSearchParams(form).toString() } : {}),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw new TodoistError(err?.name === 'TimeoutError' ? 'Todoist ne répond pas' : 'Todoist est injoignable', { transient: true });
  }
  const text = await res.text().catch(() => '');
  if (res.ok) { try { return JSON.parse(text); } catch { throw new TodoistError('Réponse de Todoist illisible', { transient: true }); } }
  if (res.status === 401 || res.status === 403) throw new TodoistError('Todoist refuse le jeton : vérifie-le dans la configuration du module', { status: res.status });
  if (res.status === 429) throw new TodoistError('Todoist limite le nombre d’appels, nouvel essai au prochain passage', { status: 429, transient: true });
  throw new TodoistError(`Todoist a répondu une erreur ${res.status}`, { status: res.status, transient: res.status >= 500 });
}

const yes = (v) => v === true || v === 1;

/** Lit projets, sections et étiquettes. Du compte, seule la formule (payante ou non) est gardée. */
export async function discover(env) {
  const r = await call(env, '/sync', { form: { sync_token: '*', resource_types: JSON.stringify(['projects', 'sections', 'labels', 'user']) } });
  const alive = (x) => x?.id != null && !yes(x.is_deleted) && !yes(x.is_archived);
  const order = (k) => (a, b) => (a[k] ?? 0) - (b[k] ?? 0);
  const raw = (r.projects ?? []).filter(alive).sort(order('child_order'));
  const ids = new Set(raw.map((p) => String(p.id)));
  const projects = [];
  // Sous-projets sous leur parent, avec le nom complet
  const walk = (parent, prefix, depth) => {
    for (const p of raw.filter((x) => (x.parent_id && ids.has(String(x.parent_id)) ? String(x.parent_id) : null) === parent)) {
      const name = `${prefix}${p.name}`;
      projects.push({ id: String(p.id), name, inbox: yes(p.inbox_project) || String(p.id) === String(r.user?.inbox_project_id ?? '') });
      if (depth < 8) walk(String(p.id), `${name} / `, depth + 1);
    }
  };
  walk(null, '', 0);
  const sections = (r.sections ?? []).filter((s) => alive(s) && ids.has(String(s.project_id))).sort(order('section_order')).map((s) => ({ id: String(s.id), projectId: String(s.project_id), name: String(s.name) }));
  const premium = yes(r.user?.is_premium) || Boolean(r.user?.premium_status && r.user.premium_status !== 'not_premium');
  const catalog = { at: new Date().toISOString(), projects, sections, labels: (r.labels ?? []).filter(alive).map((l) => String(l.name)), premium };
  await env.STATE.put(CATALOG_KEY, JSON.stringify(catalog));
  return catalog;
}
export const loadCatalog = (env) => env.STATE.get(CATALOG_KEY, 'json');
export const loadStatus = async (env) => (await env.STATE.get(STATUS_KEY, 'json')) ?? { error: null, since: null, transient: false, at: null };

/** Destination réelle : { projectId, sectionId, label }, ou null si elle n'existe plus. */
export function resolveDest(dest, catalog) {
  const [k, id] = [dest.slice(0, 1), dest.slice(2)];
  const section = k === 's' ? catalog?.sections.find((s) => s.id === id) : null;
  const project = catalog?.projects.find((p) => p.id === (section ? section.projectId : k === 'p' ? id : ''));
  return project ? { projectId: project.id, sectionId: section?.id ?? null, label: `${project.name}${section ? `, ${section.name}` : ''}` } : null;
}
export const destOf = (settings, type, catalog) => resolveDest(settings.types[type]?.dest || settings.dest, catalog);

// --- Contenu d'une tâche -------------------------------------------------------------------------

/** Date, échéance, priorité et textes envoyés pour une tâche. */
export async function payloadFor(env, task, { settings, catalog, state }) {
  const t = settings.types[task.type];
  const { today } = state;
  const late = (d) => (d && d < today ? today : d);
  // « Avant l'arrivée » : l'échéance Todoist est un jour, sans heure ; la veille par défaut
  // (ou le jour même si la veille était déjà passée à la création). Ne dépend pas du jour courant.
  const eve = task.due.kind === 'arrival' && task.due.date ? addDays(task.due.date, -t.eve) : null;
  // Jamais avant le jour prévu : tâche prévue le jour même de l'arrivée
  const due = eve && eve >= task.createdAt.slice(0, 10) && !(task.date > eve) ? eve : task.due.date ?? null;
  const deadline = t.deadline ? due : null;
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const rule = {
    none: null, today, tomorrow: addDays(today, 1), weekend: addDays(today, (6 - weekday + 7) % 7), due: due ? addDays(due, -t.before) : null,
    free: freeWindows(state, task.propertyId)[0]?.from ?? null,
    departure: state.plans.flatMap((pl) => pl.stays).map((s) => s.departure).filter((d) => d >= today).sort()[0] ?? null,
  }[t.date];
  let date = late(task.date ?? rule);
  if (!task.date && date && due && date > late(due)) date = late(due);
  const soon = due && due <= addDays(today, 2);
  const priority = t.priority === 'auto' ? (soon ? 1 : 2) : Number(t.priority);
  const msg = task.messageId ? await loadMessage(env, task.messageId) : null;
  const description = [task.note, msg ? `Signalé par : ${WHO[msg.who]}, le ${formatDay(msg.at.slice(0, 10))}` : '', deadline && !catalog?.premium ? `Échéance : ${formatDay(deadline)}` : '', REF(task.id)].filter(Boolean).join('\n');
  return { content: task.title, description, local: task.date, date, time: date ? t.time : '', deadline: catalog?.premium ? deadline : null, shownDeadline: deadline, priority, duration: catalog?.premium && t.time && date ? t.duration : 0, reminder: t.reminder && Boolean(date && t.time) };
}

const dueArg = (date, time) => (date ? { date: time ? `${date}T${time}:00` : date } : null);

function addArgs(p, dest, labels) {
  return { content: p.content, description: p.description, project_id: dest.projectId, ...(dest.sectionId ? { section_id: dest.sectionId } : {}), ...(p.date ? { due: dueArg(p.date, p.time) } : {}), ...(p.deadline ? { deadline: { date: p.deadline } } : {}),
    // Priorités inversées dans l'API : P1 vaut 4
    priority: 5 - p.priority, ...(labels.length ? { labels } : {}), ...(p.duration ? { duration: { amount: p.duration, unit: 'minute' } } : {}), ...(p.reminder ? { auto_reminder: true } : {}) };
}

// --- Liens tâche ↔ Todoist --------------------------------------------------------------------------

export const loadLink = (env, id) => env.STATE.get(LINK_PREFIX + id, 'json');
const saveLink = (env, id, l) => env.STATE.put(LINK_PREFIX + id, JSON.stringify(l), l.closed ? { expirationTtl: 400 * 86400 } : {});
export const taskUrl = (link) => `https://app.todoist.com/app/task/${encodeURIComponent(link.todoistId)}`;

/** Choix pour une tâche : l'envoyer (ou la renvoyer), éventuellement ailleurs que prévu, ou ne jamais l'envoyer. */
export async function queueTask(env, id, dest = '') {
  const cur = await loadLink(env, id);
  if (cur?.state === 'sent') return cur;
  // Un envoi resté sans réponse garde son uuid : il a peut-être abouti
  const link = cur?.pending ? cur
    // Mise à jour refusée : la tâche existe, reprendre le suivi au lieu d'en créer une autre
    : cur?.state === 'error' && cur.todoistId ? { ...cur, state: 'sent', error: undefined }
      : { state: 'queued', dest: DEST.test(dest) ? dest : '' };
  await saveLink(env, id, link);
  return link;
}
export async function skipTask(env, id) {
  const cur = await loadLink(env, id);
  if (cur?.state !== 'sent' && !cur?.pending) await saveLink(env, id, { state: 'skip' });
}

async function setTaskStatus(env, error) {
  const cur = await loadStatus(env);
  const at = new Date().toISOString();
  await env.STATE.put(STATUS_KEY, JSON.stringify(error
    ? { error: error.message, transient: Boolean(error.transient), since: cur.error ? cur.since : at, at }
    : { error: null, since: null, transient: false, at }));
}

/** Problème à signaler sur l'accueil : tout de suite s'il faut agir, après 24 h s'il est passager. */
export const needsAttention = (s, now = Date.now()) => Boolean(s?.error && (!s.transient || now - Date.parse(s.since) > DAY));

/** Envoie des commandes ; renvoie uuid → 'ok' ou erreur, et les identifiants créés. */
async function send(env, commands) {
  const r = await call(env, '/sync', { form: { commands: JSON.stringify(commands) } });
  return { status: r.sync_status ?? {}, ids: r.temp_id_mapping ?? {} };
}

/** Jour d'une date Todoist ; une heure en temps universel est ramenée au fuseau du module. */
const dayOf = (d, tz = 'Europe/Paris') => (!d ? null : /Z$/.test(d) ? new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(d)) : String(d).slice(0, 10));

/** Relit en une fois les tâches encore actives, par lots. */
async function activeTasks(env, ids) {
  const found = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const page = await call(env, `/tasks?${new URLSearchParams({ ids: ids.slice(i, i + 50).join(','), limit: '200' })}`);
    for (const t of page.results ?? []) found.set(String(t.id), t);
  }
  return found;
}

/** État d'une tâche dans Todoist : 'active', 'done' ou 'missing'. */
async function remote(env, link, active) {
  const known = active.get(link.todoistId);
  if (known && !yes(known.checked) && !yes(known.is_deleted)) return { state: 'active', date: dayOf(known.due?.date, env.TZ) };
  try {
    const t = await call(env, `/tasks/${encodeURIComponent(link.todoistId)}`);
    if (yes(t.is_deleted)) return { state: 'missing' };
    return yes(t.checked) || yes(t.is_completed) ? { state: 'done' } : { state: 'active', date: dayOf(t.due?.date, env.TZ) };
  } catch (err) {
    if (err.status !== 404) throw err;
  }
  // Cochée ou supprimée : l'adresse ne répond que pour les tâches actives
  const since = new Date(Math.max(Date.parse(link.sentAt) - DAY, Date.now() - 80 * DAY)).toISOString();
  let cursor = '';
  for (let i = 0; i < 10; i += 1) {
    const q = new URLSearchParams({ since, until: new Date(Date.now() + DAY).toISOString(), limit: '200', ...(cursor ? { cursor } : {}) });
    const page = await call(env, `/tasks/completed/by_completion_date?${q}`);
    if ((page.items ?? page.results ?? []).some((t) => String(t.id) === link.todoistId || String(t.task_id) === link.todoistId)) return { state: 'done' };
    cursor = page.next_cursor;
    if (!cursor) break;
  }
  return { state: 'missing' };
}

/** Retrouve une tâche créée dont la réponse s'est perdue, par sa référence. */
async function findCreated(env, id, projectId) {
  let cursor = '';
  for (let i = 0; i < 10; i += 1) {
    const page = await call(env, `/tasks?${new URLSearchParams({ project_id: projectId, limit: '200', ...(cursor ? { cursor } : {}) })}`);
    const hit = (page.results ?? []).find((t) => String(t.description ?? '').includes(REF(id)));
    if (hit) return String(hit.id);
    cursor = page.next_cursor;
    if (!cursor) return null;
  }
  return null;
}

let chain = Promise.resolve();
/** Un seul passage à la fois. */
export function syncTodoist(env, opts = {}) {
  const run = chain.then(async () => {
    let out = null;
    let others = false;
    try { out = await pass(env, opts); } finally { others = await refreshOthers(env).catch((err) => { console.error('Tâches Todoist :', err.message); return false; }); }
    // Quelque chose a-t-il changé pour les pages affichées ?
    return { ...out, changed: others || Boolean(out.completed + out.gone + out.dated + out.created) };
  });
  chain = run.catch(() => {});
  return run;
}
/**
 * Relecture à l'ouverture d'une page : au plus une toutes les 30 secondes.
 * @returns true si l'affichage est à rafraîchir
 */
export async function freshen(env, now = Date.now()) {
  if (!env.TODOIST_API_TOKEN || !(await loadSettings(env)).dest) return false;
  if (now - (env.todoistFresh ?? 0) < 30_000) return false;
  env.todoistFresh = now;
  return (await syncTodoist(env)).changed;
}

/** Lance un passage sans faire attendre la page. */
export const kick = (env) => { if (env.TODOIST_API_TOKEN) env.todoistRun = syncTodoist(env).catch((err) => console.error('Todoist :', err.message)); };

async function pass(env, { now = new Date(), maxAgeMs } = {}) {
  const out = { created: 0, updated: 0, closed: 0, completed: 0, gone: 0, dated: 0 };
  const settings = await loadSettings(env);
  if (!env.TODOIST_API_TOKEN || settings.mode !== 'live' || !settings.dest) return out;
  try {
    let catalog = await loadCatalog(env);
    if (!catalog || now.getTime() - Date.parse(catalog.at) > DAY) catalog = await discover(env);
    // Lodgify en panne : attendre, les échéances dépendent des réservations
    const state = await loadState(env, now, { maxAgeMs }).catch(() => null);
    if (!state || state.lodgifyStale) {
      await setTaskStatus(env, new TodoistError('Lodgify ne répond pas : l’envoi vers Todoist reprendra ensuite', { transient: true }));
      return out;
    }
    const ctx = { settings, catalog, state };
    const problems = [];
    const jobs = [];
    const all = await tasksFor(env, state);
    const links = new Map(await Promise.all(all.map(async (t) => [t.id, await loadLink(env, t.id)])));
    const active = await activeTasks(env, all.filter((t) => isOpen(t)).map((t) => links.get(t.id)).filter((l) => l?.state === 'sent' && !l.pending && !l.closed).map((l) => l.todoistId));
    for (let task of all) {
      let link = await loadLink(env, task.id);
      const conf = settings.types[task.type];
      if (!link) {
        if (!isOpen(task) || conf.send !== 'auto' || !settings.enabledAt || task.createdAt < settings.enabledAt) continue;
        link = { state: 'queued' };
      }
      if (link.state === 'skip' || link.state === 'gone' || link.state === 'error') continue;
      // Commande restée sans réponse : la renvoyer telle quelle, avec le même uuid
      if (link.pending) {
        const id = link.pending.type === 'item_add' ? await findCreated(env, task.id, link.projectId) : null;
        if (id) {
          const { pending, ...rest } = link;
          await saveLink(env, task.id, { ...rest, state: 'sent', todoistId: id, misses: 0 });
          out.created += 1;
        } else jobs.push({ task, link });
        continue;
      }
      if (link.state === 'queued') {
        if (!isOpen(task)) continue;
        const dest = link.dest ? resolveDest(link.dest, catalog) : destOf(settings, task.type, catalog);
        if (!dest) { problems.push(`La destination Todoist de « ${TYPES[task.type].label} » n’existe plus : choisis-en une autre`); continue; }
        const p = await payloadFor(env, task, ctx);
        link = { ...link, pending: { type: 'item_add', uuid: randomUUID(), temp_id: randomUUID(), args: addArgs(p, dest, settings.labels) }, sent: { content: p.content, description: p.description, deadline: p.deadline, date: p.date, local: p.local }, projectId: dest.projectId, label: dest.label, sentAt: now.toISOString() };
      } else if (isOpen(task)) {
        if (link.closed) link = { ...link, pending: { type: 'item_uncomplete', uuid: randomUUID(), args: { id: link.todoistId } } };
        else {
          const r = await remote(env, link, active);
          // Terminée ou modifiée ici pendant l'appel : reprendre la version à jour
          task = await loadTask(env, task.id) ?? task;
          if (!isOpen(task)) continue;
          if (r.state === 'done') {
            await setStatus(env, task.id, 'done', 'Todoist');
            await saveLink(env, task.id, { ...link, closed: true, misses: 0 });
            out.completed += 1;
            continue;
          }
          if (r.state === 'missing') {
            // Une tâche tout juste cochée peut manquer un instant : trois absences de suite
            const misses = (link.misses ?? 0) + 1;
            await saveLink(env, task.id, misses >= 3 ? { ...link, state: 'gone', misses } : { ...link, misses });
            if (misses >= 3) out.gone += 1;
            continue;
          }
          // Date changée ici depuis le dernier échange : elle l'emporte. Sinon, reprendre celle de Todoist
          const moved = task.date !== (link.sent.local ?? null);
          if (!moved && r.date !== link.sent.date) {
            task = await saveTask(env, { ...task, date: r.date }, { by: 'Todoist', what: r.date ? `Prévue le ${formatDay(r.date)}` : 'Date retirée' });
            // Reportée après l'arrivée visée : l'échéance passe à l'arrivée suivante
            const later = refreshDue(task, state);
            if (later !== task) task = await saveTask(env, later);
            out.dated += 1;
            link = { ...link, sent: { ...link.sent, date: r.date, local: r.date } };
            await saveLink(env, task.id, link);
          }
          const p = await payloadFor(env, task, ctx);
          const args = {};
          for (const k of ['content', 'description']) if (p[k] !== link.sent[k]) args[k] = p[k];
          if (p.deadline !== link.sent.deadline) args.deadline = p.deadline ? { date: p.deadline } : null;
          if (moved) args.due = dueArg(task.date, conf.time);
          if (!Object.keys(args).length) {
            if (link.misses) await saveLink(env, task.id, { ...link, misses: 0 });
            continue;
          }
          link = { ...link, pending: { type: 'item_update', uuid: randomUUID(), args: { id: link.todoistId, ...args } }, next: { content: p.content, description: p.description, deadline: p.deadline, date: moved ? task.date : link.sent.date, local: task.date }, misses: 0 };
        }
      } else if (!link.closed) {
        link = { ...link, pending: { type: 'item_close', uuid: randomUUID(), args: { id: link.todoistId } } };
      } else continue;
      await saveLink(env, task.id, link);
      jobs.push({ task, link });
    }
    for (let i = 0; i < jobs.length; i += 50) {
      const lot = jobs.slice(i, i + 50);
      // Le lien doit être sur le disque avant l'envoi : un arrêt brutal ne crée pas de doublon
      env.STATE.flush?.();
      const { status, ids } = await send(env, lot.map(({ link }) => link.pending));
      for (const { task, link } of lot) {
        const { pending, next, ...rest } = link;
        const r = status[pending.uuid];
        if (r === 'ok') {
          if (pending.type === 'item_add') {
            const id = ids[pending.temp_id] ?? await findCreated(env, task.id, link.projectId);
            if (!id) { problems.push(`Envoi de « ${task.title} » à vérifier dans Todoist`); await saveLink(env, task.id, { ...rest, state: 'error', error: 'Todoist a accepté l’envoi sans donner la tâche : vérifie qu’elle existe avant de renvoyer' }); continue; }
            await saveLink(env, task.id, { ...rest, state: 'sent', todoistId: String(id), misses: 0 });
            out.created += 1;
          } else {
            await saveLink(env, task.id, { ...rest, ...(next ? { sent: next } : {}), closed: pending.type === 'item_close' ? true : pending.type === 'item_uncomplete' ? false : rest.closed });
            if (pending.type === 'item_close') out.closed += 1; else out.updated += 1;
          }
        } else if (r && Number(r.http_code) >= 400 && Number(r.http_code) < 500 && Number(r.http_code) !== 429) {
          // Refus définitif : ne pas insister. Une tâche disparue de Todoist est détachée
          const gone = pending.type !== 'item_add' && Number(r.http_code) === 404;
          await saveLink(env, task.id, gone ? { ...rest, state: 'gone' } : { ...rest, state: 'error', error: String(r.error ?? 'refusé').slice(0, 200) });
          if (!gone) problems.push(`Todoist refuse « ${task.title} » : ${r.error ?? 'erreur'}`);
        } // sinon : commande gardée, renvoyée au prochain passage
      }
    }
    await setTaskStatus(env, problems.length ? new TodoistError(problems[0]) : null);
    return out;
  } catch (err) {
    await setTaskStatus(env, err instanceof TodoistError ? err : new TodoistError(err.message, { transient: true }));
    throw err;
  }
}

// --- Tâches déjà présentes dans Todoist ----------------------------------------------------------------

/** Texte simple d'un titre Todoist (liens et gras retirés). */
const plain = (s) => String(s ?? '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '').trim().slice(0, 300);

/** Relit les tâches des destinations choisies. Les listes incomplètes ne remplacent pas la précédente. */
export async function refreshOthers(env) {
  const settings = await loadSettings(env);
  if (!env.TODOIST_API_TOKEN || !settings.show || !settings.dest) { await env.STATE.delete(OTHERS_KEY); return false; }
  const catalog = await loadCatalog(env);
  const dests = [...new Set([settings.dest, ...Object.values(settings.types).filter((t) => t.send !== 'never').map((t) => t.dest)].filter(Boolean))];
  const section = new Map((catalog?.sections ?? []).map((s) => [s.id, s.name]));
  const project = new Map((catalog?.projects ?? []).map((p) => [p.id, p.name]));
  const found = new Map();
  let undated = 0;
  for (const d of dests) {
    const dest = resolveDest(d, catalog);
    if (!dest) continue;
    let cursor = '';
    for (let i = 0; i < 10; i += 1) {
      const page = await call(env, `/tasks?${new URLSearchParams({ ...(dest.sectionId ? { section_id: dest.sectionId } : { project_id: dest.projectId }), limit: '200', ...(cursor ? { cursor } : {}) })}`);
      for (const t of page.results ?? []) {
        const id = String(t.id);
        if (found.has(id) || yes(t.checked) || yes(t.is_deleted)) continue;
        const date = dayOf(t.due?.date, env.TZ);
        const deadline = dayOf(t.deadline?.date, env.TZ);
        const at = String(t.due?.date ?? '');
        if (!date && !deadline) undated += 1;
        found.set(id, { id, title: plain(t.content), date, deadline, recurring: yes(t.due?.is_recurring), priority: 5 - (Number(t.priority) || 1),
          time: /T/.test(at) ? (/Z$/.test(at) ? new Intl.DateTimeFormat('fr-FR', { timeZone: env.TZ || 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date(at)) : at.slice(11, 16)) : '',
          where: section.get(String(t.section_id)) ?? project.get(String(t.project_id)) ?? '' });
      }
      cursor = page.next_cursor;
      if (!cursor) break;
    }
  }
  const tasks = [...found.values()].filter((t) => t.date || t.deadline).sort((a, b) => a.id.localeCompare(b.id));
  const before = await env.STATE.get(OTHERS_KEY, 'json');
  await env.STATE.put(OTHERS_KEY, JSON.stringify({ at: new Date().toISOString(), undated, tasks }));
  return JSON.stringify(before?.tasks ?? []) !== JSON.stringify(tasks);
}

/** Tâches Todoist planifiées à montrer, sans celles qui viennent du module. */
export async function loadOthers(env) {
  const o = await env.STATE.get(OTHERS_KEY, 'json');
  if (!o || !env.TODOIST_API_TOKEN) return [];
  const { keys } = await env.STATE.list({ prefix: LINK_PREFIX });
  const own = new Set((await Promise.all(keys.map((k) => env.STATE.get(k.name, 'json')))).map((l) => l?.todoistId).filter(Boolean));
  return o.tasks.filter((t) => !own.has(t.id)).map((t) => ({ ...t, day: t.date ?? t.deadline, url: taskUrl({ todoistId: t.id }) }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.priority - b.priority);
}

/** Termine une tâche Todoist affichée ici (une tâche récurrente passe à la date suivante). */
export async function closeOther(env, id) {
  const o = await env.STATE.get(OTHERS_KEY, 'json');
  if (!o?.tasks.some((t) => t.id === id)) throw new TodoistError('Tâche Todoist introuvable');
  const uuid = randomUUID();
  const r = (await send(env, [{ type: 'item_close', uuid, args: { id } }])).status[uuid];
  if (r !== 'ok') throw new TodoistError(`Todoist refuse : ${r?.error ?? 'réponse inattendue'}`);
  await env.STATE.put(OTHERS_KEY, JSON.stringify({ ...o, tasks: o.tasks.filter((t) => t.id !== id) }));
}

/** Tâches ouvertes qui ne sont pas dans Todoist (créées avant la mise en service, ou à la demande). */
export async function unsent(env, tasks, settings) {
  const out = [];
  for (const t of tasks.filter(isOpen)) {
    if (settings.types[t.type].send === 'never') continue;
    const l = await loadLink(env, t.id);
    if (!l) out.push(t);
  }
  return out;
}
