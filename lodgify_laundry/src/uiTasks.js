// Interface des tâches : saisie d'un message, onglet Tâches, détail, rupture de stock,
// onglet Logement. Le gérant est le seul utilisateur.

import { cachedProperties, correctStock, loadState, lodgifyErrorText, setPickupDone, setReturnStatus } from './app.js';
import { parseMessage } from './capture.js';
import { computeRotations } from './cleaning.js';
import { loadCleaningData } from './cleaningRun.js';
import { loadConfig } from './config.js';
import { addDays, esc, formatDay, todayIn } from './linen.js';
import { archiveLots, loadWashes, saveWashes } from './lots.js';
import { deletePhoto, readPhoto, savePhoto } from './photos.js';
import { dailyProjection, pluralLabel } from './planning.js';
import {
  STATUSES, TYPES, WHO, amount, dueText, freeWindows, groupTasks, isDate, isId, isLate, isOpen, loadCleanDone, loadMessage, loadMessages,
  loadSettings, loadTask, newId, nextArrival, refreshDue, saveMessage, saveSettings, saveTask, setCleanDone, setStatus, tasksFor,
} from './tasks.js';
import { ACCENTS, saveAccent } from './accent.js';
import { kick } from './todoist.js';
import { todoistBlock, todoistRoute, todoistRow, todoistWarning } from './uiTodoist.js';
import { CONFIG_NAV, chip, icon, layout } from './uikit.js';

