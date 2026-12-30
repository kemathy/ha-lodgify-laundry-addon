// Interface de l'onglet Ménage : rotations, intervenants, indisponibilités, réglages.

import { lodgifyErrorText, loadState } from './app.js';
import {
  CLEANING_MODES, CLEANING_VARS, DEFAULT_CLEANING, ROLES, bedsShort, displayPhone, isAvailable, maskPhone,
  normPhone, normTime, normalizeStaff, siteCrew, smsFor,
} from './cleaning.js';
import {
  cleaningView, deleteStaff, loadCleaningData, previewUnavail, processCleaning, saveManual, saveStaff, saveUnavail, sendStaffTest,
} from './cleaningRun.js';
import { loadConfig, saveConfig } from './config.js';
import { addDays, esc, formatDay } from './linen.js';
import { smsLength } from './planning.js';
import { loadManualSms } from './uiSms.js';
import { chip, fold, icon, layout } from './uikit.js';

export const CLEANING_NAV = [
  { href: '/menage', label: 'Rotations' },
  { href: '/menage/intervenants', label: 'Intervenants' },
  { href: '/menage/absences', label: 'Indisponibilités' },
];

const page = (ctx, title, body) => layout(ctx, title, body);
const redirect = (path, msg, kind = 'ok') => new Response(null, {
  status: 303,
  headers: { location: `${path}${msg ? `${path.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(msg)}` : ''}` },
});
const DOW = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MON = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const short = (d) => { const x = new Date(`${d}T12:00:00Z`); return `${DOW[x.getUTCDay()]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]}`; };
const modeChip = (mode) => (mode === 'live' ? chip('ok', 'check', 'SMS en service', '', 'en service')
  : mode === 'test' ? chip('warn', 'clock', 'SMS en rodage (vers le gérant)', '', 'rodage') : chip('neutral', 'pause', 'SMS désactivés', '', 'off'));
const smsChip = (s) => chip(s.tone, s.tone === 'ok' ? 'check' : s.tone === 'bad' ? 'alert' : 'clock', s.label, '', s.short);

async function load(env) {
  const state = await loadState(env, new Date());
  return { state, view: await cleaningView(env, state) };
}

function setupWarnings(c, staff, config) {
  const w = [];
  if (!staff.length) w.push(['Aucun intervenant', 'Ajoute au moins un titulaire par lieu.', '/menage/intervenants']);
  for (const s of config.sites) if (!siteCrew(staff, s.id).length && staff.length) w.push([`Personne pour ${s.name}`, 'Aucun titulaire ni remplaçant sur ce lieu.', '/menage/intervenants']);
  if (c.mode !== 'off' && !c.sender) w.push(['Expéditeur SMS manquant', 'Renseigne le nom d’expéditeur Brevo.', '/configuration/menage']);
  if (!c.managerPhone) w.push(['Numéro du gérant manquant', 'Il figure dans les SMS (l’intervenant ne peut pas répondre à l’expéditeur) et reçoit les SMS en rodage.', '/configuration/menage']);
  if (c.mode === 'live') for (const s of staff.filter((x) => x.active && !x.phone)) w.push([`Pas de numéro pour ${s.name}`, 'Ses rappels ne pourront pas partir.', `/menage/intervenants?id=${s.id}`]);
  return w.length ? `<div class="card flat inbox">${w.map(([t, d, h]) => `<div class="item"><span class="ico t-warn">${icon('alert')}</span><div class="txt"><b>${esc(t)}</b><span>${esc(d)}</span></div><a class="btn small" href="${h}">Régler</a></div>`).join('')}</div>` : '';
}

// --- Rotations ------------------------------------------------------------------------

