// Interface Todoist : connexion, découverte des projets, choix de la destination, valeurs par
// défaut selon le type de tâche, et état sur la page d'une tâche.

import { loadState } from './app.js';
import { esc, formatDay } from './linen.js';
import { TYPES, isOpen, loadTask, tasksFor } from './tasks.js';
import {
  DATE_RULES, MODES, closeOther, freshen, loadOthers, PRIORITIES, SENDS, destOf, discover, loadCatalog, loadLink, loadSettings, loadStatus, needsAttention, payloadFor, queueTask, resolveDest,
  saveSettings, skipTask, syncTodoist, taskUrl, unsent,
} from './todoist.js';
import { icon, layout } from './uikit.js';

const enc = encodeURIComponent;
const redirect = (path, msg, kind = 'ok') => new Response(null, { status: 303, headers: { location: `${path}${msg ? `${path.includes('?') ? '&' : '?'}${kind}=${enc(msg)}` : ''}` } });
const opts = (list, value) => list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(value) ? ' selected' : ''}>${esc(l)}</option>`).join('');
const select = (name, list, value, label) => `<div><label for="${name}">${label}</label><select id="${name}" name="${name}">${opts(list, value)}</select></div>`;
const when = (iso, tz) => new Intl.DateTimeFormat('fr-FR', { timeZone: tz || 'Europe/Paris', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

/** Liste des destinations : chaque projet découvert, puis ses sections. */
function destSelect(name, catalog, value, empty, label) {
  const known = !value || resolveDest(value, catalog);
  const groups = catalog.projects.map((p) => {
    const sections = catalog.sections.filter((s) => s.projectId === p.id);
    return `<optgroup label="${esc(p.name)}">${opts([[`p:${p.id}`, sections.length ? `${p.name} (sans section)` : p.name], ...sections.map((s) => [`s:${s.id}`, `${p.name} › ${s.name}`])], value)}</optgroup>`;
  }).join('');
  return `<div><label for="${name}">${label}</label><select id="${name}" name="${name}"><option value="">${esc(empty)}</option>${known ? '' : `<option value="${esc(value)}" selected>Destination disparue de Todoist</option>`}${groups}</select></div>`;
}

/** Tâches déjà planifiées dans Todoist, pour l'onglet Tâches. */
export async function othersSection(env, today) {
  const list = await loadOthers(env);
  if (!list.length) return '';
  const row = (t) => {
    const late = t.day < today;
    const sub = [late ? `En retard · ${formatDay(t.day)}` : t.day === today ? 'Aujourd’hui' : formatDay(t.day), t.time, !t.date ? 'échéance' : t.deadline && t.deadline !== t.date ? `échéance ${formatDay(t.deadline)}` : '', t.where, t.recurring ? 'récurrente' : ''].filter(Boolean).join(' · ');
    return `<div class="tk"><form method="post" action="/todoist/terminer"><input type="hidden" name="id" value="${esc(t.id)}"><input type="hidden" name="back" value="/taches"><button class="tk-c" aria-label="Terminer dans Todoist : ${esc(t.title)}">${icon('check', 18)}</button></form><a class="tk-m" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(t.title)}</b><small${late ? ' class="late"' : ''}>${esc(sub)}</small></a></div>`;
  };
  const more = list.slice(15);
  return `<section class="tk-g"><h2>Planifiées dans Todoist</h2>${list.slice(0, 15).map(row).join('')}${more.length ? `<details class="ag-quiet"><summary>${icon('arrow', 14)} ${plural(more.length, 'autre')}</summary>${more.slice(0, 200).map(row).join('')}</details>` : ''}</section>`;
}

export async function todoistRow(env) {
  if (!env.TODOIST_API_TOKEN) return 'non connecté';
  const [s, catalog, status] = [await loadSettings(env), await loadCatalog(env), await loadStatus(env)];
  if (needsAttention(status)) return 'à vérifier';
  if (!catalog || !s.dest) return 'projet à choisir';
  return s.mode === 'live' ? resolveDest(s.dest, catalog)?.label ?? 'projet à choisir' : MODES[s.mode].toLowerCase();
}

export async function todoistWarning(env) {
  if (!env.TODOIST_API_TOKEN || (await loadSettings(env)).mode !== 'live') return '';
  const st = await loadStatus(env);
  return needsAttention(st) ? `<a class="card t-bad" style="display:block" href="/todoist">Todoist : ${esc(st.error)}</a>` : '';
}

/** Encart de la page d'une tâche. */
export async function todoistBlock(env, t, state) {
  if (!env.TODOIST_API_TOKEN) return '';
  const [settings, catalog, link] = [await loadSettings(env), await loadCatalog(env), await loadLink(env, t.id)];
  const form = (action, label, cls = 'small', inner = '') => `<form method="post" action="/todoist/${action}" style="margin-top:10px"><input type="hidden" name="id" value="${t.id}">${inner}<button class="${cls}"${inner ? ' style="margin-top:12px"' : ''}>${label}</button></form>`;
  const box = (body) => `<h2>Todoist</h2><div class="card">${body}</div>`;
  if (link?.state === 'sent') return box(`<p>${link.closed ? 'Terminée dans Todoist' : `Dans ${esc(link.label ?? 'Todoist')}`}</p><a class="btn small" href="${taskUrl(link)}" target="_blank" rel="noopener noreferrer">Ouvrir dans Todoist</a>`);
  if (!isOpen(t)) return '';
  if (settings.mode === 'off' || !catalog || !settings.dest) return box(`<p class="mut">Rien ne part : ${settings.dest ? 'l’envoi est désactivé' : 'aucun projet n’est choisi'}.</p><a class="btn small" href="/todoist">Régler l’envoi</a>`);
  if (link?.pending || link?.state === 'queued') return box('<p class="mut">Envoi en cours : il est retenté toutes les 10 minutes si Todoist ne répond pas.</p>');
  const head = link?.state === 'error' ? `<p class="t-bad">Todoist a refusé : ${esc(link.error)}</p>` : link?.state === 'gone' ? '<p>Supprimée de Todoist. Elle reste à faire ici.</p>' : link?.state === 'skip' ? '<p class="mut">Gardée ici seulement.</p>' : '<p class="mut">Pas encore dans Todoist.</p>';
  if (settings.mode === 'test') {
    const p = await payloadFor(env, t, { settings, catalog, state });
    return box(`<p class="mut">Rodage : rien n’est envoyé.</p>${preview(p, destOf(settings, t.type, catalog))}`);
  }
  const auto = destOf(settings, t.type, catalog)?.label ?? 'réglage par défaut';
  const pick = link?.state === 'error' && link.todoistId ? '' : destSelect('dest', catalog, '', `Par défaut : ${auto}`, 'Projet ou section');
  return box(`${head}${form('envoyer', link?.state === 'error' ? 'Réessayer' : 'Envoyer dans Todoist', 'primary', pick)}${link ? '' : form('garder', 'Garder ici seulement', 'small ghost')}`);
}

function preview(p, dest) {
  const line = [dest?.label ?? 'destination à choisir', p.date ? `prévue le ${formatDay(p.date)}${p.time ? ` à ${p.time}` : ''}` : 'sans date', p.shownDeadline ? `échéance le ${formatDay(p.shownDeadline)}` : '', `P${p.priority}`].filter(Boolean).join(' · ');
  return `<div class="act"><span class="grow"><b>${esc(p.content)}</b><small>${esc(line)}</small></span></div>`;
}

function typeFields(k, t, catalog) {
  const n = (f) => `${k}_${f}`;
  const num = (f, v, max, label) => `<div><label for="${n(f)}">${label}</label><input id="${n(f)}" name="${n(f)}" type="number" inputmode="numeric" min="0" max="${max}" value="${v}"></div>`;
  const box = (f, on, label) => `<label class="inline"><input type="checkbox" name="${n(f)}" value="1"${on ? ' checked' : ''}>${label}</label>`;
  return `<details class="fold"><summary><span class="fold-t"><b>${TYPES[k].label}</b><span class="fold-s">${esc([SENDS[t.send].toLowerCase(), t.dest ? resolveDest(t.dest, catalog)?.label ?? 'destination disparue' : '', `date : ${DATE_RULES[t.date].toLowerCase()}`].filter(Boolean).join(' · '))}</span></span></summary><div style="padding:0 14px 14px">
    <div class="fields">${select(n('send'), Object.entries(SENDS), t.send, 'Envoi')}${destSelect(n('dest'), catalog, t.dest, 'Comme le réglage général', 'Projet ou section')}</div>
    <div class="fields">${select(n('date'), Object.entries(DATE_RULES), t.date, 'Date prévue, si la tâche n’en a pas')}${num('before', t.before, 60, 'Jours avant l’échéance')}<div><label for="${n('time')}">Heure (facultatif)</label><input id="${n('time')}" type="time" name="${n('time')}" value="${esc(t.time)}"></div></div>
    <div class="fields">${select(n('priority'), Object.entries(PRIORITIES), t.priority, 'Priorité')}${num('eve', t.eve, 14, 'Finir combien de jours avant l’arrivée')}${catalog.premium ? num('duration', t.duration, 1440, 'Durée en minutes (avec une heure)') : `<input type="hidden" name="${n('duration')}" value="${t.duration}">`}</div>
    ${box('deadline', t.deadline, 'Indiquer l’échéance')}${box('reminder', t.reminder, 'Rappel Todoist (si une heure est indiquée)')}</div></details>`;
}

async function page(env, ctx) {
  const head = '<h1 style="margin-bottom:14px">Todoist</h1>';
  if (!env.TODOIST_API_TOKEN) {
    return layout(ctx, 'Todoist', `${head}<div class="card"><p>Les tâches du logement peuvent partir dans le projet Todoist de ton choix.</p><ol><li>Dans Todoist : Paramètres → Intégrations → Développeur, copie le <b>jeton API</b>.</li><li>Dans Home Assistant : Paramètres → Modules → Intendance → Configuration, colle-le dans <b>Jeton API Todoist</b> et enregistre.</li><li>Redémarre le module, puis reviens ici pour découvrir tes projets.</li></ol><p class="mut small">Ce jeton donne accès à tout ton compte Todoist. Il reste dans la configuration du module.</p></div>`);
  }
  const [s, catalog, status] = [await loadSettings(env), await loadCatalog(env), await loadStatus(env)];
  const problem = status.error ? `<div class="card ${needsAttention(status) ? 't-bad' : 'mut'}">${esc(status.error)}</div>` : '';
  if (!catalog) return layout(ctx, 'Todoist', `${head}${problem}<div class="card"><p>Le jeton est renseigné. Lance la découverte : tu choisiras ensuite le projet et la section.</p><form method="post" action="/todoist/decouvrir"><button class="primary big">Découvrir mes projets</button></form><p class="mut small">Rien n’est écrit dans Todoist à cette étape.</p></div>`);
  const others = await loadOthers(env);
  const banner = !s.dest ? '' : s.mode === 'live'
    ? `<div class="card t-ok"><b>En service</b> · ${esc(resolveDest(s.dest, catalog)?.label ?? 'destination disparue')}${status.at ? `<br><span class="small">Dernier échange le ${esc(when(status.at, env.TZ))}</span>` : ''}</div>`
    : `<div class="card t-warn"><b>${s.mode === 'test' ? 'Rodage : rien n’est envoyé' : 'Envoi désactivé : rien ne part dans Todoist'}</b><form method="post" action="/todoist/activer" style="margin-top:10px"><button class="primary">Mettre en service</button></form></div>`;
  let extra = '';
  if (s.dest) {
    const state = await loadState(env).catch(() => null);
    const list = state ? await unsent(env, await tasksFor(env, state), s) : [];
    if (list.length) {
      const rows = [];
      for (const t of list.slice(0, 10)) rows.push(preview(await payloadFor(env, t, { settings: s, catalog, state }), destOf(s, t.type, catalog)));
      extra = `<h2>${s.mode === 'live' ? 'Tâches pas encore envoyées' : 'Ce qui serait envoyé'}</h2><div class="card">${rows.join('')}${list.length > 10 ? `<p class="mut">et ${list.length - 10} de plus</p>` : ''}${s.mode === 'live' ? `<form method="post" action="/todoist/tout" style="margin-top:12px"><button>Envoyer ${list.length > 1 ? `les ${list.length} tâches` : 'cette tâche'}</button></form>` : ''}</div>`;
    }
  }
  return layout(ctx, 'Todoist', `${head}${problem}${banner}${s.mode === 'live' ? extra : ''}
    <form method="post" action="/todoist" class="card"><h2 style="margin-top:0">Où envoyer les tâches ?</h2>
      ${destSelect('dest', catalog, s.dest, 'Choisir un projet ou une section', 'Projet ou section')}
      ${select('mode', [['live', 'En service'], ['test', 'Rodage : montrer sans envoyer'], ['off', 'Désactivé']], s.dest ? s.mode : 'live', 'Envoi')}
      <label class="inline"><input type="checkbox" name="show" value="1"${s.show ? ' checked' : ''}>Afficher aussi les tâches planifiées déjà présentes dans ces projets ou sections</label>
      <label for="labels">Étiquettes, séparées par des virgules</label><input id="labels" name="labels" list="t-labels" value="${esc(s.labels.join(', '))}"><datalist id="t-labels">${catalog.labels.map((l) => `<option value="${esc(l)}">`).join('')}</datalist>
      <h2>Valeurs par défaut selon le type</h2>${Object.entries(s.types).map(([k, t]) => typeFields(k, t, catalog)).join('')}
      ${catalog.premium ? '' : '<p class="mut small">Avec la formule gratuite de Todoist, l’échéance est écrite dans la description.</p>'}
      <div class="actions"><button class="primary">Enregistrer</button></div></form>
    ${s.mode === 'live' ? '' : extra}
    <h2>Projets découverts</h2><div class="card"><p>${plural(catalog.projects.length, 'projet')}, ${plural(catalog.sections.length, 'section')} · lus le ${esc(when(catalog.at, env.TZ))}${others.length ? `<br>${plural(others.length, 'tâche planifiée affichée', 'tâches planifiées affichées')} dans l’onglet Tâches` : ''}</p>
      <div class="chipsrow"><form method="post" action="/todoist/decouvrir"><button>${icon('refresh', 16)}Redécouvrir</button></form>${s.dest ? `<form method="post" action="/todoist/maintenant"><button>Synchroniser maintenant</button></form>` : ''}</div>
      <p class="mut small">Un projet créé dans Todoist apparaît ici après une nouvelle découverte, faite aussi une fois par jour quand l’envoi est en service.</p></div>
    <details class="fold"><summary><span class="fold-t"><b>Ce qui est synchronisé</b></span></summary><ul><li>Ce que tu fais ici part aussitôt. Todoist est relu quand tu ouvres Aujourd’hui, Planning ou Tâches, et toutes les 10 minutes.</li><li>Terminer une tâche d’un côté la termine de l’autre.</li><li>Une date changée dans Todoist est reprise ici, et l’inverse.</li><li>Le titre, la note et l’échéance suivent ce qui est écrit ici.</li><li>Une tâche supprimée dans Todoist reste à faire ici.</li><li>Les autres tâches planifiées des projets ou sections choisis sont affichées ici ; tu peux les terminer, le reste se modifie dans Todoist.</li><li>Les photos ne partent pas.</li></ul></details>`);
}

async function post(env, form) {
  const str = (k) => String(form.get(k) ?? '');
  const types = {};
  for (const k of Object.keys(TYPES)) {
    types[k] = Object.fromEntries(['send', 'dest', 'date', 'before', 'time', 'eve', 'priority', 'duration'].map((f) => [f, str(`${k}_${f}`)]));
    for (const f of ['deadline', 'reminder']) types[k][f] = str(`${k}_${f}`) === '1';
  }
  const next = { mode: str('mode'), dest: str('dest'), labels: str('labels').split(','), types, show: str('show') === '1' };
  const live = next.mode === 'live' || next.mode === 'test';
  if (live && !resolveDest(next.dest, await loadCatalog(env))) {
    await saveSettings(env, { ...next, mode: 'off' });
    return redirect('/todoist', 'Choisis d’abord un projet ou une section', 'err');
  }
  const s = await saveSettings(env, next);
  return redirect('/todoist', s.mode === 'live' ? 'Enregistré : les nouvelles tâches partiront dans Todoist' : s.mode === 'test' ? 'Enregistré en rodage : rien n’est envoyé' : 'Enregistré, mais l’envoi est désactivé : rien ne partira', s.mode === 'live' ? 'ok' : 'err');
}

export async function todoistRoute(env, ctx, route, form) {
  if (route === 'GET /todoist') return page(env, ctx);
  // Appelé par les pages Aujourd'hui, Planning et Tâches à leur ouverture
  if (route === 'GET /todoist/relire') {
    const changed = await freshen(env).catch(() => false);
    return new Response(JSON.stringify({ changed }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
  if (!/^POST \/todoist(\/|$)/.test(route)) return null;
  if (!env.TODOIST_API_TOKEN) return redirect('/todoist', 'Renseigne d’abord le jeton', 'err');
  const id = String(form.get('id') ?? '');
  switch (route) {
    case 'POST /todoist': return post(env, form);
    case 'POST /todoist/decouvrir':
      try {
        const c = await discover(env);
        return redirect('/todoist', `${plural(c.projects.length, 'projet trouvé', 'projets trouvés')}, ${plural(c.sections.length, 'section')}`);
      } catch (err) { return redirect('/todoist', err.message, 'err'); }
    case 'POST /todoist/activer': {
      const s = await loadSettings(env);
      if (!resolveDest(s.dest, await loadCatalog(env))) return redirect('/todoist', 'Choisis d’abord un projet ou une section', 'err');
      await saveSettings(env, { ...s, mode: 'live' });
      return redirect('/todoist', 'En service : les nouvelles tâches partiront dans Todoist');
    }
    case 'POST /todoist/terminer': {
      const back = /^\/(taches|planning)?$/.test(String(form.get('back') ?? '')) ? String(form.get('back')) : '/taches';
      try { await closeOther(env, id); return redirect(back, 'Terminée dans Todoist'); } catch (err) { return redirect(back, err.message, 'err'); }
    }
    case 'POST /todoist/maintenant':
      try { await syncTodoist(env); return redirect('/todoist', 'Synchronisé'); } catch (err) { return redirect('/todoist', err.message, 'err'); }
    case 'POST /todoist/envoyer':
      if (!(await loadTask(env, id))) return redirect('/taches', 'Tâche introuvable', 'err');
      await queueTask(env, id, String(form.get('dest') ?? ''));
      return redirect(`/tache?id=${id}`, 'Envoi vers Todoist lancé');
    case 'POST /todoist/garder':
      if (!(await loadTask(env, id))) return redirect('/taches', 'Tâche introuvable', 'err');
      await skipTask(env, id);
      return redirect(`/tache?id=${id}`, 'Gardée ici seulement');
    case 'POST /todoist/tout': {
      const settings = await loadSettings(env);
      const list = await unsent(env, await tasksFor(env, await loadState(env)), settings);
      for (const t of list) await queueTask(env, t.id);
      return redirect('/todoist', `Envoi lancé : ${plural(list.length, 'tâche')}`);
    }
    default: return null;
  }
}