const enc = encodeURIComponent;
const redirect = (path, msg, kind = 'ok') => {
  const [p, hash] = path.split('#');
  return new Response(null, { status: 303, headers: { location: `${p}${msg ? `${p.includes('?') ? '&' : '?'}${kind}=${enc(msg)}` : ''}${hash ? `#${hash}` : ''}` } });
};
const BACK = /^\/(taches|planning(\?[\w=&%.,:-]*)?|stock|tache\?id=[a-z0-9]+)?$/;
const safeBack = (v, d = '/taches') => (BACK.test(String(v ?? '')) ? String(v) : d);
const when = (iso, tz) => new Intl.DateTimeFormat('fr-FR', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const failed = (ctx, title, err) => layout(ctx, title, `<h1>${title}</h1><div class="card t-bad">${esc(lodgifyErrorText(err.message))}</div>`);
/** Date courte (« 30/12 ») pour les listes déroulantes étroites. */
const dm = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;
const activeProps = (config) => Object.entries(config.properties).filter(([, p]) => p.enabled && p.siteId).map(([id, p]) => ({ id, ...p }));

/** Accusé d'un formulaire : liste déroulante. */
const select = (name, options, value, attrs = '') => `<select name="${name}" ${attrs}>${options.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(value) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const typeOptions = Object.entries(TYPES).map(([k, t]) => [k, t.label]);

// --- Tâche en une ligne ----------------------------------------------------------------------

export function taskRow(t, { today, back = '/taches', names = {} } = {}) {
  const late = isLate(t, today);
  const meta = [TYPES[t.type].label, names[t.propertyId], t.status === 'blocked' ? 'bloquée' : '', t.date ? `prévue ${t.date === today ? 'aujourd’hui' : `le ${formatDay(t.date)}`}` : '', dueText(t)].filter(Boolean).join(' · ');
  const done = t.status === 'done';
  return `<div class="tk${isOpen(t) ? '' : ' closed'}"><form method="post" action="/tache/statut"><input type="hidden" name="id" value="${t.id}"><input type="hidden" name="status" value="${done ? 'open' : 'done'}"><input type="hidden" name="back" value="${esc(back)}">
    <button class="tk-c${done ? ' on' : ''}" aria-label="${done ? 'Rouvrir' : 'Terminer'} : ${esc(t.title)}" title="${done ? 'Rouvrir' : 'Terminer'}">${icon('check', 16)}</button></form>
    <a class="tk-m" href="/tache?id=${t.id}"><b>${esc(t.title)}</b><small${late ? ' class="late"' : ''}>${late ? 'En retard · ' : ''}${esc(meta)}</small></a>${t.photos.length ? `<span class="mut" title="${plural(t.photos.length, 'photo')}">${icon('camera', 16)}</span>` : ''}</div>`;
}

// --- Onglet Tâches ------------------------------------------------------------------------------

async function pageTasks(env, ctx) {
  let state;
  try { state = await loadState(env); } catch (err) { return failed(ctx, 'Tâches', err); }
  const tasks = await tasksFor(env, state);
  const props = activeProps(state.config);
  const names = props.length > 1 ? Object.fromEntries(props.map((p) => [p.id, p.name])) : {};
  const g = groupTasks(tasks, state);
  const list = (title, rows, cls = '') => (rows.length ? `<section class="tk-g ${cls}"><h2>${title}</h2>${rows.map((t) => taskRow(t, { today: state.today, names })).join('')}</section>` : '');
  const open = tasks.filter(isOpen).length;
  return layout(ctx, 'Tâches', `<div class="head"><div><h1>Tâches</h1><p class="sub">${open ? `${plural(open, 'tâche')} à faire` : 'Rien à faire'}</p></div><a class="btn soft" href="/tache/nouvelle">${icon('plus', 16)}Ajouter</a></div>
    ${await todoistWarning(env)}
    ${open ? '' : `<div class="card mut">Colle ou dicte un message reçu, ou ajoute une tâche : réparation, achat, entretien, amélioration.</div>`}
    ${list('En retard', g.late, 'late')}
    ${list(g.next ? `Avant l’arrivée du ${esc(formatDay(g.next.arrival))}` : 'Avant la prochaine arrivée', g.arrival)}
    ${list('À venir', g.dated)}${list('Sans date', g.undated)}${list('Bloquées', g.blocked)}${list('Améliorations', g.improve)}
    ${g.done.length ? `<details class="ag-quiet"><summary>${icon('arrow', 14)} ${plural(g.done.length, 'terminée')} ou annulée${g.done.length > 1 ? 's' : ''}</summary>${g.done.slice(0, 60).map((t) => taskRow(t, { today: state.today, names })).join('')}</details>` : ''}`,
  { counts: { '/taches': g.late.length + g.arrival.length } });
}

// --- Formulaire d'une tâche ---------------------------------------------------------------------

function dueFields(t, next) {
  return `<div class="fields"><div><label for="t-date">Date prévue</label><input id="t-date" type="date" name="date" value="${esc(t.date ?? '')}"></div>
    <div><label for="t-due">Échéance</label>${select('dueKind', [['none', 'Aucune'], ['arrival', next ? `Avant l’arrivée du ${dm(next.arrival)}` : 'Avant la prochaine arrivée'], ['date', 'Date précise']], t.due.kind, 'id="t-due" data-due')}
      <input type="date" name="dueDate" aria-label="Date d’échéance" value="${esc(t.due.kind === 'date' ? t.due.date ?? '' : '')}"${t.due.kind === 'date' ? '' : ' hidden'} style="margin-top:6px"></div></div>`;
}

const photoInput = (label = 'Ajouter une photo') => `<label class="btn soft photo-l">${icon('camera', 18)}<span>${label}</span><input type="file" name="photo" accept="image/*" data-photo class="vh"></label>`;

function taskForm(t, { state, isNew }) {
  const props = activeProps(state.config);
  const attached = t.due.kind === 'arrival' && t.due.date ? { arrival: t.due.date } : nextArrival(state, t.propertyId);
  return `<form method="post" action="/tache" enctype="multipart/form-data" class="card"><input type="hidden" name="id" value="${isNew ? '' : t.id}">
    <label for="t-title">Quoi ?</label><input id="t-title" name="title" required maxlength="140" value="${esc(isNew ? '' : t.title)}" placeholder="Changer l’ampoule de la salle de bain"${isNew ? ' autofocus' : ''}>
    <div class="fields"><div><label for="t-type">Type</label>${select('type', typeOptions, t.type, 'id="t-type"')}</div>
      ${isNew ? '' : `<div><label for="t-status">Statut</label>${select('status', Object.entries(STATUSES), t.status, 'id="t-status"')}</div>`}
      ${props.length > 1 ? `<div><label for="t-prop">Logement</label>${select('propertyId', [['', 'Tous'], ...props.map((p) => [p.id, p.name || `Logement ${p.id}`])], t.propertyId, 'id="t-prop"')}</div>` : ''}</div>
    ${dueFields(t, attached)}
    <label for="t-note">Note</label><textarea id="t-note" name="note" rows="3" maxlength="2000">${esc(t.note)}</textarea>
    <div class="fields"><div><label for="t-cost">Coût (€)</label><input id="t-cost" name="cost" inputmode="decimal" value="${t.cost == null ? '' : String(t.cost).replace('.', ',')}"></div></div>
    <div class="actions">${isNew ? photoInput() : ''}<button class="primary">${isNew ? 'Créer la tâche' : 'Enregistrer'}</button></div></form>`;
}

function readTask(form, base) {
  const kind = String(form.get('dueKind') ?? 'none');
  const dueDate = String(form.get('dueDate') ?? '');
  if (kind === 'date' && !isDate(dueDate)) throw new Error('Choisis la date d’échéance');
  // Échéance « avant l'arrivée » déjà attachée à une réservation : la garder
  const due = kind === 'arrival' ? (base.due?.kind === 'arrival' && (form.get('propertyId') ?? base.propertyId) === base.propertyId ? base.due : { kind: 'arrival' }) : kind === 'date' ? { kind: 'date', date: dueDate } : { kind: 'none' };
  const cost = String(form.get('cost') ?? '').trim();
  if (cost && amount(cost) == null) throw new Error('Coût invalide');
  const title = String(form.get('title') ?? '').trim();
  if (!title) throw new Error('Donne un titre à la tâche');
  return { ...base, title, type: String(form.get('type') ?? base.type), note: String(form.get('note') ?? ''), date: String(form.get('date') ?? ''), due, cost: amount(cost), propertyId: String(form.get('propertyId') ?? base.propertyId ?? '') };
}

const siteOf = (config, propertyId) => config.properties[propertyId]?.siteId ?? (config.sites.length === 1 ? config.sites[0].id : '');
const fileOf = (form) => { const f = form.get('photo'); return f && typeof f === 'object' && f.size > 0 ? f : null; };

/** Logement concerné par défaut : le seul suivi, sinon aucun. */
const defaultProperty = (config) => { const p = activeProps(config); return p.length === 1 ? p[0].id : ''; };

async function pageNew(env, ctx) {
  let state;
  try { state = await loadState(env); } catch (err) { return failed(ctx, 'Nouvelle tâche', err); }
  const q = ctx.url.searchParams;
  const t = { type: TYPES[q.get('type')] ? q.get('type') : 'reparation', title: '', note: '', date: null, due: { kind: 'arrival' }, propertyId: defaultProperty(state.config), cost: null, photos: [] };
  return layout(ctx, 'Nouvelle tâche', `<a class="backl" href="/taches">Tâches</a><h1>Nouvelle tâche</h1>${taskForm(t, { state, isNew: true })}`);
}

async function postTask(env, ctx, form) {
  const id = String(form.get('id') ?? '');
  const base = id ? await loadTask(env, id) : null;
  if (id && !base) return redirect('/taches', 'Tâche introuvable', 'err');
  const here = base ? `/tache?id=${id}` : '/tache/nouvelle';
  try {
    const config = await loadConfig(env);
    let t = readTask(form, base ?? { propertyId: defaultProperty(config), type: 'reparation', due: { kind: 'none' } });
    t.siteId = siteOf(config, t.propertyId);
    const status = String(form.get('status') ?? '');
    if (base && STATUSES[status] && status !== base.status) { t.status = status; t.doneAt = status === 'done' ? new Date().toISOString() : null; }
    const state = await loadState(env).catch(() => null);
    if (!base) { t.createdBy = ctx.user; t.photos = []; const f = fileOf(form); if (f) t.photos = [await savePhoto(env, f)]; }
    t = await saveTask(env, t, { by: ctx.user, what: base ? (t.status !== base.status ? STATUSES[t.status] : 'Modifiée') : 'Créée' });
    if (state) { const r = refreshDue(t, state); if (r !== t) t = await saveTask(env, r); }
    return redirect(`/tache?id=${t.id}`, base ? 'Tâche enregistrée' : 'Tâche créée');
  } catch (err) {
    return redirect(here, err.message, 'err');
  }
}

async function pageTask(env, ctx) {
  const found = await loadTask(env, ctx.url.searchParams.get('id'));
  if (!found) return layout(ctx, 'Tâche', '<a class="backl" href="/taches">Tâches</a><h1>Tâche introuvable</h1>');
  let state;
  try { state = await loadState(env); } catch (err) { return failed(ctx, 'Tâche', err); }
  const { today, tz } = state;
  const t = refreshDue(found, state);
  const msg = t.messageId ? await loadMessage(env, t.messageId) : null;
  const late = isLate(t, today);
  const box = (l, v, cls = '') => `<div class="fact3 ${cls}"><span>${l}</span><b>${v}</b></div>`;
  const windows = isOpen(t) && t.type !== 'achat' && t.type !== 'administratif' ? freeWindows(state, t.propertyId) : [];
  const post = (action, fields, inner, cls) => `<form method="post" action="${action}">${Object.entries({ id: t.id, ...fields }).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('')}<button class="${cls}">${inner}</button></form>`;
  return layout(ctx, t.title, `<a class="backl" href="/taches">Tâches</a>
    <h1>${esc(t.title)}</h1><p class="sub">${esc([TYPES[t.type].label, activeProps(state.config).length > 1 ? state.config.properties[t.propertyId]?.name : ''].filter(Boolean).join(' · '))}${isOpen(t) ? '' : ` · ${esc(STATUSES[t.status].toLowerCase())}${t.doneAt ? ` le ${esc(when(t.doneAt, tz))}` : ''}`}</p>
    <div class="facts3">${box('Prévue', t.date ? (t.date === today ? 'aujourd’hui' : esc(formatDay(t.date))) : 'sans date')}${box('Échéance', t.due.date ? esc(formatDay(t.due.date)) : t.due.kind === 'arrival' ? 'prochaine arrivée' : 'aucune', late ? 'late' : '')}${box('Statut', late ? 'en retard' : esc(STATUSES[t.status].toLowerCase()), late ? 'late' : '')}</div>
    <div class="tk-acts">${isOpen(t) ? `${post('/tache/statut', { status: 'done', back: '/taches' }, `${icon('check', 18)}Terminer`, 'primary')}${t.status === 'blocked' ? post('/tache/statut', { status: 'open', back: `/tache?id=${t.id}` }, 'Débloquer', '') : post('/tache/statut', { status: 'blocked', back: `/tache?id=${t.id}` }, 'Bloquée', '')}` : post('/tache/statut', { status: 'open', back: `/tache?id=${t.id}` }, `${icon('undo', 18)}Rouvrir`, '')}</div>
    ${t.note ? `<div class="card" style="white-space:pre-wrap">${esc(t.note)}</div>` : ''}
    ${msg ? `<h2>Message d’origine</h2><div class="bubble w-${esc(msg.who)}"><b>${esc(WHO[msg.who] ?? '')}, ${esc(when(msg.at, tz))}</b><div>${esc(msg.text)}</div></div>` : ''}
    ${windows.length ? `<h2>Jours sans voyageurs</h2><div class="chipsrow">${windows.map((w) => post('/tache/date', { date: w.from }, `${esc(formatDay(w.from))}${w.days > 1 ? ` <span class="mut">(${w.days} jours)</span>` : ''}`, 'small')).join('')}</div>` : ''}
    ${await todoistBlock(env, t, state)}
    <h2>Photos</h2><div class="photos">${t.photos.map((p) => `<div><a href="/photo?n=${p}" target="_blank" rel="noopener"><img src="/photo?n=${p}" alt="Photo de la tâche" loading="lazy"></a>${post('/tache/photo/supprimer', { photo: p }, 'Supprimer', 'small ghost')}</div>`).join('')}</div>
    ${t.photos.length < 8 ? `<form method="post" action="/tache/photo" enctype="multipart/form-data" data-autosubmit><input type="hidden" name="id" value="${t.id}">${photoInput()}<noscript><button>Envoyer</button></noscript></form>` : ''}
    <details class="fold"><summary><span class="fold-t"><b>Modifier</b><span class="fold-s">titre, dates, note, coût${t.cost == null ? '' : ` (${String(t.cost).replace('.', ',')} €)`}</span></span></summary>${taskForm(t, { state, isNew: false })}</details>
    <details class="fold"><summary><span class="fold-t"><b>Historique</b><span class="fold-s">créée le ${esc(when(t.createdAt, tz))}</span></span></summary><ul>${t.events.map((e) => `<li>${esc(when(e.at, tz))} · ${esc(e.text)}${e.by ? ` · ${esc(e.by)}` : ''}</li>`).join('')}</ul></details>`);
}

async function postStatus(env, ctx, form) {
  const back = safeBack(form.get('back'));
  try {
    const t = await setStatus(env, String(form.get('id') ?? ''), String(form.get('status') ?? ''), ctx.user);
    return redirect(back, t.status === 'done' ? `Terminé : ${t.title}` : `${STATUSES[t.status]} : ${t.title}`);
  } catch (err) { return redirect(back, err.message, 'err'); }
}

async function postDate(env, ctx, form) {
  const t = await loadTask(env, String(form.get('id') ?? ''));
  const date = String(form.get('date') ?? '');
  if (!t || !isDate(date)) return redirect('/taches', 'Date ou tâche inconnue', 'err');
  await saveTask(env, { ...t, date }, { by: ctx.user, what: `Prévue le ${formatDay(date)}` });
  return redirect(`/tache?id=${t.id}`, `Prévue le ${formatDay(date)}`);
}

async function postPhoto(env, ctx, form) {
  const t = await loadTask(env, String(form.get('id') ?? ''));
  if (!t) return redirect('/taches', 'Tâche introuvable', 'err');
  try {
    const f = fileOf(form);
    if (!f) throw new Error('Aucune photo reçue');
    if (t.photos.length >= 8) throw new Error('8 photos au plus par tâche');
    await saveTask(env, { ...t, photos: [...t.photos, await savePhoto(env, f)] }, { by: ctx.user, what: 'Photo ajoutée' });
    return redirect(`/tache?id=${t.id}`, 'Photo ajoutée');
  } catch (err) { return redirect(`/tache?id=${t.id}`, err.message, 'err'); }
}

async function postPhotoDelete(env, ctx, form) {
  const t = await loadTask(env, String(form.get('id') ?? ''));
  const p = String(form.get('photo') ?? '');
  if (!t || !t.photos.includes(p)) return redirect('/taches', 'Photo introuvable', 'err');
  await saveTask(env, { ...t, photos: t.photos.filter((x) => x !== p) }, { by: ctx.user, what: 'Photo supprimée' });
  deletePhoto(env, p);
  return redirect(`/tache?id=${t.id}`, 'Photo supprimée');
}

// --- Noter un message ----------------------------------------------------------------------------

const whoPicker = (cur) => `<div class="who" role="radiogroup" aria-label="De qui ?">${Object.entries(WHO).map(([k, l]) => `<label class="w-${k}"><input type="radio" name="who" value="${k}"${k === cur ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>`;

function pageNote(ctx, { who = 'menage', text = '' } = {}) {
  return layout(ctx, 'Noter un message', `<div class="head"><h1>Noter un message</h1><a class="btn ghost" href="/">Annuler</a></div>
    <form method="post" action="/noter" class="note">${whoPicker(who)}
      <label for="n-text">Le message reçu</label><textarea id="n-text" name="text" rows="6" maxlength="3000" required autofocus placeholder="Colle le SMS, ou touche le micro du clavier pour dicter">${esc(text)}</textarea>
      <button type="button" class="soft" data-paste hidden>Coller</button>
      <button class="primary big">Trouver les actions</button></form>`, { bar: false });
}

/** Ménages des derniers jours et du jour : celui que « c'est fini » concerne. */
async function lastRotation(env, state) {
  const rots = computeRotations(state.plans, { today: addDays(state.today, -3), horizonDays: 3, cleaning: state.config.cleaning });
  const { manual } = await loadCleaningData(env, state.config);
  const done = await loadCleanDone(env);
  return rots.map((r) => ({ ...r, date: manual[r.key]?.date ?? r.date }))
    .filter((r) => r.date <= state.today && !done[r.key]).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}

/**
 * Rattache chaque passage reconnu à un objet réel (lot, ménage, article). Une proposition
 * sans cible est écartée : elle ne pourrait rien enregistrer.
 */
async function resolve(env, state, text, who) {
  const services = state.config.sites.flatMap((s) => (s.services ?? []).map((x) => ({ ...x, siteId: s.id })));
  const found = parseMessage(text, who, { items: state.config.items, services });
  const lots = state.plans.flatMap((pl) => pl.history.map((h) => ({ ...h, siteId: pl.site.id })));
  const pickups = [...state.registry.values()].filter((e) => e.date <= state.today && !e.pickedUpOn).sort((a, b) => b.date.localeCompare(a.date));
  const washes = await loadWashes(env).catch(() => ({}));
  const out = [];
  for (const p of found) {
    const day = p.when ? addDays(state.today, p.when) : state.today;
    const dayText = p.when === -1 ? 'hier' : p.when === -2 ? 'avant-hier' : 'aujourd’hui';
    if (p.kind === 'cleaned') {
      const r = await lastRotation(env, state);
      if (r) out.push({ ...p, value: r.key, title: 'Ménage terminé', sub: `${r.label}, départ du ${formatDay(r.key.slice(-10))}` });
    } else if (p.kind === 'picked') {
      const e = pickups[0];
      if (e) out.push({ ...p, value: `${e.siteId}|${e.date}|${day}`, title: 'Linge enlevé', sub: `Ramassage du ${formatDay(e.date)}, fait ${dayText}` });
    } else if (p.kind === 'returned') {
      // Le lot revenu est le plus ancien encore attendu
      const e = lots.filter((l) => l.status !== 'received' && l.date <= day).sort((a, b) => a.date.localeCompare(b.date)).find((l) => l.status !== 'auto') ?? lots.find((l) => l.status === 'auto');
      if (e) out.push({ ...p, value: `${e.siteId}|${e.date}|${day}`, title: 'Linge revenu', sub: `Lot du ${formatDay(e.date)}, reçu ${dayText}` });
    } else if (p.kind === 'washes') {
      const e = [...lots].sort((a, b) => b.date.localeCompare(a.date)).find((l) => !washes[`${l.siteId}:${l.date}`]);
      if (e) out.push({ ...p, value: `${e.siteId}|${e.date}|${p.lines.map((l) => `${l.id}*${l.qty}`).join(',')}`, title: 'Lessives du ticket', sub: `Lot du ${formatDay(e.date)} : ${p.lines.map((l) => `${l.qty} × ${services.find((s) => s.id === l.id)?.label}`).join(', ')}` });
    } else if (p.kind === 'stock') {
      const plan = state.plans[0];
      const item = state.config.items.find((i) => i.key === p.key);
      const cur = plan?.stockNow.clean[p.key];
      if (plan && item && state.plans.length === 1 && cur !== p.count) out.push({ ...p, value: `${plan.site.id}|${p.key}|${p.count}`, title: `${item.label} : ${p.count} au placard`, sub: `Le calcul en compte ${cur} ; le total sera corrigé` });
      else if (item && cur !== p.count) out.push({ ...p, kind: 'task', type: 'achat', title: `Vérifier le stock : ${item.label.toLowerCase()}`, note: `Il en resterait ${p.count}.` });
    } else out.push(p);
  }
  return out;
}

const KIND_ICON = { cleaned: 'broom', picked: 'truck', returned: 'undo', washes: 'calc', stock: 'stock' };

function highlighted(text, props) {
  let out = '';
  let at = 0;
  for (const p of [...props].sort((a, b) => a.from - b.from)) {
    if (p.from < at) continue;
    out += `${esc(text.slice(at, p.from))}<mark>${esc(text.slice(p.from, p.to))}</mark>`;
    at = p.to;
  }
  return out + esc(text.slice(at));
}

async function postNote(env, ctx, form) {
  const who = WHO[form.get('who')] ? form.get('who') : 'moi';
  const text = String(form.get('text') ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 3000);
  if (form.get('edit')) return pageNote(ctx, { who, text });
  if (!text) return redirect('/noter', 'Colle ou dicte d’abord le message', 'err');
  let state;
  try { state = await loadState(env); } catch (err) { return failed(ctx, 'Noter un message', err); }
  const props = await resolve(env, state, text, who);
  const next = nextArrival(state);
  const dues = [['arrival', next ? `avant le ${dm(next.arrival)}` : 'avant l’arrivée'], ['none', 'sans échéance']];
  const row = (p, i, on = true) => (p.kind === 'task'
    ? `<div class="act"><input type="checkbox" name="on" value="${i}" id="a${i}" aria-label="Garder cette action"${on ? ' checked' : ''}><div class="grow"><input type="hidden" name="kind_${i}" value="task">
        <input name="title_${i}" value="${esc(p.title)}" maxlength="140" aria-label="Titre de la tâche"${p.title ? '' : ' placeholder="Autre tâche"'}><input type="hidden" name="note_${i}" value="${esc(p.note ?? '')}">
        <div class="act-s">${select(`type_${i}`, typeOptions, p.type, 'aria-label="Type"')}${select(`due_${i}`, dues, p.type === 'amelioration' ? 'none' : 'arrival', 'aria-label="Échéance"')}</div></div></div>`
    : `<label class="act"><input type="checkbox" name="on" value="${i}"${on ? ' checked' : ''}><span class="grow"><input type="hidden" name="kind_${i}" value="${p.kind}"><input type="hidden" name="value_${i}" value="${esc(p.value)}"><b>${icon(KIND_ICON[p.kind], 16)} ${esc(p.title)}</b><small>${esc(p.sub)}</small></span></label>`);
  const blank = { kind: 'task', type: 'reparation', title: '', note: '' };
  return layout(ctx, 'Noter un message', `<div class="head"><h1>Noter un message</h1><a class="btn ghost" href="/">Annuler</a></div>
    <div class="bubble w-${who}"><b>${WHO[who]}</b><div>${highlighted(text, props)}</div>
      <form method="post" action="/noter"><input type="hidden" name="who" value="${who}"><input type="hidden" name="text" value="${esc(text)}"><input type="hidden" name="edit" value="1"><button class="link">Modifier le texte</button></form></div>
    <form method="post" action="/noter/enregistrer" enctype="multipart/form-data" class="note" data-once><input type="hidden" name="mid" value="${newId()}"><input type="hidden" name="who" value="${who}"><input type="hidden" name="text" value="${esc(text)}">
      <h2>${props.length ? `${plural(props.length, 'action')} trouvée${props.length > 1 ? 's' : ''}` : 'Aucune action reconnue'}</h2>
      ${props.length ? '<p class="mut small" style="margin:0">Décoche ce que tu ne veux pas garder.</p>' : '<p class="mut small" style="margin:0">Le message peut être gardé seul, ou devenir une tâche.</p>'}
      ${props.map((p, i) => row(p, i)).join('')}
      <details class="more-act"><summary>Ajouter une autre tâche</summary>${row(blank, props.length, true)}</details>
      ${photoInput('Joindre une photo')}
      <button class="primary big">Enregistrer</button></form>`, { bar: false });
}

/** Applique une action validée. Les valeurs reçues sont revérifiées contre l'état réel. */
async function apply(env, state, kind, value, { by, messageId, at }) {
  if (kind === 'cleaned') {
    const rots = computeRotations(state.plans, { today: addDays(state.today, -5), horizonDays: 5, cleaning: state.config.cleaning });
    if (!rots.some((r) => r.key === value)) throw new Error('ménage introuvable');
    await setCleanDone(env, value, { at, by, messageId });
    return 'Ménage terminé';
  }
  const [siteId, a, b] = String(value).split('|');
  const plan = state.plans.find((pl) => pl.site.id === siteId);
  if (!plan) throw new Error('lieu inconnu');
  if (kind === 'stock') {
    if (!state.config.items.some((i) => i.key === a) || !/^\d{1,4}$/.test(b)) throw new Error('article inconnu');
    return (await correctStock(env, { siteId, key: a, field: 'propre', value: b, reason: 'Message noté', by })).message;
  }
  if (!isDate(a)) throw new Error('lot inconnu');
  if (kind === 'picked' || kind === 'returned') {
    if (!isDate(b) || b > state.today || b < addDays(state.today, -7)) throw new Error('date invalide');
    if (kind === 'picked') { await setPickupDone(env, siteId, a, { pickedUpOn: b }, by); return `Linge enlevé (ramassage du ${formatDay(a)})`; }
    await setReturnStatus(env, siteId, a, { returnedAt: b }, by);
    return `Linge revenu (lot du ${formatDay(a)})`;
  }
  if (kind === 'washes') {
    if (!plan.history.some((h) => h.date === a)) throw new Error('lot inconnu');
    const lines = b.split(',').map((x) => { const [id, qty] = x.split('*'); const s = (plan.site.services ?? []).find((y) => y.id === id); return s ? { ...s, qty: Number(qty) } : null; }).filter(Boolean);
    if (!lines.length) throw new Error('prestation inconnue');
    await archiveLots(env, state).catch(() => {});
    await saveWashes(env, siteId, a, { lines, on: state.today, by });
    return `Lessives saisies (lot du ${formatDay(a)})`;
  }
  throw new Error('action inconnue');
}

async function postNoteSave(env, ctx, form) {
  const mid = String(form.get('mid') ?? '');
  if (!isId(mid)) return redirect('/noter', 'Formulaire expiré', 'err');
  // Double appui sur « Enregistrer » : ne rien faire deux fois
  if (await loadMessage(env, mid)) return redirect('/', 'Message déjà enregistré');
  const who = WHO[form.get('who')] ? form.get('who') : 'moi';
  const at = new Date().toISOString();
  const msg = { id: mid, who, text: String(form.get('text') ?? '').slice(0, 3000), at, by: ctx.user, actions: [], tasks: [] };
  await saveMessage(env, msg);
  const errors = [];
  let state = await loadState(env).catch(() => null);
  if (!state) errors.push('Lodgify ne répond pas : seules les tâches sont enregistrées');
  const config = state?.config ?? await loadConfig(env);
  const propertyId = defaultProperty(config);
  let photo = null;
  try { const f = fileOf(form); if (f) photo = await savePhoto(env, f); } catch (err) { errors.push(err.message); }
  const chosen = [...new Set(form.getAll('on').map(String))].filter((i) => /^\d{1,2}$/.test(i)).slice(0, 20);
  const created = [];
  for (const i of chosen) {
    const kind = String(form.get(`kind_${i}`) ?? '');
    if (kind === 'task') {
      const title = String(form.get(`title_${i}`) ?? '').trim();
      if (!title) continue;
      let t = { title, type: String(form.get(`type_${i}`)), note: String(form.get(`note_${i}`) ?? ''), due: { kind: form.get(`due_${i}`) === 'arrival' ? 'arrival' : 'none' }, propertyId, siteId: siteOf(config, propertyId), messageId: mid, createdBy: ctx.user, createdAt: at };
      t = await saveTask(env, t, { by: ctx.user, what: 'Créée depuis un message' });
      if (state) { const r = refreshDue(t, state); if (r !== t) t = await saveTask(env, r); }
      created.push(t);
      msg.tasks.push(t.id);
      msg.actions.push(`Tâche : ${t.title}`);
    } else if (state) {
      try {
        msg.actions.push(await apply(env, state, kind, String(form.get(`value_${i}`) ?? ''), { by: ctx.user, messageId: mid, at }));
        state = await loadState(env); // les actions suivantes partent de l'état à jour
      } catch (err) { errors.push(err.message); }
    }
  }
  if (photo) {
    let target = created.find((t) => t.type === 'reparation') ?? created[0];
    if (!target) {
      target = await saveTask(env, { title: 'Photo reçue', note: msg.text, type: 'reparation', due: { kind: 'none' }, propertyId, siteId: siteOf(config, propertyId), messageId: mid, createdBy: ctx.user }, { by: ctx.user, what: 'Créée depuis un message' });
      msg.tasks.push(target.id);
      msg.actions.push(`Tâche : ${target.title}`);
    }
    await saveTask(env, { ...target, photos: [...target.photos, photo] });
  }
  await saveMessage(env, msg);
  if (errors.length) return redirect('/', `Message noté, mais : ${errors.join(' ; ')}`, 'err');
  return redirect('/', msg.actions.length ? `Message noté : ${plural(msg.actions.length, 'action enregistrée', 'actions enregistrées')}` : 'Message gardé');
}

async function pageMessages(env, ctx) {
  const tz = env.TZ || 'Europe/Paris';
  const list = await loadMessages(env);
  return layout(ctx, 'Messages notés', `<a class="backl" href="/logement">Logement</a><h1>Messages notés</h1>
    ${list.length ? list.map((m) => `<div class="bubble w-${esc(m.who)}"><b>${esc(WHO[m.who] ?? '')}, ${esc(when(m.at, tz))}</b><div style="white-space:pre-wrap">${esc(m.text)}</div>${m.actions.length ? `<ul>${m.actions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '<span class="mut small">Gardé sans action</span>'}</div>`).join('') : '<div class="card mut">Aucun message noté pour l’instant.</div>'}`);
}

/** « Ménage terminé » depuis le fil, ou son annulation. */
async function postCleaned(env, ctx, form) {
  const back = safeBack(form.get('back'), '/');
  try {
    const key = String(form.get('key') ?? '');
    const undo = form.get('undo') === '1';
    await setCleanDone(env, key, undo ? null : { at: new Date().toISOString(), by: ctx.user, messageId: null });
    return redirect(back, undo ? 'Ménage à faire' : 'Ménage terminé');
  } catch (err) { return redirect(back, err.message, 'err'); }
}

// --- Rupture de stock ------------------------------------------------------------------------------

/** Premier manque d'un article sur 60 jours, avec les solutions d'achat. */
export function shortageOf(plan, item, today) {
  const days = dailyProjection(plan, today, 60);
  const v = days.map((d) => ({ date: d.date, n: d.clean[item.key] ?? 0 }));
  const first = v.findIndex((x) => x.n < 0);
  if (first < 0) return null;
  const min = Math.min(...v.map((x) => x.n));
  const reserve = plan.stockNow.reserve[item.key] ?? 0;
  // Paliers : le jour même, puis chaque changement, autour de la rupture
  const steps = v.filter((x, i) => i === 0 || x.n !== v[i - 1].n);
  const at = steps.findIndex((x) => x.date === v[first].date);
  return { date: v[first].date, count: -v[first].n, min, reserve, need: -min, needReserve: reserve - min, steps: steps.slice(Math.max(0, at - 3), at + 2), before: v[Math.max(0, first - 1)].date };
}

async function pageShortage(env, ctx) {
  const q = ctx.url.searchParams;
  let state;
  try { state = await loadState(env); } catch (err) { return failed(ctx, 'Rupture', err); }
  const plan = state.plans.find((p) => p.site.id === q.get('site')) ?? state.plans[0];
  const item = state.config.items.find((i) => i.key === q.get('article'));
  const s = plan && item ? shortageOf(plan, item, state.today) : null;
  if (!s) return layout(ctx, 'Rupture', '<a class="backl" href="/stock">Stock</a><h1>Pas de rupture prévue</h1><p class="mut">Cet article ne manque pas dans les 60 prochains jours.</p>');
  const lab = (n) => pluralLabel(item.label, n).toLowerCase();
  const closure = (plan.rules.closures ?? []).find((c) => c.from <= s.date && c.to >= addDays(s.date, -21));
  const buy = (n, effect, on) => `<label class="act"><input type="radio" name="qty" value="${n}"${on ? ' checked' : ''}><span class="grow"><b>Acheter ${n} ${esc(lab(n))}</b><small>${effect}</small></span></label>`;
  return layout(ctx, 'Rupture', `<a class="backl" href="/stock">Stock</a>
    <div class="alertbox"><h1>Il manquera ${s.count} ${esc(lab(s.count))} le ${esc(formatDay(s.date))}</h1><p>${closure ? `La blanchisserie est fermée du ${esc(formatDay(closure.from))} au ${esc(formatDay(closure.to))}.` : 'Les séjours s’enchaînent plus vite que les retours de linge.'}${s.need > s.count ? ` Le manque monte à ${s.need} dans les 60 jours.` : ''}</p></div>
    <h2>${esc(item.label)} : propre au placard</h2><div class="steps5">${s.steps.map((x) => `<div class="${x.n < 0 ? 'bad' : x.n < s.reserve ? 'low' : ''}"><b>${x.n < 0 ? `−${-x.n}` : x.n}</b><span>${esc(formatDay(x.date).replace(/^\S+ /, ''))}</span></div>`).join('')}</div>
    <p class="mut">Réserve à garder : ${s.reserve}. <a href="/stock?jour=${s.date}">Voir dans le temps</a></p>
    <form method="post" action="/stock/rupture" class="note"><input type="hidden" name="site" value="${esc(plan.site.id)}"><input type="hidden" name="article" value="${esc(item.key)}"><h2>Que faire ?</h2>
      ${s.needReserve > s.need ? buy(s.needReserve, 'Plus de rupture, réserve gardée', true) : ''}${buy(s.need, s.reserve ? 'Plus de rupture, mais réserve vidée' : 'Plus de rupture', s.needReserve <= s.need)}
      <button class="primary big">Créer l’achat pour le ${esc(formatDay(s.before))}</button></form>
    <p><a href="/stock/inventaire?site=${enc(plan.site.id)}">Le compte au placard est faux ? Faire l’inventaire</a></p>`);
}

async function postShortage(env, ctx, form) {
  try {
    const state = await loadState(env);
    const plan = state.plans.find((p) => p.site.id === form.get('site'));
    const item = state.config.items.find((i) => i.key === form.get('article'));
    const s = plan && item ? shortageOf(plan, item, state.today) : null;
    const qty = Number(form.get('qty'));
    if (!s || !Number.isInteger(qty) || qty < 1 || qty > 999) throw new Error('Rupture introuvable : le stock a peut-être changé');
    const t = await saveTask(env, { type: 'achat', title: `Acheter ${qty} ${pluralLabel(item.label, qty).toLowerCase()}`, note: `Sans achat, il en manquera ${s.count} le ${formatDay(s.date)}. Une fois acheté, mets à jour le total dans Stock.`, date: null, due: { kind: 'date', date: s.before }, siteId: plan.site.id, propertyId: '', createdBy: ctx.user }, { by: ctx.user, what: 'Créée depuis une rupture prévue' });
    return redirect(`/tache?id=${t.id}`, 'Achat ajouté aux tâches');
  } catch (err) { return redirect('/stock', err.message, 'err'); }
}

// --- Logement ----------------------------------------------------------------------------------------

async function pageHome(env, ctx) {
  const config = await loadConfig(env);
  const [data, tasks, messages, settings, lodgify] = await Promise.all([loadCleaningData(env, config), loadState(env).then((s) => tasksFor(env, s)).catch(() => []), loadMessages(env, 200), loadSettings(env), cachedProperties(env).catch(() => [])]);
  const props = activeProps(config);
  const title = props.length === 1 ? (props[0].name || lodgify.find((p) => p.id === props[0].id)?.name || 'Logement') : 'Logements';
  const month = todayIn(env.TZ || 'Europe/Paris').slice(0, 7);
  const cost = tasks.filter((t) => t.status === 'done' && t.cost && String(t.doneAt).startsWith(month)).reduce((n, t) => n + t.cost, 0);
  const row = (href, label, sub = '', ic = '') => `<a class="lk" href="${href}">${ic ? icon(ic, 18) : ''}<b>${esc(label)}</b><span>${esc(sub)}</span></a>`;
  const crew = data.staff.filter((s) => s.active);
  const today = todayIn(env.TZ || 'Europe/Paris');
  const away = data.unavail.filter((u) => u.to >= today).length;
  return layout(ctx, 'Logement', `<h1>${esc(title)}</h1>
    <h2>Ménage</h2><div class="links">${row('/menage', 'Rotations', 'qui, quand, SMS', 'broom')}${row('/menage/intervenants', 'Intervenants', crew.map((s) => s.name.split(' ')[0]).join(', ') || 'aucun')}${row('/menage/absences', 'Indisponibilités', away ? `${away} à venir` : 'aucune')}</div>
    <h2>Suivi</h2><div class="links">${row('/stock?vue=stats', 'Coûts et facture de la blanchisserie', '', 'calc')}${row('/taches', 'Coûts des tâches ce mois-ci', `${String(Math.round(cost * 100) / 100).replace('.', ',')} €`)}${row('/messages', 'Messages notés', messages.length ? String(messages.length) : 'aucun', 'list')}${row('/sms?retour=%2F', 'Envoyer un SMS', '', 'send')}${row('/journal', 'Journal', 'envois et modifications')}</div>
    <h2>Réglages</h2><div class="links">${row('/taches/reglages', 'Rappels des tâches', settings.remind ? `à ${settings.remindHour} h` : 'désactivés', 'clock')}${row('/todoist', 'Todoist', await todoistRow(env), 'check')}${CONFIG_NAV.filter((c) => c.href !== '/journal').map((c) => row(c.href, c.label, '', c.icon)).join('')}</div>`);
}

async function pageSettings(env, ctx) {
  const s = await loadSettings(env);
  return layout(ctx, 'Rappels des tâches', `<a class="backl" href="/logement">Logement</a><h1>Rappels des tâches</h1>
    <form method="post" action="/taches/reglages" class="card"><label class="inline"><input type="checkbox" name="remind" value="1"${s.remind ? ' checked' : ''}>Me prévenir par notification Home Assistant</label>
      <label for="s-h">À partir de</label>${select('remindHour', Array.from({ length: 16 }, (_, i) => [i + 6, `${i + 6} h`]), s.remindHour, 'id="s-h"')}
      <p class="mut small">Une notification par jour au plus, pour les tâches prévues le jour même ou dont l’échéance tombe le jour même ou le lendemain. Elle utilise le service de notification choisi dans Réglages.</p><div class="actions"><button class="primary">Enregistrer</button></div></form>`);
}

async function postSettings(env, ctx, form) {
  await saveSettings(env, { remind: form.get('remind') === '1', remindHour: form.get('remindHour') });
  return redirect('/taches/reglages', 'Réglages enregistrés');
}

function pageLook(ctx) {
  const custom = !ACCENTS[ctx.accent];
  const sw = (v, label, on, color) => `<label><input type="radio" name="accent" value="${v}"${on ? ' checked' : ''}><span><i style="background:${color}"></i>${label}</span></label>`;
  return layout(ctx, 'Apparence', `<a class="backl" href="/logement">Logement</a><h1 style="margin-bottom:14px">Apparence</h1>
    <form method="post" action="/apparence" class="card"><h2 style="margin-top:0">Couleur dominante</h2>
      <div class="sw" role="radiogroup" aria-label="Couleur dominante">${Object.entries(ACCENTS).map(([v, l]) => sw(v, l, v === ctx.accent, v)).join('')}${sw('autre', 'Autre', custom, custom ? ctx.accent : 'conic-gradient(red,#fc0,#0a0,#08f,#90f,red)')}</div>
      <label for="a-c">Autre couleur</label><input id="a-c" type="color" name="custom" value="${ctx.accent}" oninput="this.form.querySelector('[value=autre]').checked=true">
      <p class="mut small">La nuance est ajustée pour rester lisible en clair et en sombre. Les couleurs des alertes, du ménage et de la laverie ne changent pas.</p>
      <div class="actions"><button class="primary">Appliquer</button></div></form>`);
}
async function postLook(env, form) {
  const v = String(form.get('accent') ?? '');
  try { await saveAccent(env, v === 'autre' ? form.get('custom') : v); return redirect('/apparence', 'Couleur appliquée'); } catch (err) { return redirect('/apparence', err.message, 'err'); }
}

function photo(env, ctx) {
  const data = readPhoto(env, ctx.url.searchParams.get('n'));
  if (!data) return new Response('Photo introuvable', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return new Response(data, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } });
}

/** Routes des tâches ; null si l'adresse n'est pas de ce module. */
export async function tasksRoute(env, ctx, route, form) {
  const res = await todoistRoute(env, ctx, route, form) ?? await ownRoute(env, ctx, route, form);
  // Tâche créée, modifiée ou terminée : Todoist suit, sans faire attendre la page
  if (res && route.startsWith('POST ') && res.status === 303) kick(env);
  return res;
}

async function ownRoute(env, ctx, route, form) {
  switch (route) {
    case 'GET /taches': return pageTasks(env, ctx);
    case 'GET /taches/reglages': return pageSettings(env, ctx);
    case 'POST /taches/reglages': return postSettings(env, ctx, form);
    case 'GET /apparence': return pageLook(ctx);
    case 'POST /apparence': return postLook(env, form);
    case 'GET /tache/nouvelle': return pageNew(env, ctx);
    case 'GET /tache': return pageTask(env, ctx);
    case 'POST /tache': return postTask(env, ctx, form);
    case 'POST /tache/statut': return postStatus(env, ctx, form);
    case 'POST /tache/date': return postDate(env, ctx, form);
    case 'POST /tache/photo': return postPhoto(env, ctx, form);
    case 'POST /tache/photo/supprimer': return postPhotoDelete(env, ctx, form);
    case 'GET /photo': return photo(env, ctx);
    case 'GET /noter': return pageNote(ctx, { who: WHO[ctx.url.searchParams.get('de')] ? ctx.url.searchParams.get('de') : 'menage' });
    case 'POST /noter': return postNote(env, ctx, form);
    case 'POST /noter/enregistrer': return postNoteSave(env, ctx, form);
    case 'POST /noter/menage': return postCleaned(env, ctx, form);
    case 'GET /messages': return pageMessages(env, ctx);
    case 'GET /stock/rupture': return pageShortage(env, ctx);
    case 'POST /stock/rupture': return postShortage(env, ctx, form);
    case 'GET /logement': return pageHome(env, ctx);
    default: return null;
  }
}