async function pageRotations(env, ctx) {
  let data;
  try {
    data = await load(env);
  } catch (err) {
    return page(ctx, 'Ménage', `<h1>Ménage</h1><div class="card t-bad">${esc(lodgifyErrorText(err.message))}</div>`);
  }
  const { state, view } = data;
  const c = view.cleaning;
  const manual = await loadManualSms(env, addDays(state.today, -7)).catch(() => []);
  const end = addDays(state.today, 60);
  const list = view.rotations.filter((r) => r.date <= end);
  const multi = state.config.sites.length > 1;
  const staffOptions = (r) => {
    const auto = siteCrew(view.staff, r.siteId).find((s) => isAvailable(s, r.date, view.unavail));
    const opts = [`<option value="auto"${r.origin === 'auto' ? ' selected' : ''}>Auto${auto ? ` (${esc(auto.name)})` : ' (personne)'}</option>`];
    for (const s of view.staff) {
      const avail = isAvailable(s, r.date, view.unavail);
      opts.push(`<option value="${esc(s.id)}"${r.origin === 'manual' && r.staffId === s.id ? ' selected' : ''}>${esc(s.name)}${s.sites[r.siteId] ? '' : ' (autre lieu)'}${avail ? '' : ' — indisponible'}</option>`);
    }
    opts.push(`<option value="none"${r.origin === 'manual' && !r.staffId ? ' selected' : ''}>Personne</option>`);
    return opts.join('');
  };
  const row = (r) => {
    const n = r.next;
    const arrival = n ? (n.sameDay
      ? `${chip('warn', 'alert', `arrivée ${n.arriveTime}`, 'Arrivée le jour du départ : rotation prioritaire', 'même jour')} ${n.guests} pers. · ${esc(bedsShort(n.setup))}`
      : `<span class="mut">Arrivée suivante ${esc(short(n.arrival))} · ${n.guests} pers. · ${esc(bedsShort(n.setup))}</span>`)
      : '<span class="mut">Pas d’arrivée prévue</span>';
    const qs = `key=${encodeURIComponent(r.key)}`;
    return `<div class="rot${r.covered ? '' : ' unc'}">
      <div class="rot-h"><b>${esc(short(r.date))}</b><span>${esc(r.label)}${multi && r.siteName !== r.label ? ` <span class="mut">· ${esc(r.siteName)}</span>` : ''}</span><span class="mut">${r.dateForced || r.timeForced ? `${esc(r.departTime)} · prévu initialement le ${esc(short(r.originalDate ?? r.date))}${r.timeForced ? ` à ${esc(r.originalTime)}` : ''}` : `départ ${esc(r.departTime)}`}</span></div>
      <div class="rot-a small">${arrival}</div>
      <div class="rot-s row">
        <form method="post" action="/menage/affecter?${qs}" class="row" style="gap:6px"><select name="staff" aria-label="Intervenant" onchange="this.form.submit()" style="width:auto;max-width:240px">${staffOptions(r)}</select><noscript><button class="small">OK</button></noscript></form>
        ${r.covered ? '' : chip('bad', 'alert', 'non couverte', '', 'personne')}
        ${chip(r.origin === 'manual' ? 'info' : 'neutral', r.origin === 'manual' ? 'hand' : 'refresh', r.origin === 'manual' ? 'manuel' : r.backup ? 'auto · remplaçant' : 'auto', '', r.origin === 'manual' ? 'manuel' : 'auto')}
        ${r.staffId ? (r.smsLog ? `<a href="/journal/suivi?k=${encodeURIComponent(r.smsLog)}" data-drawer style="text-decoration:none" title="Suivi de remise (Brevo)">${smsChip(r.sms)}</a>` : smsChip(r.sms)) : ''}
        <a class="btn small ghost" href="/menage/date?${qs}" title="Changer la date ou l’heure">${icon('clock', 14)}Date…</a>
        <a class="btn small ghost" href="/sms?${new URLSearchParams({ etape: '2', sujet: `m:${r.key}`, retour: '/menage' })}" title="SMS exceptionnel pour cette rotation">${icon('send', 14)}SMS…</a>
        ${r.staffId && c.mode !== 'off' && r.date >= state.today && (r.sms.short === 'envoyé' || r.sms.short === 'échec' || r.date <= addDays(state.today, 1)) ? `<form method="post" action="/menage/renvoyer?date=${r.date}&staff=${encodeURIComponent(r.staffId)}"><button class="small ghost" title="Envoyer ou renvoyer le rappel maintenant">${icon('send', 14)}${r.sms.short === 'envoyé' ? 'Renvoyer' : 'Envoyer'}</button></form>` : ''}
      </div>
      ${manual.filter((m) => m.rotationKey === r.key).map((m) => `<a class="small" href="/journal/suivi?k=${encodeURIComponent(m.logKey)}" data-drawer>${icon('send', 14)} SMS manuel envoyé à ${esc(m.toName)} le ${esc(new Date(m.at).toLocaleString('fr-FR', { timeZone: state.tz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</a>`).join('')}
      ${r.warning ? `<div class="small" style="color:var(--t-warn-fg)">${icon('alert', 14)} ${esc(r.warning)}</div>` : ''}
    </div>`;
  };
  const unc = list.filter((r) => !r.covered);
  const byDate = new Map();
  for (const r of list.filter((x) => x.covered)) (byDate.get(r.date) ?? byDate.set(r.date, []).get(r.date)).push(r);
  const body = `<div class="head"><div><h1>Ménage</h1><p class="sub">${list.length} rotation(s) sur 60 jours · rappel la veille à ${c.sendHour}h${String(c.sendMinute).padStart(2, '0')} · ${modeChip(c.mode)}</p></div></div>
    ${setupWarnings(c, view.staff, state.config)}
    ${unc.length ? `<h2 class="lots-h">Non couvertes <span class="mut">${unc.length}</span></h2><div class="card flat rots">${unc.map(row).join('')}</div>` : ''}
    <h2 class="lots-h">À venir</h2>
    ${byDate.size ? (() => {
    const groups = [...byDate.entries()];
    const soon = groups.filter(([d]) => d <= addDays(state.today, 14));
    const later = groups.filter(([d]) => d > addDays(state.today, 14));
    const html = (gs) => gs.map(([, rs]) => rs.map(row).join('')).join('');
    return `${soon.length ? `<div class="card flat rots">${html(soon)}</div>` : '<div class="card mut">Aucun départ dans les 14 prochains jours.</div>'}
      ${later.length ? fold(`Plus tard <span class="mut">${later.reduce((n, [, rs]) => n + rs.length, 0)}</span>`, `du ${esc(formatDay(later[0][0]))} au ${esc(formatDay(later.at(-1)[0]))}`, `<div class="card flat rots" style="margin:0">${html(later)}</div>`) : ''}`;
  })() : '<div class="card mut">Aucun départ dans les 60 prochains jours.</div>'}
    <p class="mut small">Une rotation = un départ de voyageurs. Choisir un intervenant la passe en manuel : le calcul automatique ne la change plus. « Auto » la rend au calcul (titulaire, puis remplaçants disponibles).</p>`;
  return page(ctx, 'Ménage', body);
}

async function postAssign(env, ctx, form) {
  const key = String(ctx.url.searchParams.get('key') ?? '');
  if (!/^[\w-]+:\d{4}-\d{2}-\d{2}$/.test(key)) return redirect('/menage', 'Rotation inconnue', 'err');
  const config = await loadConfig(env);
  const data = await loadCleaningData(env, config);
  const v = String(form.get('staff') ?? 'auto');
  const manual = { ...data.manual };
  const keepDate = manual[key]?.date || manual[key]?.time ? { ...(manual[key].date ? { date: manual[key].date } : {}), ...(manual[key].time ? { time: manual[key].time } : {}) } : {};
  if (v === 'auto') { if (Object.keys(keepDate).length) manual[key] = { ...keepDate, at: new Date().toISOString() }; else delete manual[key]; }
  else if (v === 'none') manual[key] = { ...keepDate, staffId: '', at: new Date().toISOString() };
  else if (data.staff.some((s) => s.id === v)) manual[key] = { ...keepDate, staffId: v, at: new Date().toISOString() };
  else return redirect('/menage', 'Intervenant inconnu', 'err');
  await saveManual(env, manual);
  await saveConfig(env, config, { by: ctx.user, what: `Ménage : rotation ${key.split(':')[1]} ${v === 'auto' ? 'rendue au calcul automatique' : 'affectée à la main'}` });
  await processCleaning(env, new Date()).catch(() => {});
  return redirect('/menage', v === 'auto' ? 'Rotation rendue au calcul automatique' : 'Affectation enregistrée');
}

/** Changer la date (et l'heure) d'un ménage. */
async function pageMoveCleaning(env, ctx) {
  const key = String(ctx.url.searchParams.get('key') ?? '');
  const state = await loadState(env).catch((err) => ({ error: err }));
  if (state.error) return page(ctx, 'Ménage', `<div class="card t-bad">${esc(lodgifyErrorText(state.error.message))}</div>`);
  const view = await cleaningView(env, state);
  const r = view.rotations.find((x) => x.key === key);
  if (!r) return page(ctx, 'Ménage', '<h1>Ménage introuvable</h1><p class="sub">La réservation a peut-être changé. <a href="/menage">Retour</a></p>');
  const original = r.originalDate ?? r.date;
  const max = r.next ? r.next.arrival : addDays(original, 30);
  const rawBack = String(ctx.url.searchParams.get('back') ?? '/menage');
  const back = /^\/(menage|planning(\?[\w=&%.,:-]*)?)?$/.test(rawBack) ? rawBack : '/menage';
  const body = `<h1>Ménage · ${esc(r.label)}</h1>
    <p class="sub">Départ des voyageurs le ${esc(formatDay(original))}${r.next ? ` · arrivée suivante le ${esc(formatDay(r.next.arrival))} à ${esc(r.next.arriveTime)}` : ' · pas d’arrivée prévue'}</p>
    ${r.dateForced || r.timeForced ? `<div class="card t-info" style="margin-top:12px">Choisi à la main : <b>${esc(formatDay(r.date))} à ${esc(r.departTime)}</b> · prévu initialement le ${esc(formatDay(original))} à ${esc(r.originalTime ?? r.departTime)}</div>` : ''}
    <form method="post" action="/menage/date?key=${encodeURIComponent(key)}" class="card" style="margin-top:12px">
      <input type="hidden" name="back" value="${esc(back)}">
      <div class="fields"><div><label>Date du ménage</label><input type="date" name="date" value="${esc(r.date)}" min="${esc(original < state.today ? state.today : original)}" max="${esc(max)}" required></div>
        <div><label>Heure</label><input name="time" value="${esc(r.timeForced ? r.departTime : '')}" placeholder="${esc(r.originalTime ?? r.departTime)}" style="width:8em"></div></div>
      <p class="mut small">Entre le départ et l’arrivée suivante. Un rappel déjà envoyé pour l’ancienne date est annulé par SMS, et le nouveau part la veille de la nouvelle date.</p>
      <div class="actions"><button class="primary">${icon('check', 16)}Enregistrer</button>
        ${r.dateForced || r.timeForced ? `<button name="reset" value="1" class="ghost">${icon('undo', 16)}Revenir au ${esc(formatDay(original))}</button>` : ''}
        <a class="btn ghost" href="${esc(back)}">Annuler</a></div>
    </form>`;
  return page(ctx, 'Ménage', body);
}

async function postMoveCleaning(env, ctx, form) {
  const key = String(ctx.url.searchParams.get('key') ?? '');
  const rawBack = String(form.get('back') ?? '/menage');
  const back = /^\/(menage|planning(\?[\w=&%.,:-]*)?)?$/.test(rawBack) ? rawBack : '/menage';
  const state = await loadState(env).catch(() => null);
  if (!state) return redirect(back, 'Lodgify ne répond pas', 'err');
  const data = await loadCleaningData(env, state.config);
  const view = await cleaningView(env, state, data);
  const r = view.rotations.find((x) => x.key === key);
  if (!r) return redirect(back, 'Ménage introuvable', 'err');
  const original = r.originalDate ?? r.date;
  const manual = { ...data.manual };
  const cur = { ...(manual[key] ?? {}) };
  let msg;
  if (form.get('reset')) {
    delete cur.date; delete cur.time;
    msg = `Ménage remis au ${formatDay(original)}`;
  } else {
    const date = String(form.get('date') ?? '');
    const max = r.next ? r.next.arrival : addDays(original, 30);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return redirect(back, 'Date invalide', 'err');
    if (date < original || date < state.today) return redirect(back, 'La date doit suivre le départ des voyageurs', 'err');
    if (date > max) return redirect(back, `La date doit précéder l’arrivée suivante (${formatDay(max)})`, 'err');
    const timeRaw = String(form.get('time') ?? '').trim();
    const time = timeRaw ? normTime(timeRaw) : '';
    if (timeRaw && !time) return redirect(back, 'Heure invalide (ex. 11h ou 10h30)', 'err');
    if (date === original) delete cur.date; else cur.date = date;
    if (time) cur.time = time; else delete cur.time;
    msg = date === original ? `Ménage du ${formatDay(date)}${time ? ` à ${time}` : ''} enregistré` : `Ménage déplacé au ${formatDay(date)}${time ? ` à ${time}` : ''} (prévu le ${formatDay(original)})`;
  }
  const meaningful = Object.keys(cur).some((k) => k !== 'at');
  if (meaningful) manual[key] = { ...cur, at: new Date().toISOString() }; else delete manual[key];
  await saveManual(env, manual);
  await saveConfig(env, state.config, { by: ctx.user, what: msg });
  await processCleaning(env, new Date()).catch(() => {});
  return redirect(back, msg);
}

async function postResend(env, ctx) {
  const date = String(ctx.url.searchParams.get('date') ?? '');
  const staffId = String(ctx.url.searchParams.get('staff') ?? '');
  try {
    const out = await processCleaning(env, new Date(), { force: { date, staffId } });
    const failed = (out.failed ?? []).length;
    return redirect('/menage', failed ? 'Rappel non envoyé : voir l’état du SMS' : out.sent.length ? 'Rappel envoyé' : 'Rien à envoyer pour cette rotation');
  } catch (err) {
    return redirect('/menage', err.message, 'err');
  }
}

// --- Intervenants ---------------------------------------------------------------------

async function pageStaff(env, ctx, { draft = null, error = '' } = {}) {
  const config = await loadConfig(env);
  const data = await loadCleaningData(env, config);
  const id = ctx.url.searchParams.get('id');
  // draft : saisie renvoyée telle quelle après une erreur (rien n'est perdu)
  const editing = draft ?? (id === 'nouveau' ? { id: '', name: '', phone: '', active: true, sites: {} } : data.staff.find((s) => s.id === id));
  const siteName = (sid) => config.sites.find((s) => s.id === sid)?.name ?? sid;
  const list = data.staff.length ? `<div class="card flat inbox">${data.staff.map((s) => {
    const roles = Object.entries(s.sites).map(([sid, r]) => `${ROLES[r.role]}${r.role === 'backup' ? ` n° ${r.order}` : ''} · ${siteName(sid)}`).join(' ; ') || 'aucun lieu';
    const absent = data.unavail.filter((u) => u.staffId === s.id && u.to >= new Date().toISOString().slice(0, 10)).length;
    return `<div class="item"><span class="ico ${s.active ? 't-ok' : 't-neutral'}">${icon(s.active ? 'check' : 'pause')}</span>
      <div class="txt"><b>${esc(s.name)}${s.active ? '' : ' (inactif)'}</b><span>${esc(maskPhone(s.phone) || 'pas de numéro')} · ${esc(roles)}${absent ? ` · ${absent} absence(s) à venir` : ''}</span></div>
      <a class="btn small" href="/menage/intervenants?id=${esc(s.id)}">Modifier</a></div>`;
  }).join('')}</div>` : '<div class="card mut">Aucun intervenant pour l’instant.</div>';
  const isNew = !editing?.id || !data.staff.some((s) => s.id === editing.id);
  const form = editing ? `<form method="post" action="/menage/intervenants?id=${esc(isNew ? '' : editing.id)}" class="card">
      <h2 style="margin-top:0">${isNew ? 'Nouvel intervenant' : `Modifier ${esc(editing.name)}`}</h2>
      ${error ? `<div class="card t-bad" style="margin:0 0 8px">${icon('alert', 16)} ${esc(error)}</div>` : ''}
      <div class="grid2"><div><label>Nom</label><input name="name" required maxlength="60" value="${esc(editing.name)}"></div>
      <div><label>Téléphone</label><input name="phone" inputmode="tel" placeholder="06 … ou +33 …" value="${esc(editing.rawPhone ?? displayPhone(editing.phone))}"></div></div>
      <label class="inline"><input type="checkbox" name="active" ${editing.active ? 'checked' : ''}> Actif (peut être affecté)</label>
      <h3>Lieux couverts</h3>
      ${config.sites.map((s) => {
    const r = editing.sites[s.id];
    return `<div class="row" style="gap:8px;align-items:center;margin:6px 0"><b style="min-width:140px">${esc(s.name)}</b>
        <select name="role_${esc(s.id)}" style="width:auto"><option value="">—</option>${Object.entries(ROLES).map(([k, l]) => `<option value="${k}"${r?.role === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <label class="small mut" style="margin:0">ordre des remplaçants</label><input class="num" type="number" min="1" max="99" name="order_${esc(s.id)}" value="${esc(r?.order ?? 1)}" style="width:70px"></div>`;
  }).join('')}
      <p class="mut small">Le titulaire est appelé en premier ; s’il est absent, les remplaçants dans l’ordre (1, puis 2…).</p>
      <div class="actions"><button class="primary">${icon('check', 16)}Enregistrer</button>
      ${!isNew ? `<button formaction="/menage/intervenants/test?id=${esc(editing.id)}" title="Envoie un SMS de test à ce numéro">${icon('send', 16)}SMS de test</button>
      <button class="ghost" formaction="/menage/intervenants/supprimer?id=${esc(editing.id)}" onclick="return confirm('Supprimer cet intervenant, ses absences et son numéro ?')">${icon('x', 16)}Supprimer</button>` : ''}
      <a class="btn ghost" href="/menage/intervenants">Annuler</a></div></form>` : '';
  return page(ctx, 'Intervenants', `<div class="head"><div><h1>Intervenants</h1><p class="sub">Personnes qui font le ménage, par lieu. Leurs données restent dans Home Assistant.</p></div>
    <a class="btn primary" href="/menage/intervenants?id=nouveau">${icon('plus', 16)}Ajouter</a></div>${form}${list}`);
}

async function postStaff(env, ctx, form) {
  const config = await loadConfig(env);
  const data = await loadCleaningData(env, config);
  const id = String(ctx.url.searchParams.get('id') ?? '') || Math.random().toString(36).slice(2, 10);
  const sites = {};
  for (const s of config.sites) {
    const role = String(form.get(`role_${s.id}`) ?? '');
    if (ROLES[role]) sites[s.id] = { role, order: Number(form.get(`order_${s.id}`) ?? 1) || 1 };
  }
  const rawPhone = String(form.get('phone') ?? '').trim();
  const phone = normPhone(rawPhone);
  const entry = { id, name: String(form.get('name') ?? '').trim(), phone, active: form.get('active') === 'on', sites };
  const again = (error) => pageStaff(env, ctx, { draft: { ...entry, rawPhone }, error });
  if (rawPhone && !phone) return again(`Numéro non reconnu (« ${rawPhone} ») : saisis-le comme 06 12 34 56 78 ou +33 6 12 34 56 78.`);
  if (!normalizeStaff([entry]).length) return again('Le nom est obligatoire.');
  const exists = data.staff.some((s) => s.id === id);
  await saveStaff(env, exists ? data.staff.map((s) => (s.id === id ? entry : s)) : [...data.staff, entry]);
  await saveConfig(env, config, { by: ctx.user, what: `Ménage : intervenant ${exists ? 'modifié' : 'ajouté'}` });
  await processCleaning(env, new Date()).catch(() => {});
  return redirect('/menage/intervenants', exists ? 'Intervenant modifié' : 'Intervenant ajouté');
}

async function postStaffTest(env, ctx) {
  const config = await loadConfig(env);
  const data = await loadCleaningData(env, config);
  const s = data.staff.find((x) => x.id === ctx.url.searchParams.get('id'));
  if (!s) return redirect('/menage/intervenants', 'Intervenant inconnu', 'err');
  try {
    await sendStaffTest(env, config, s);
    return redirect(`/menage/intervenants?id=${s.id}`, `SMS de test envoyé au ${maskPhone(s.phone)} (suivi dans le Journal)`);
  } catch (err) {
    return redirect(`/menage/intervenants?id=${s.id}`, `SMS non envoyé : ${err.message}`, 'err');
  }
}

async function postStaffDelete(env, ctx) {
  const config = await loadConfig(env);
  const id = String(ctx.url.searchParams.get('id') ?? '');
  await deleteStaff(env, config, id);
  await saveConfig(env, config, { by: ctx.user, what: 'Ménage : intervenant supprimé' });
  await processCleaning(env, new Date()).catch(() => {});
  return redirect('/menage/intervenants', 'Intervenant supprimé, avec ses absences et son numéro');
}

// --- Indisponibilités --------------------------------------------------------------

function monthGrid(month, { unavail, staffId, rotations, today }) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < lead; i += 1) cells.push('<span></span>');
  for (let d = 1; d <= days; d += 1) {
    const iso = `${month}-${String(d).padStart(2, '0')}`;
    const off = unavail.some((u) => u.staffId === staffId && u.from <= iso && iso <= u.to);
    const rots = rotations.filter((r) => r.date === iso);
    const mine = rots.filter((r) => r.staffId === staffId);
    cells.push(`<span class="cal-d${off ? ' off' : ''}${iso === today ? ' today' : ''}" title="${esc(`${formatDay(iso)}${off ? ' · indisponible' : ''}${rots.length ? ` · ${rots.length} rotation(s)${mine.length ? `, dont ${mine.length} pour cet intervenant` : ''}` : ''}`)}">${d}${rots.length ? `<i class="${mine.length ? 'me' : ''}"></i>` : ''}</span>`);
  }
  return `<div class="cal"><b>L</b><b>M</b><b>M</b><b>J</b><b>V</b><b>S</b><b>D</b>${cells.join('')}</div>`;
}

async function pageUnavail(env, ctx) {
  const config = await loadConfig(env);
  let state = null;
  let view = null;
  try {
    ({ state, view } = await load(env));
  } catch { /* calendrier sans rotations */ }
  const data = view ?? await loadCleaningData(env, config);
  const today = state?.today ?? new Date().toISOString().slice(0, 10);
  if (!data.staff.length) return page(ctx, 'Indisponibilités', '<h1>Indisponibilités</h1><div class="card mut">Ajoute d’abord un intervenant.</div>');
  const staffId = data.staff.some((s) => s.id === ctx.url.searchParams.get('staff')) ? ctx.url.searchParams.get('staff') : data.staff[0].id;
  const month = /^\d{4}-\d{2}$/.test(ctx.url.searchParams.get('mois') ?? '') ? ctx.url.searchParams.get('mois') : today.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const shift = (n) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
  const monthLabel = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
  const tabs = data.staff.map((s) => `<a class="btn small${s.id === staffId ? ' primary' : ''}" href="/menage/absences?staff=${esc(s.id)}&mois=${month}">${esc(s.name)}</a>`).join('');
  const periods = data.unavail.filter((u) => u.staffId === staffId);
  const body = `<div class="head"><div><h1>Indisponibilités</h1><p class="sub">Congés et absences : les rotations concernées passent au remplaçant, ou deviennent non couvertes.</p></div></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">${tabs}</div>
    <div class="card"><div class="row" style="justify-content:space-between;align-items:center"><a class="btn small ghost" href="/menage/absences?staff=${esc(staffId)}&mois=${shift(-1)}" aria-label="Mois précédent">‹</a><b style="text-transform:capitalize">${esc(monthLabel)}</b><a class="btn small ghost" href="/menage/absences?staff=${esc(staffId)}&mois=${shift(1)}" aria-label="Mois suivant">›</a></div>
      ${monthGrid(month, { unavail: data.unavail, staffId, rotations: view?.rotations ?? [], today })}
      <p class="mut small" style="margin-bottom:0"><span class="cal-key off"></span> indisponible · <span class="cal-key dot me"></span> rotation de cet intervenant · <span class="cal-key dot"></span> autre rotation</p></div>
    <form method="post" action="/menage/absences/apercu?staff=${esc(staffId)}" class="card">
      <h2 style="margin-top:0">Ajouter une période</h2>
      <div class="grid2"><div><label>Du</label><input type="date" name="from" required min="${today}"></div><div><label>Au (inclus)</label><input type="date" name="to" required min="${today}"></div></div>
      <label>Motif (facultatif)</label><input name="reason" maxlength="80" placeholder="Congés, absence… (pas de raison médicale)">
      <div class="actions"><button class="primary">${icon('search', 16)}Voir l’impact</button></div></form>
    ${periods.length ? `<div class="card flat inbox">${periods.map((u) => `<div class="item"><span class="ico t-neutral">${icon('pause')}</span><div class="txt"><b>${esc(u.from === u.to ? formatDay(u.from) : `du ${formatDay(u.from)} au ${formatDay(u.to)}`)}</b><span>${esc(u.reason || 'sans motif')}</span></div>
      <form method="post" action="/menage/absences/supprimer?staff=${esc(staffId)}&id=${esc(u.id)}"><button class="small ghost">${icon('x', 14)}Retirer</button></form></div>`).join('')}</div>` : '<p class="mut">Aucune période pour cet intervenant.</p>'}`;
  return page(ctx, 'Indisponibilités', body);
}

async function postUnavailPreview(env, ctx, form) {
  const staffId = String(ctx.url.searchParams.get('staff') ?? '');
  const from = String(form.get('from') ?? '');
  const to = String(form.get('to') ?? '') || from;
  const reason = String(form.get('reason') ?? '').slice(0, 80);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return redirect(`/menage/absences?staff=${staffId}`, 'Dates invalides', 'err');
  const period = { id: Math.random().toString(36).slice(2, 10), staffId, from: from <= to ? from : to, to: from <= to ? to : from, reason };
  const { state, view } = await load(env);
  const s = view.staff.find((x) => x.id === staffId);
  if (!s) return redirect('/menage/absences', 'Intervenant inconnu', 'err');
  const changes = previewUnavail(state, view, period);
  const rows = changes.length ? `<div class="card flat inbox">${changes.map(({ before, after }) => `<div class="item"><span class="ico ${after.covered ? 't-warn' : 't-bad'}">${icon(after.covered ? 'refresh' : 'alert')}</span>
      <div class="txt"><b>${esc(short(before.date))} · ${esc(before.label)}</b><span>${esc(before.staffName || 'personne')} → ${after.covered ? `<b>${esc(after.staffName)}</b>` : '<b>non couverte</b>'}${after.warning ? ` (${esc(after.warning)})` : ''}</span></div></div>`).join('')}</div>`
    : '<div class="card">Aucune rotation ne change.</div>';
  const hidden = Object.entries(period).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('');
  return page(ctx, 'Impact de l’absence', `<h1>${esc(s.name)} : ${esc(period.from === period.to ? formatDay(period.from) : `du ${formatDay(period.from)} au ${formatDay(period.to)}`)}</h1>
    <p class="sub">Avant de valider, voici les rotations qui changeront.</p>${rows}
    <form method="post" action="/menage/absences/ajouter" class="actions" style="margin-top:12px">${hidden}<button class="primary">${icon('check', 16)}Valider l’absence</button><a class="btn ghost" href="/menage/absences?staff=${esc(staffId)}">Annuler</a></form>
    ${changes.some((c) => c.before.sms?.short === 'envoyé') ? '<p class="mut small">Un rappel déjà envoyé sera annulé par SMS, et le nouvel intervenant prévenu.</p>' : ''}`);
}

async function postUnavailAdd(env, ctx, form) {
  const config = await loadConfig(env);
  const data = await loadCleaningData(env, config);
  const period = { id: String(form.get('id') ?? ''), staffId: String(form.get('staffId') ?? ''), from: String(form.get('from') ?? ''), to: String(form.get('to') ?? ''), reason: String(form.get('reason') ?? '') };
  if (!data.staff.some((s) => s.id === period.staffId)) return redirect('/menage/absences', 'Intervenant inconnu', 'err');
  await saveUnavail(env, [...data.unavail, period]);
  await saveConfig(env, config, { by: ctx.user, what: 'Ménage : indisponibilité ajoutée' });
  await processCleaning(env, new Date()).catch(() => {});
  return redirect(`/menage/absences?staff=${period.staffId}&mois=${period.from.slice(0, 7)}`, 'Indisponibilité enregistrée, rotations recalculées');
}

async function postUnavailDelete(env, ctx) {
  const config = await loadConfig(env);
  const data = await loadCleaningData(env, config);
  const id = ctx.url.searchParams.get('id');
  await saveUnavail(env, data.unavail.filter((u) => u.id !== id));
  await saveConfig(env, config, { by: ctx.user, what: 'Ménage : indisponibilité retirée' });
  await processCleaning(env, new Date()).catch(() => {});
  return redirect(`/menage/absences?staff=${encodeURIComponent(ctx.url.searchParams.get('staff') ?? '')}`, 'Indisponibilité retirée');
}

// --- Réglages -------------------------------------------------------------------------

function sampleSms(c) {
  const today = '2027-01-11';
  const r = { key: 'x', date: '2027-01-12', label: 'Logement', departTime: c.sites ? Object.values(c.sites)[0]?.departTime ?? '11h' : '11h',
    next: { arrival: '2027-01-12', sameDay: true, arriveTime: '16h', guests: 4, setup: { doubles: 2, singles: 1, sofa: 0 } } };
  const out = [
    ['Rappel', smsFor([r], { cleaning: c, today })],
    ['Changement', smsFor([r], { cleaning: c, today, kind: 'change' })],
    ['Annulation', smsFor([], { cleaning: c, today, kind: 'cancel', labels: { date: r.date, logements: ['Logement'] } })],
  ];
  return out.map(([k, t]) => { const l = smsLength(t); return `<div class="small mut">${k} · ${l.chars} caractères${l.unicode ? ' (Unicode)' : ''} · ${l.parts} SMS</div><div class="sms-bubble">${esc(t)}</div>`; }).join('');
}

async function pageSettings(env, ctx) {
  const config = await loadConfig(env);
  const c = config.cleaning;
  const props = Object.entries(config.properties).filter(([, p]) => p.enabled);
  const body = `<h1>Ménage</h1><p class="sub">SMS de rappel, horaires, libellés et modèles. Les intervenants et leurs absences se gèrent dans l’onglet <a href="/menage/intervenants">Ménage</a>.</p>
  <form method="post" action="/configuration/menage">
    <div class="card"><h2 style="margin-top:0">SMS de rappel</h2>
      ${Object.entries(CLEANING_MODES).map(([k, l]) => `<label class="inline"><input type="radio" name="mode" value="${k}" ${c.mode === k ? 'checked' : ''}> ${esc(l)}</label>`).join('')}
      <div class="grid2"><div><label>Heure d’envoi la veille</label><input type="time" name="sendAt" value="${String(c.sendHour).padStart(2, '0')}:${String(c.sendMinute).padStart(2, '0')}"></div>
      <div><label>Alerter des rotations non couvertes à moins de (jours)</label><input class="num" type="number" min="1" max="365" name="alertDays" value="${c.alertDays}"></div>
      <div><label>Numéro du gérant</label><input name="managerPhone" inputmode="tel" value="${esc(c.managerPhone)}" placeholder="06 … ou +33 …"><span class="mut small">Cité dans les SMS ; reçoit tous les SMS en rodage.</span></div>
      <div><label>Expéditeur SMS (Brevo)</label><input name="sender" maxlength="11" value="${esc(c.sender)}" placeholder="11 caractères, lettres et chiffres"></div></div>
      <p class="mut small">Les SMS de changement et d’annulation ne partent qu’entre ${config.general.sendFrom} h et ${config.general.sendUntil} h (<a href="/reglages">Réglages</a>).</p>
      <label class="inline"><input type="checkbox" name="ascii" ${c.ascii ? 'checked' : ''}> Retirer les accents (un SMS reste à 160 caractères au lieu de 70)</label></div>
    ${fold('Horaires par lieu', esc(config.sites.map((s) => `${s.name} : ${c.sites?.[s.id]?.departTime ?? '11h'} / ${c.sites?.[s.id]?.arriveTime ?? '16h'}`).join(' · ')), `<div>
      ${config.sites.map((s) => `<div class="row" style="gap:8px;align-items:center;margin:6px 0"><b style="min-width:140px">${esc(s.name)}</b><label class="small mut" style="margin:0">départ</label><input name="dep_${esc(s.id)}" value="${esc(c.sites[s.id]?.departTime ?? '11h')}" style="width:80px"><label class="small mut" style="margin:0">arrivée</label><input name="arr_${esc(s.id)}" value="${esc(c.sites[s.id]?.arriveTime ?? '16h')}" style="width:80px"></div>`).join('')}
      <p class="mut small">Heures habituelles de départ et d’arrivée des voyageurs, reprises dans les SMS.</p></div>`)}
    ${props.length ? fold('Libellés courts des logements', 'nom des logements dans les SMS', `<div>
      ${props.map(([id, p]) => `<div class="row" style="gap:8px;align-items:center;margin:6px 0"><span style="min-width:180px">${esc(p.name || `Logement ${id}`)}</span><input name="label_${esc(id)}" maxlength="30" value="${esc(c.labels[id] ?? '')}" placeholder="${esc(p.name || '')}" style="max-width:220px"></div>`).join('')}
      <p class="mut small">Nom utilisé dans les SMS (pas forcément le nom commercial). Vide : nom du logement.</p></div>`) : ''}
    ${fold('Modèles des SMS', 'rotation, rappel, changement, annulation · aperçu', `<div>
      <label>Une rotation</label><textarea name="rotation" rows="2">${esc(c.rotation)}</textarea>
      <label>Rappel</label><textarea name="message" rows="2">${esc(c.message)}</textarea>
      <label>Changement (après un rappel déjà envoyé)</label><textarea name="change" rows="2">${esc(c.change)}</textarea>
      <label>Annulation</label><textarea name="cancel" rows="2">${esc(c.cancel)}</textarea>
      <details class="why"><summary>${icon('help', 14)}Variables disponibles</summary><p class="mut small">${Object.entries(CLEANING_VARS).map(([k, v]) => `<code>{${k}}</code> ${esc(v)}`).join(' · ')}. Vide : modèle par défaut.</p></details>
      <h3>Aperçu (exemple)</h3><div class="sms-prev">${sampleSms(c)}</div></div>`)}
    <div class="actions"><button class="primary">${icon('check', 16)}Enregistrer</button></div>
  </form>
  <p class="mut small">Ping du soir : renseigne l’option « Healthchecks ménage » du module (onglet Configuration dans Home Assistant).</p>`;
  return page(ctx, 'Réglages du ménage', body);
}

async function postSettings(env, ctx, form) {
  const config = await loadConfig(env);
  const [h, m] = String(form.get('sendAt') ?? '18:00').split(':').map(Number);
  const sites = {};
  for (const s of config.sites) sites[s.id] = { departTime: normTime(form.get(`dep_${s.id}`)) || '11h', arriveTime: normTime(form.get(`arr_${s.id}`)) || '16h' };
  const labels = {};
  for (const id of Object.keys(config.properties)) {
    const l = String(form.get(`label_${id}`) ?? '').trim();
    if (l) labels[id] = l;
  }
  const rawPhone = String(form.get('managerPhone') ?? '').trim();
  if (rawPhone && !normPhone(rawPhone)) return redirect('/configuration/menage', 'Numéro du gérant invalide', 'err');
  const cleaning = {
    ...config.cleaning,
    mode: String(form.get('mode') ?? 'off'),
    sendHour: Number.isFinite(h) ? h : 18,
    sendMinute: Number.isFinite(m) ? m : 0,
    alertDays: form.get('alertDays'),
    managerPhone: rawPhone,
    sender: form.get('sender'),
    ascii: form.get('ascii') === 'on',
    rotation: form.get('rotation') || DEFAULT_CLEANING.rotation,
    message: form.get('message') || DEFAULT_CLEANING.message,
    change: form.get('change') || DEFAULT_CLEANING.change,
    cancel: form.get('cancel') || DEFAULT_CLEANING.cancel,
    sites,
    labels,
  };
  const before = config.cleaning.mode;
  await saveConfig(env, { ...config, cleaning }, { by: ctx.user, what: `Réglages du ménage${before !== cleaning.mode ? ` (SMS : ${before} → ${cleaning.mode})` : ''}` });
  return redirect('/configuration/menage', 'Réglages enregistrés');
}

// --- Routage -----------------------------------------------------------------------------

export function cleaningRoute(env, ctx, route, form) {
  switch (route) {
    case 'GET /menage': return pageRotations(env, ctx);
    case 'POST /menage/affecter': return postAssign(env, ctx, form);
    case 'GET /menage/date': return pageMoveCleaning(env, ctx);
    case 'POST /menage/date': return postMoveCleaning(env, ctx, form);
    case 'POST /menage/renvoyer': return postResend(env, ctx);
    case 'GET /menage/intervenants': return pageStaff(env, ctx);
    case 'POST /menage/intervenants': return postStaff(env, ctx, form);
    case 'POST /menage/intervenants/test': return postStaffTest(env, ctx);
    case 'POST /menage/intervenants/supprimer': return postStaffDelete(env, ctx);
    case 'GET /menage/absences': return pageUnavail(env, ctx);
    case 'POST /menage/absences/apercu': return postUnavailPreview(env, ctx, form);
    case 'POST /menage/absences/ajouter': return postUnavailAdd(env, ctx, form);
    case 'POST /menage/absences/supprimer': return postUnavailDelete(env, ctx);
    case 'GET /configuration/menage': return pageSettings(env, ctx);
    case 'POST /configuration/menage': return postSettings(env, ctx, form);
    // Ancienne adresse (avant 3.2.0)
    case 'GET /menage/reglages': return redirect('/configuration/menage');
    default: return null;
  }
}

export { displayPhone };
