// Interface web : état, stock, logements, lieux, articles, réglages, journal.
// HTML rendu côté serveur, formulaires classiques, aucun script.

import { explorerData, explorerHtml, EXPLORER_CSS, EXPLORER_JS } from './stockexplorer.js';
import {
  BASES,
  HA_NOTIFY,
  DEFAULT_BLOCKS,
  DEFAULT_MAIL,
  FILL_ORDERS,
  INFANT_MODES,
  MAIL_FORMATS,
  WEEKDAYS,
  defaultProperty,
  defaultSite,
  emails,
  loadConfig,
  loadConfigLog,
  normalizeClosures,
  saveConfig,
  slug,
} from './config.js';
import {
  LAST_RUN_KEY,
  setPickupDone,
  setReturnStatus,
  ackAlert,
  alertId,
  loadAcks,
  unackAlert,
  brevoErrorText,
  checkBrevo,
  sendTestMail,
  classifyChanges,
  applyInventory,
  correctStock,
  loadInventories,
  movePickup,
  outFixTarget,
  sendPickupNow,
  loadAdjust,
  saveAdjust,
  cachedProperties,
  lodgifyErrorText,
  forgetPickups,
  loadLog,
  LOG_PREFIX,
  deliveryEvents,
  loadState,
  regKey,
  runPipeline,
  tracked,
} from './app.js';
import { clearCalendarCache, createToken, listTokens, revokeToken } from './calendar.js';
import { cleaningRoute } from './uiCleaning.js';
import { hookRoute } from './uiHook.js';
import { archiveLots, loadArchive, loadNotes, lotStats, saveNote, loadWashes, saveWashes, loadInvoices, saveInvoice, washStats } from './lots.js';
import { normalizeServices } from './config.js';
import { lotMenuItems, pickupDoneChip, alertsFold, primary as agendaPrimary, menu as agendaMenu, dayEvents as agendaEvents, dayHtml as agendaDay, dayKinds } from './agenda.js';
import { loadManualSms, smsLink, smsRoute } from './uiSms.js';
import { cleaningView } from './cleaningRun.js';
import { CONFIG_NAV, chip, fold, icon, layout, pickupChip, pickupState, sparkSvg } from './uikit.js';
import { haAvailable, haNotify, notifyServices, resolvePanelUrl, publishSensors } from './homeassistant.js';
import { addDays, closureOn, esc, formatDay, isLaundryDay, laundryDaysAfter, todayIn } from './linen.js';
import { SMS_VARS, TEMPLATE_VARS, bedCapacity, dailyProjection, pluralLabel, reserveItems, stockPhrase, isNeedWarning, itemLines, needLines, planSite, setupText, renderPickups, stayItems, staySetup } from './planning.js';

// --- Gabarit ---------------------------------------------------------------------

function page(ctx, title, body, opts) {
  return layout(ctx, title, body, opts);
}

const redirect = (path, msg, kind = 'ok') => new Response(null, {
  status: 303,
  headers: { location: `${path}${msg ? `${path.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(msg)}` : ''}` },
});
const redirectTo = redirect;

/** Bouton « Actualiser » : relit Lodgify sans rien envoyer, puis revient sur la page. */
function refreshButton(back, at, tz) {
  return `<form method="post" action="/actions/actualiser"><input type="hidden" name="back" value="${esc(back)}"><button class="ghost" data-key="r" title="Relire Lodgify maintenant (rien n’est envoyé)${at ? ` · données de ${esc(dt(at, tz))}` : ''}">${icon('refresh', 16)}<span class="lbl">Actualiser</span></button></form>`;
}

function badge(cls, text) {
  return `<span class="badge ${cls}">${esc(text)}</span>`;
}

function dt(iso, tz) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

const num = (name, value, attrs = '') => `<input class="num" type="number" min="0" name="${esc(name)}" value="${esc(value)}" ${attrs}>`;

// --- État ------------------------------------------------------------------------

const DOW_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const dateBox = (d, today) => {
  const dt0 = new Date(`${d}T12:00:00Z`);
  const days = Math.round((Date.parse(d) - Date.parse(today)) / 86400000);
  const rel = days === 0 ? 'auj.' : days === 1 ? 'demain' : days > 0 ? `J+${days}` : `J${days}`;
  return `<span class="date"><small>${DOW_SHORT[dt0.getUTCDay()]}</small><b>${dt0.getUTCDate()}</b><i>${MONTHS[dt0.getUTCMonth()]} · ${rel}</i></span>`;
};
const total = (items) => Object.values(items ?? {}).reduce((a, b) => a + b, 0);

/**
 * Actions proposées pour remédier à une alerte, d'après sa nature.
 * Chaque action : { label, icon, href?, drawer?, post?, external? }.
 */
function remedies(text, { plan = null, p = null } = {}) {
  const site = plan?.site;
  const drawer = p?.anchor ? `/ramassage?site=${encodeURIComponent(site.id)}&anchor=${encodeURIComponent(p.anchor)}` : null;
  const qs = p?.anchor ? `site=${encodeURIComponent(site.id)}&anchor=${encodeURIComponent(p.anchor)}` : '';
  const open = (label = 'Ouvrir le ramassage', ic = 'arrow') => (drawer ? [{ label, icon: ic, drawer }] : []);
  const t = text.toLowerCase();
  if (t.startsWith('blanchisserie indisponible') && t.includes('attendra')) {
    return { help: 'La blanchisserie est fermée : le linge sale attendra sa réouverture. Tu peux organiser le ramassage toi-même, ajouter une consigne au mail ou revoir la période.',
      actions: [...(qs && !p.skipped ? [{ label: 'Gérer à la main', icon: 'hand', post: `/ramassage/manuel?${qs}` }] : []), ...open('Ajouter une consigne', 'pencil'), { label: 'Voir les indisponibilités', icon: 'pause', href: '/lieux' }] };
  }
  if (t.includes('aucun jour ouvré dans les')) {
    return { help: 'Aucun jour ouvré dans l’attente maximale du linge sale : le ramassage est repoussé.', actions: [{ label: 'Allonger l’attente maximale', icon: 'sliders', href: '/lieux' }, ...open()] };
  }
  if (t.startsWith('nombre de voyageurs inconnu')) {
    return { help: 'La réservation ne précise pas le nombre de voyageurs : le linge est prévu pour le logement plein (ou selon la règle « voyageurs inconnus »). Corrige la réservation dans Lodgify : le calcul se mettra à jour au prochain passage.',
      actions: [{ label: 'Ouvrir Lodgify', icon: 'arrow', href: 'https://app.lodgify.com/', external: true }, ...open('Ajuster le linge', 'pencil'), { label: 'Règle des voyageurs inconnus', icon: 'calc', href: '/calculs' }] };
  }
  if (t.startsWith('linge propre nécessaire') || t.includes('retour impossible à temps') || t.startsWith('délai de retour convenu')) {
    return { help: 'Le linge propre manquerait avant son retour possible. Augmente le stock (achat), demande un retour plus rapide, ou puise dans la réserve.',
      actions: [{ label: 'Mettre à jour le stock', icon: 'stock', href: '/stock' }, ...open('Ajuster le retour', 'clock')] };
  }
  if (t.startsWith('retour demandé') && t.includes('manquerait')) {
    return { help: 'La date de retour imposée est plus tardive que le besoin calculé.', actions: open('Revenir au retour automatique', 'undo') };
  }
  if (t.startsWith('retour demandé') && t.includes('avant le délai convenu')) {
    return { help: 'La date de retour imposée est plus tôt que le délai convenu avec la blanchisserie.', actions: open('Ajuster le retour', 'clock') };
  }
  if (t.startsWith('fusion :')) {
    return { help: 'La fusion fait attendre le linge sale plus longtemps que l’attente maximale du lieu.',
      actions: [...(qs && p.mergeId ? [{ label: 'Séparer la fusion', icon: 'split', post: `/ramassage/separer?${qs}&merge=${encodeURIComponent(p.mergeId)}` }] : []), ...open()] };
  }
  if (t.startsWith('stock insuffisant')) {
    return { help: 'Même si tout le linge revient à temps, il n’y en a pas assez pour les arrivées prévues.', actions: [{ label: 'Mettre à jour le stock', icon: 'stock', href: '/stock' }, { label: 'Planning', icon: 'planning', href: '/planning' }] };
  }
  return { help: '', actions: open() };
}

/** Ce que l'utilisateur doit savoir ou faire, tous lieux confondus. */
function actionItems(state, lastRun, acks = new Map()) {
  const { plans, today, config, registry } = state;
  const review = config.general.correctionMode === 'review';
  const out = [];
  const q = (plan, p) => `/ramassage?site=${encodeURIComponent(plan.site.id)}&anchor=${encodeURIComponent(p.anchor ?? '')}`;
  const cap = (w) => `${w.charAt(0).toUpperCase()}${w.slice(1)}`;
  const alert = (siteId, text, extra) => {
    const id = alertId(siteId, text);
    out.push({ tone: 'bad', icon: 'alert', title: cap(text), ackId: id, ackSite: siteId, acked: acks.has(id), ackInfo: acks.get(id), rawText: text, ...extra });
  };
  if (lastRun && !lastRun.ok) {
    out.push({ tone: 'bad', icon: 'alert', title: 'Le dernier passage a échoué', text: /^Brevo/.test(lastRun.error ?? '') ? brevoErrorText(lastRun.error) : lastRun.error,
      help: /HTTP (429|5\d\d)|pas de réponse|connexion impossible/.test(lastRun.error ?? '') ? 'Incident passager du service : rien n’a été perdu, le prochain passage (dans l’heure) renverra ce qui n’est pas parti. Tu peux aussi relancer maintenant.'
        : /brevo/i.test(lastRun.error ?? '') ? 'L’envoi par Brevo a échoué : vérifie la connexion depuis les Réglages.' : 'Relance un passage ; si l’erreur persiste, consulte le journal du module dans Home Assistant.',
      actions: [{ label: 'Relancer un passage', icon: 'play', post: '/actions/run' }, ...(/brevo/i.test(lastRun.error ?? '') ? [{ label: 'Tester Brevo', icon: 'check', post: '/reglages/brevo/verifier' }] : [])] });
  }
  if (state.lodgifyStale) out.push({ tone: 'warn', icon: 'alert', title: 'Lodgify refuse pour l’instant', text: 'Affichage des dernières données connues.' });
  for (const plan of plans) {
    const { site } = plan;
    const tag = plans.length > 1 ? ` · ${site.name}` : '';
    if (!site.laundry.to.length && plan.pickups.length) out.push({ tone: 'bad', icon: 'alert', title: `Aucune adresse de blanchisserie${tag}`, text: 'Rien ne peut être envoyé.', actions: [{ label: 'Configurer le lieu', icon: 'map', href: '/lieux' }] });
    const { corrections, cancellations } = classifyChanges(plan, registry);
    for (const p of corrections) {
      out.push({ tone: 'warn', icon: 'pencil', title: `Correctif à envoyer : ramassage du ${formatDay(p.date)}${tag}`,
        text: review ? 'En attente de ta validation.' : 'Partira au prochain passage, ou maintenant.', drawer: q(plan, p), send: { site: site.id, anchor: p.anchor, label: 'Envoyer le correctif' } });
    }
    for (const d of cancellations) out.push({ tone: 'bad', icon: 'x', title: `Annulation à envoyer : ramassage du ${formatDay(d)}${tag}`, text: 'Partira au prochain passage.' });
    for (const p of plan.pickups.filter((x) => !x.announced && !x.skipped && x.departures.length && x.notifyBy <= today)) {
      out.push({ tone: 'warn', icon: 'clock', title: `Annonce à envoyer : ramassage du ${formatDay(p.date)}${tag}`,
        text: `${depCount(p)}part au prochain passage entre ${config.general.sendFrom} h et ${config.general.sendUntil} h, ou maintenant.`, drawer: q(plan, p), send: { site: site.id, anchor: p.anchor, label: 'Envoyer maintenant' } });
    }
    const seen = new Set();
    for (const p of plan.pickups) {
      for (const w of p.warnings) {
        if (seen.has(w)) continue;
        seen.add(w);
        const r = remedies(w, { plan, p });
        const why = isNeedWarning(w) ? needLines(p, { multi: plan.multi }) : [];
        alert(site.id, w, { text: `Ramassage du ${formatDay(p.date)}${tag}`, help: r.help, actions: r.actions, why });
      }
    }
    for (const sh of plan.shortages) {
      const r = remedies(sh, { plan });
      alert(site.id, sh, { text: `Stock${tag}`, help: r.help, actions: r.actions });
    }
    for (const c of (site.closures ?? []).filter((x) => x.to >= today && x.from <= addDays(today, 30))) {
      out.push({ tone: 'neutral', icon: 'pause', title: `Blanchisserie indisponible du ${formatDay(c.from)} au ${formatDay(c.to)}${tag}`, text: c.label || 'Ramassages et retours décalés en conséquence.', actions: [{ label: 'Planning', icon: 'planning', href: '/planning' }] });
    }
  }
  const rank = (a) => (a.send ? 0 : a.tone === 'bad' ? 1 : a.tone === 'warn' ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b));
}

function actionButton(a, primary = false) {
  const cls = `btn small${primary ? ' primary' : ''}`;
  if (a.post) return `<form method="post" action="${a.post}"><button class="${cls}">${icon(a.icon, 16)}${esc(a.label)}</button></form>`;
  if (a.drawer) return `<a class="${cls}" href="${a.drawer}" data-drawer>${icon(a.icon, 16)}${esc(a.label)}</a>`;
  return `<a class="${cls}" href="${a.href}"${a.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${icon(a.icon, 16)}${esc(a.label)}${a.external ? ' ↗' : ''}</a>`;
}

function menuItem(a) {
  if (a.post) return `<form method="post" action="${a.post}"><button type="submit">${icon(a.icon, 18)}${esc(a.label)}</button></form>`;
  if (a.drawer) return `<a href="${a.drawer}" data-drawer>${icon(a.icon, 18)}${esc(a.label)}</a>`;
  return `<a href="${a.href}"${a.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${icon(a.icon, 18)}${esc(a.label)}${a.external ? ' ↗' : ''}</a>`;
}

/** Menu « Actions » (feuille en bas d'écran sur téléphone, menu déroulant sur ordinateur). */
function actionMenu(title, help, actions, ack) {
  return `<details class="menu"><summary class="btn small" aria-label="Actions">${icon('dots', 18)}<span>Actions</span></summary>
    <div class="menu-pop" role="menu"><div class="menu-head"><b>${esc(title)}</b>${help ? `<span>${esc(help)}</span>` : ''}</div>
    ${actions.map(menuItem).join('')}${ack ?? ''}</div></details>`;
}

/** Bloc dépliable « Pourquoi cette date ? ». */
function whyHtml(lines, { open = false } = {}) {
  return `<details class="why"${open ? ' open' : ''}><summary>${icon('help', 14)}Pourquoi cette date ?</summary><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>`;
}

function inboxItem(a, tz) {
  const acts = [];
  let ackForm = '';
  let ackMenu = '';
  if (a.ackId) {
    ackForm = a.acked
      ? `<form method="post" action="/alertes/reactiver"><input type="hidden" name="id" value="${a.ackId}"><button class="small ghost">${icon('undo', 16)}Réactiver</button></form>`
      : `<form method="post" action="/alertes/acquitter"><input type="hidden" name="id" value="${a.ackId}"><input type="hidden" name="site" value="${esc(a.ackSite)}"><input type="hidden" name="text" value="${esc(a.rawText)}"><button class="small ghost" title="Ne plus afficher cette alerte ni l’envoyer par mail tant qu’elle ne change pas">${icon('check', 16)}Ignorer</button></form><form method="post" action="/alertes/plus-tard"><input type="hidden" name="id" value="${a.ackId}"><input type="hidden" name="site" value="${esc(a.ackSite)}"><input type="hidden" name="text" value="${esc(a.rawText)}"><button class="small ghost" title="La masquer jusqu’à demain matin">${icon('clock', 16)}Plus tard</button></form>`;
    const later = `<form method="post" action="/alertes/plus-tard"><input type="hidden" name="id" value="${a.ackId}"><input type="hidden" name="site" value="${esc(a.ackSite)}"><input type="hidden" name="text" value="${esc(a.rawText)}"><button type="submit">${icon('clock', 18)}Plus tard<small>la masquer jusqu’à demain matin</small></button></form>`;
    ackMenu = a.acked
      ? `<form method="post" action="/alertes/reactiver"><input type="hidden" name="id" value="${a.ackId}"><button type="submit">${icon('undo', 18)}Réactiver l’alerte</button></form>`
      : `<form method="post" action="/alertes/acquitter"><input type="hidden" name="id" value="${a.ackId}"><input type="hidden" name="site" value="${esc(a.ackSite)}"><input type="hidden" name="text" value="${esc(a.rawText)}"><button type="submit">${icon('check', 18)}Ignorer<small>ne plus l’afficher tant qu’elle ne change pas</small></button></form>${later}`;
  }
  let mobile = '';
  if (a.send) {
    if (a.drawer) acts.push(`<a class="btn small ghost" href="${a.drawer}" data-drawer>Détail</a>`);
    acts.push(`<form method="post" action="/actions/envoyer?site=${encodeURIComponent(a.send.site)}&anchor=${encodeURIComponent(a.send.anchor)}" data-confirm="Envoyer ce mail à la blanchisserie maintenant ?"><button class="small primary">${icon('send', 16)}${esc(a.send.label)}</button></form>`);
    mobile = acts.join('');
  } else {
    (a.actions ?? []).forEach((x, i) => acts.push(actionButton(x, i === 0 && a.tone === 'bad' && !a.acked)));
    if (ackForm) acts.push(ackForm);
    const list = a.acked ? [] : (a.actions ?? []);
    mobile = list.length || ackMenu ? actionMenu(a.title, a.acked ? '' : a.help, list, ackMenu) : '';
  }
  return `<div class="item${a.acked ? ' acked' : ''}">
    <span class="ico t-${a.acked ? 'neutral' : a.tone}">${icon(a.acked ? 'check' : a.icon, 18)}</span>
    <div class="txt"><b>${esc(a.title)}</b>${a.text ? `<span>${esc(a.text)}</span>` : ''}
      ${a.why?.length ? whyHtml(a.why) : ''}
      ${a.help && !a.acked ? `<span class="help only-desktop">${esc(a.help)}</span>` : ''}
      ${a.acked && a.ackInfo ? `<span>${a.ackInfo.until ? `Reportée à demain (${esc(dt(a.ackInfo.at, tz))})` : `Ignorée le ${esc(dt(a.ackInfo.at, tz))}`}${a.ackInfo.by ? ` par ${esc(a.ackInfo.by)}` : ''}</span>` : ''}</div>
    ${acts.length ? `<div class="row acts only-desktop">${acts.join('')}</div>` : ''}
    ${mobile ? `<div class="acts-m only-mobile">${mobile}</div>` : ''}</div>`;
}

function inboxHtml(items, tz, { limit = 0 } = {}) {
  const open = items.filter((a) => !a.acked);
  const acked = items.filter((a) => a.acked);
  const shown = limit ? open.slice(0, limit) : open;
  const rest = limit ? open.slice(limit) : [];
  const main = open.length
    ? `<div class="card flat inbox">${shown.map((a) => inboxItem(a, tz)).join('')}</div>${rest.length ? `<details class="ag-quiet"><summary>${icon('arrow', 14)} ${rest.length} autre${rest.length > 1 ? 's' : ''} à traiter</summary><div class="card flat inbox">${rest.map((a) => inboxItem(a, tz)).join('')}</div></details>` : ''}`
    : `<div class="card t-ok row">${icon('check', 20)}<b>Rien à faire : tout est à jour.</b></div>`;
  return main + (acked.length ? `<details><summary>Alertes ignorées ou reportées (${acked.length})</summary><div class="card flat inbox" style="margin-top:10px">${acked.map((a) => inboxItem(a, tz)).join('')}</div></details>` : '');
}

export function pickupRow(plan, p, state, { pending = false } = {}) {
  const { today } = state;
  const href = `/ramassage?site=${encodeURIComponent(plan.site.id)}&anchor=${encodeURIComponent(p.anchor ?? '')}`;
  const back = p.returnBy ? `retour avant le ${formatDay(p.returnBy)}` : p.returnMode === 'none' ? 'pas de date de retour' : 'retour sans urgence';
  const deps = [...new Set(p.departures.map((s) => (plan.multi ? s.propertyName : formatDay(s.departure))))].join(', ');
  const tags = [pickupChip(p, today, { pending })];
  if (p.mergeId) tags.push(chip('neutral', 'merge', 'Fusionné'));
  const o = p.override;
  if (o && ((o.items && Object.keys(o.items).length) || (o.returnMode && o.returnMode !== 'auto') || o.mailNote || o.mailText)) tags.push(chip('neutral', 'pencil', 'Ajusté'));
  if (p.skipped && p.announced) tags.push(chip('neutral', 'hand', 'Manuel'));
  const inner = `${dateBox(p.date, today)}
    <div class="grow"><div class="row"><b>${plans1(state) ? '' : `${esc(plan.site.name)} · `}Ramassage${p.departures?.length ? ` · ${depCount(p).slice(0, -3)}` : ''}</b>${tags.join('')}</div>
      <div class="meta">${p.departures.length ? `${plan.multi ? 'Logements' : 'Départs'} : ${esc(deps)} · ${esc(back)}` : 'Toutes les réservations ont été annulées'}</div>
      ${p.warnings.length ? `<div class="warnline">${icon('alert', 14)}${esc(p.warnings[0])}${p.warnings.length > 1 ? ` (+${p.warnings.length - 1})` : ''}</div>` : ''}</div>
    <span class="go mut">${icon('arrow', 18)}</span>`;
  return p.anchor ? `<a class="pk" href="${href}" data-drawer>${inner}</a>` : `<div class="pk">${inner}</div>`;
}
const plans1 = (state) => state.plans.length <= 1;

function awaitingHtml(state) {
  const list = state.plans.flatMap((plan) => (plan.awaiting ?? []).map((r) => ({ plan, r }))).sort((a, b) => a.r.expectedReturn.localeCompare(b.r.expectedReturn));
  if (!list.length) return '';
  return `<h2 style="margin-top:22px">Retours attendus</h2><div class="card flat plist">${list.map(({ plan, r }) => `<a class="pk" href="${returnHref(plan.site.id, r.date)}" data-drawer>
    ${dateBox(r.expectedReturn, state.today)}<div class="grow"><div class="row"><b>${plans1(state) ? '' : `${esc(plan.site.name)} · `}Lot du ${esc(formatDay(r.date))}</b>${r.returnDelayTo ? chip('warn', 'clock', 'Reporté') : chip('info', 'undo', 'Attendu')}</div>
    <div class="meta">Linge du ramassage du ${esc(formatDay(r.date))}${r.returnBy ? ` · retour demandé avant le ${esc(formatDay(r.returnBy))}` : ''} · touche pour le marquer revenu ou le reporter</div></div>
    <span class="go mut">${icon('arrow', 18)}</span></a>`).join('')}</div>`;
}

/** Aujourd'hui : ménages des 7 prochains jours (intervenant, arrivée le même jour, état du SMS). */
function cleaningHtml(state, staffCount) {
  const end = addDays(state.today, 7);
  const list = (state.cleaningRots ?? []).filter((r) => r.date <= end);
  if (!list.length && !staffCount) return '';
  const multi = state.plans.length > 1;
  const rows = list.map((r) => `<a class="pk" href="/menage">
    ${dateBox(r.date, state.today)}<div class="grow"><div class="row"><b>${esc(r.label)}${multi && r.siteName !== r.label ? ` · ${esc(r.siteName)}` : ''}</b>${r.covered ? chip(rotTone(r), 'broom', r.staffName, r.warning || '') : chip('bad', 'alert', 'personne')}${r.priority ? chip('warn', 'clock', `arrivée ${r.next.arriveTime}`, 'Arrivée le jour du départ', 'même jour') : ''}${(state.manualSms ?? []).some((m) => m.rotationKey === r.key) ? chip('info', 'send', 'SMS manuel envoyé', '', 'SMS manuel') : ''}${r.staffId && r.sms && r.sms.short !== 'off' ? chip(r.sms.tone, r.sms.tone === 'ok' ? 'check' : r.sms.tone === 'bad' ? 'alert' : 'send', `SMS ${r.sms.label}`, '', r.sms.short) : ''}</div>
    <div class="meta">Départ ${esc(r.departTime)}${r.next ? (r.next.sameDay ? ` · arrivée ${esc(r.next.arriveTime)} · ${r.next.guests} pers.` : ` · arrivée suivante le ${esc(formatDay(r.next.arrival))} · ${r.next.guests} pers.`) : ' · pas d’arrivée prévue'}</div></div>
    <span class="go mut">${icon('arrow', 18)}</span></a>`).join('');
  return `<div class="row between" style="margin-top:22px"><h2 style="margin:0">Ménages · 7 jours</h2><a class="btn small ghost" href="/menage">${icon('broom', 16)}Ménage</a></div>
    <div class="card flat plist" style="margin-top:10px">${rows || '<div class="pk"><span></span><span class="mut">Aucun départ dans les 7 jours.</span></div>'}</div>`;
}

/** Alertes de stock (jours de franchissement de la réserve) sur l'horizon, tous lieux. */
/** « 2 départs · » : taille d'un lot sans estimer de pièces. */
function depCount(p) {
  const n = p?.departures?.length ?? 0;
  return n ? `${n} départ${n > 1 ? 's' : ''} · ` : '';
}

/** Ligne « annonce blanchisserie » d'un jour : envoyée, prévue, à faire à la main, ou aucune. */
function announceLine(state, d) {
  const { today, plans } = state;
  const tz = state.tz || 'Europe/Paris';
  const dayOf = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: tz });
  const multi = plans.length > 1;
  const parts = [];
  for (const plan of plans) {
    const sid = plan.site.id;
    const tag = multi ? ` · ${plan.site.name}` : '';
    for (const p of plan.pickups.filter((x) => x.anchor && x.departures.length)) {
      const reg = state.registry?.get(`${sid}:${p.date}`);
      const href = `/ramassage?site=${encodeURIComponent(sid)}&anchor=${encodeURIComponent(p.anchor)}&back=%2F`;
      const link = (t) => `<a href="${href}" data-drawer>${esc(t)}</a>`;
      if (reg?.notifiedAt && dayOf(reg.notifiedAt) === d) {
        parts.push({ tone: 'ok', ic: 'check', html: `Annonce envoyée à ${esc(new Date(reg.notifiedAt).toLocaleTimeString('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }))} · ${link(`ramassage du ${formatDay(p.date)}`)}${esc(tag)}` });
      } else if (!p.announced && (p.notifyBy === d || (d === today && p.notifyBy < today))) {
        const manual = p.skipped || !plan.site.laundry.to.length;
        parts.push({ tone: manual ? 'warn' : 'info', ic: manual ? 'hand' : 'send',
          html: `${manual ? 'Annonce à faire à la main' : d === today ? 'Annonce prévue aujourd’hui (envoi automatique)' : 'Annonce prévue (envoi automatique)'} · ${link(`ramassage du ${formatDay(p.date)}`)}${esc(tag)}` });
      }
    }
  }
  if (!parts.length) return `<div class="ag-ann mut">${icon('send', 14)}<span>Pas d’annonce blanchisserie</span></div>`;
  return parts.map((x) => `<div class="ag-ann t-${x.tone}">${icon(x.ic, 14)}<span>${x.html}</span></div>`).join('');
}

function stockAlertsOf(state, horizon = 14) {
  const labels = Object.fromEntries(state.config.items.map((i) => [i.key, i.label]));
  return state.plans.flatMap((plan) => dailyProjection(plan, state.today, horizon, labels)
    .flatMap((d) => d.alerts.map((a) => ({ date: d.date, level: a.level, text: a.text, pickup: Boolean(a.pickup), site: state.plans.length > 1 ? plan.site.name : '' }))));
}

function minProjection(state, horizon = 14) {
  // Article le plus tendu sur la période : plus faible marge au-dessus de la réserve
  const labels = Object.fromEntries(state.config.items.map((i) => [i.key, i.label]));
  let worst = null;
  for (const plan of state.plans) {
    const days = dailyProjection(plan, state.today, horizon, labels);
    for (const i of state.config.items) {
      const values = days.map((d) => d.clean[i.key] ?? 0);
      const reserve = plan.stockNow.reserve[i.key] ?? 0;
      const min = Math.min(...values);
      const margin = min - reserve;
      if (!worst || margin < worst.margin) worst = { margin, min, reserve, label: i.label, site: plan.site.name, values, date: days[values.indexOf(min)]?.date };
    }
  }
  return worst;
}

async function pageState(env, ctx) {
  const [stateOrErr, lastRun, log, acks] = await Promise.all([
    loadState(env).catch((err) => ({ error: err })),
    env.STATE.get(LAST_RUN_KEY, 'json'),
    loadLog(env, 1).catch(() => []),
    loadAcks(env).catch(() => new Map()),
  ]);
  if (stateOrErr.error) {
    return page(ctx, 'Aujourd’hui', `<div class="head"><h1>Aujourd’hui</h1>${refreshButton('/')}</div><div class="card t-bad">${esc(lodgifyErrorText(stateOrErr.error.message))}</div>`);
  }
  const state = stateOrErr;
  const { plans, tz, config, today, registry } = state;
  if (!config.sites.length) {
    return page(ctx, 'Bienvenue', `<div class="head"><div><h1>Bienvenue</h1><p class="sub">Quatre étapes pour démarrer.</p></div></div>
      <div class="card flat inbox">${[
    ['sliders', 'Expéditeur des mails', 'Adresse d’expédition authentifiée chez Brevo, destinataires des alertes.', '/reglages'],
    ['map', 'Un lieu et sa blanchisserie', 'Une adresse, une blanchisserie, un stock de linge.', '/lieux'],
    ['home', 'Tes logements Lodgify', 'Rattache-les au lieu et indique leurs lits.', '/logements'],
    ['stock', 'Le stock de linge', 'Quantités totales par article.', '/stock'],
  ].map(([ic, t, d, h], i) => `<div class="item"><span class="ico t-info">${icon(ic)}</span><div class="txt"><b>${i + 1}. ${t}</b><span>${d}</span></div><a class="btn small" href="${h}">Ouvrir</a></div>`).join('')}</div>`);
  }
  const items = actionItems(state, lastRun, acks);
  // Ménage : rotations sans intervenant dans l'horizon d'alerte
  let cleaningStaff = 0;
  try {
    const cv = await cleaningView(env, state);
    state.cleaningRots = cv.rotations;
    cleaningStaff = cv.staff.length;
    state.manualSms = await loadManualSms(env, addDays(today, -60)).catch(() => []);
    const lim = addDays(today, config.cleaning.alertDays);
    const unc = cv.rotations.filter((r) => !r.covered && r.date <= lim);
    if (unc.length && (cv.staff.length || config.cleaning.mode !== 'off')) {
      items.unshift({ tone: 'bad', icon: 'broom', title: `Ménage : ${unc.length} rotation${unc.length > 1 ? 's' : ''} sans intervenant`,
        text: `prochaine : ${formatDay(unc[0].date)} · ${unc[0].label}${unc.length > 1 ? ` (et ${unc.length - 1} autre${unc.length > 2 ? 's' : ''})` : ''}`,
        actions: [{ label: 'Ménage', icon: 'broom', href: '/menage' }] });
    }
  } catch { /* module ménage indisponible : rien à afficher */ }
  // Envois récents (7 jours) que Brevo n'a pas pu remettre
  const since = Date.now() - 7 * 86400e3;
  for (const e of (await loadLog(env, 30)).filter((x) => new Date(x.at) >= since && (x.failed || x.status?.tone === 'bad'))) {
    const what = e.channel === 'sms' ? 'SMS' : 'Mail';
    items.unshift({ tone: 'bad', icon: 'alert', title: `${what} non remis : ${e.failed ? 'envoi refusé' : e.status.label.toLowerCase()}`,
      text: `${e.subject} · ${(e.to || []).join(', ')} · ${dt(e.at, tz)}`, help: 'Vérifie l’adresse ou le numéro, puis renvoie depuis le détail du ramassage.',
      actions: e.messageId ? [{ label: 'Suivi', icon: 'clock', drawer: `/journal/suivi?k=${encodeURIComponent(e.key)}` }] : [{ label: 'Journal', icon: 'list', href: '/journal' }] });
  }
  const openItems = items.filter((a) => !a.acked);
  state.pendingSet = new Set(plans.flatMap((pl) => classifyChanges(pl, registry).corrections.map((p) => `${pl.site.id}:${p.date}`)));
  state.lotNotes = await loadNotes(env).catch(() => ({}));
  state.manualSms = state.manualSms ?? await loadManualSms(env, addDays(today, -60)).catch(() => []);
  state.stockAlerts = stockAlertsOf(state, 14);
  const urgent = openItems.filter((a) => a.tone !== 'neutral');
  const tomorrow = addDays(today, 1);
  // Prochaine étape : premier événement à venir (aujourd'hui, puis les jours suivants)
  let nextEv = null;
  for (let i = 0; i < 14 && !nextEv; i += 1) {
    const d = addDays(today, i);
    const ev = agendaEvents(state, d, { back: '/' }).events.find((e) => !e.past);
    if (ev) nextEv = { ev, when: `${i === 0 ? 'aujourd’hui' : i === 1 ? 'demain' : formatDay(d)}${ev.time ? ` ${ev.time}` : ''}` };
  }
  const notices = openItems.filter((a) => a.tone === 'neutral');
  const others = urgent.slice(1);
  const acked = items.filter((a) => a.acked);
  const hero = urgent.length
    ? `<section class="hero"><div class="hero-l">${icon('alert', 14)}À traiter maintenant${urgent.length > 1 ? ` <span class="mut">· 1 sur ${urgent.length}</span>` : ''}</div><div class="card flat inbox">${inboxItem(urgent[0], tz)}</div></section>`
    : nextEv
      ? `<section class="hero"><div class="hero-l">${icon('clock', 14)}Prochaine étape · ${esc(nextEv.when)}</div><div class="card hero-c">
          <div class="row" style="gap:12px;align-items:flex-start;flex-wrap:nowrap"><span class="ag-ico t-${nextEv.ev.tone ?? 'neutral'}">${icon(nextEv.ev.icon, 18)}</span>
          <div class="grow"><b class="hero-t">${esc(nextEv.ev.title)}</b>${nextEv.ev.sub ? `<div class="mut">${esc(nextEv.ev.sub)}</div>` : ''}${nextEv.ev.status ? `<div class="row" style="gap:6px;margin-top:6px">${nextEv.ev.status}</div>` : ''}</div></div>
          ${alertsFold(nextEv.ev.alerts)}
          <div class="hero-a">${agendaPrimary(nextEv.ev.primary)}${nextEv.ev.href ? `<a class="btn small ghost" href="${nextEv.ev.href}"${nextEv.ev.drawer ? ' data-drawer' : ''}>Détail</a>` : ''}${agendaMenu(nextEv.ev.title, nextEv.ev.more ?? [])}</div></div></section>`
      : `<section class="hero"><div class="card hero-c mut">${icon('check', 18)} Rien de prévu dans les 14 prochains jours.</div></section>`;
  const status = urgent.length
    ? `<a class="chip t-warn" href="#a-traiter">${icon('alert', 14)}${urgent.length} à traiter</a>`
    : `<span class="chip t-ok">${icon('check', 14)}rien d’urgent</span>`;
  const dayBlock = (d, label) => {
    const html = agendaDay(state, d, { back: '/' });
    return `<section class="ag-day"><h2 class="ag-h${d === today ? ' today' : ''}">${label}${d === today ? '' : ` · ${esc(formatDay(d))}`}</h2>${announceLine(state, d)}${html ? `<div class="ag-list">${html}</div>` : '<p class="ag-empty">Rien de prévu.</p>'}</section>`;
  };
  // Résumé des 5 jours suivants
  const week = { menage: 0, ramassage: 0, retour: 0 };
  for (let i = 2; i <= 7; i += 1) {
    const d = addDays(today, i);
    week.menage += (state.cleaningRots ?? []).filter((r) => r.date === d).length;
    for (const pl of plans) {
      week.ramassage += pl.pickups.filter((p) => p.date === d && p.departures.length).length;
      week.retour += (pl.awaiting ?? []).filter((r) => r.expectedReturn === d).length;
    }
  }
  const worst = minProjection(state);
  const atLaundry = plans.flatMap((pl) => pl.awaiting ?? []);
  const lastMail = log[0];
  const headMenu = `<details class="menu"><summary class="btn ghost" aria-label="Plus d’actions">${icon('dots', 18)}</summary><div class="menu-pop" role="menu">
      <div class="menu-head"><b>Aujourd’hui</b><span>Données Lodgify de ${esc(dt(state.lodgifyAt, tz))}${state.lodgifyStale ? ' (anciennes)' : ''}${lastRun ? ` · dernier passage ${esc(dt(lastRun.at, tz))}${lastRun.ok ? '' : ' (échec)'}` : ''} · dernier e-mail ${lastMail ? esc(dt(lastMail.at, tz)) : 'aucun'}</span></div>
      <form method="post" action="/actions/run"><button type="submit">${icon('play', 18)}Lancer un passage maintenant</button></form>
      <a href="/sms?retour=%2F">${icon('send', 18)}Envoyer un SMS…</a><a href="/planning">${icon('planning', 18)}Planning</a></div></details>`;
  const low = worst && worst.min < worst.reserve;
  const body = `
  <div class="head"><div><h1>Aujourd’hui</h1><p class="sub row" style="gap:8px">${esc(formatDay(today))} ${status}</p></div>
    <div class="row">${refreshButton('/', state.lodgifyAt, tz)}${headMenu}</div></div>
  ${notices.map((a) => `<a class="notice" href="${esc(a.actions?.[0]?.href ?? '/planning')}">${icon(a.icon, 16)}<span><b>${esc(a.title)}</b>${a.text ? ` <span class="mut">· ${esc(a.text)}</span>` : ''}</span></a>`).join('')}
  <div id="a-traiter">${hero}
  ${others.length ? `<details class="ag-quiet hero-more"><summary>${icon('arrow', 14)} ${others.length} autre${others.length > 1 ? 's' : ''} à traiter</summary><div class="card flat inbox">${others.map((a) => inboxItem(a, tz)).join('')}</div></details>` : ''}</div>
  <div class="feed" style="margin-top:22px">${dayBlock(today, 'Aujourd’hui')}${dayBlock(tomorrow, 'Demain')}</div>
  <div class="brief">
    <a class="chip t-neutral" href="/planning" title="Cette semaine">${icon('planning', 14)}${[`${week.menage} ménage${week.menage > 1 ? 's' : ''}`, `${week.ramassage} ramassage${week.ramassage > 1 ? 's' : ''}`, `${week.retour} retour${week.retour > 1 ? 's' : ''}`].join(' · ')} cette semaine</a>
    ${worst ? `<a class="chip t-${low ? 'bad' : worst.margin <= 0 ? 'warn' : 'neutral'}" href="/stock" title="Stock le plus bas sur 14 jours">${icon('stock', 14)}stock min : ${esc(stockPhrase(worst.min, worst.label, worst.reserve))}${worst.date ? `, ${esc(formatDay(worst.date))}` : ''}${plans.length > 1 ? ` · ${esc(worst.site)}` : ''}</a>` : ''}
    <a class="chip t-neutral" href="/stock?vue=lots" title="Linge chez la blanchisserie">${icon('truck', 14)}${atLaundry.length ? `${atLaundry.length} lot${atLaundry.length > 1 ? 's' : ''} à la blanchisserie` : 'aucun lot à la blanchisserie'}</a>
  </div>
  ${acked.length ? `<details class="ag-quiet" style="margin-top:12px"><summary>Alertes ignorées ou reportées (${acked.length})</summary><div class="card flat inbox">${acked.map((a) => inboxItem(a, tz)).join('')}</div></details>` : ''}`;
  return page(ctx, 'Aujourd’hui', body, { counts: { '/': openItems.filter((a) => a.tone !== 'neutral').length } });
}

// --- Stock -------------------------------------------------------------------------

/** Onglet Linge : stock, lots (blanchisserie) et statistiques. */
function lingeTabs(view) {
  const tab = (v, label, ic) => `<a href="/stock${v === 'stock' ? '' : `?vue=${v}`}" class="${view === v ? 'on' : ''}"${view === v ? ' aria-current="page"' : ''}>${icon(ic, 16)}${label}</a>`;
  return `<div class="row" style="margin-bottom:12px"><div class="seg">${tab('stock', 'Stock', 'stock')}${tab('lots', 'Lots', 'truck')}${tab('stats', 'Statistiques', 'chart')}</div></div>`;
}

async function pageLinge(env, ctx) {
  const vue = ctx.url.searchParams.get('vue');
  if (vue === 'lots') return pageLots(env, ctx);
  if (vue === 'stats') return pageLotStats(env, ctx);
  return pageStock(env, ctx);
}

async function pageLots(env, ctx) {
  const state = await loadState(env).catch((err) => ({ error: err }));
  const head = `<div class="head"><div><h1>Linge</h1><p class="sub">Lots enlevés ou prévus pour la blanchisserie.</p></div>${refreshButton('/stock?vue=lots')}</div>${lingeTabs('lots')}`;
  if (state.error) return page(ctx, 'Linge', `${head}<div class="card t-bad">${esc(lodgifyErrorText(state.error.message))}</div>`);
  const { plans, registry, today, config } = state;
  await archiveLots(env, state).catch(() => {});
  const pendingSet = new Set(plans.flatMap((pl) => classifyChanges(pl, registry).corrections.map((p) => `${pl.site.id}:${p.date}`)));
  const [notes, washes] = await Promise.all([loadNotes(env).catch(() => ({})), loadWashes(env).catch(() => ({}))]);
  const html = lotsHtml(state, plans, today, addDays(today, 60), pendingSet, config.items, { notes, washes, back: '/stock?vue=lots', doneDays: 60 });
  return page(ctx, 'Linge', `${head}${html}
    <p class="mut small">Un lot à la blanchisserie est compté comme revenu à sa date prévue, sauf si tu indiques « Pas reçu… ». Quand la blanchisserie te dit qu’elle a déposé, « Reçu aujourd’hui » ou « Reçu un autre jour… » enregistre la vraie date, qui sert aux statistiques.</p>`);
}

async function pageLotStats(env, ctx) {
  const state = await loadState(env).catch(() => null);
  const config = state?.config ?? await loadConfig(env);
  const today = state?.today ?? todayIn(env.TZ || 'Europe/Paris');
  if (state) await archiveLots(env, state).catch(() => {});
  const [archive, washes, invoices] = await Promise.all([loadArchive(env), loadWashes(env).catch(() => ({})), loadInvoices(env).catch(() => ({}))]);
  const head = `<div class="head"><div><h1>Linge</h1><p class="sub">Enlèvements, durée de traitement et coûts de la blanchisserie.</p></div></div>${lingeTabs('stats')}`;
  const blocks = config.sites.map((site) => {
    const st = lotStats(archive, { today, siteId: site.id });
    const costs = costHtml(site, washStats(archive, washes, invoices, { today, siteId: site.id, basis: site.billingBasis }), today);
    if (!st.total) return `${config.sites.length > 1 ? `<h2>${esc(site.name)}</h2>` : ''}<div class="card mut">Pas encore de lot enlevé à analyser.</div>`;
    const f1 = (x) => (x == null ? '—' : `${Math.round(x * 10) / 10} j`.replace('.', ','));
    const kpi = (label, value, sub = '') => `<div class="kpi"><span>${esc(label)}</span><b>${value}</b>${sub ? `<small class="mut">${sub}</small>` : ''}</div>`;
    const months = st.perMonth;
    const maxC = Math.max(1, ...months.map((m) => m.count));
    const MON = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    const ml = (m) => `${MON[Number(m.slice(5)) - 1]}${m.slice(5) === '01' ? ` ${m.slice(2, 4)}` : ''}`;
    const W = 28;
    const H = 90;
    const bars = months.map((m, i) => {
      const h = Math.round((m.count / maxC) * (H - 18));
      return `<g><title>${esc(ml(m.month))} : ${m.count} enlèvement(s)${m.mean != null ? `, ${f1(m.mean)} en moyenne` : ''}</title><rect x="${i * W + 4}" y="${H - 14 - h}" width="${W - 8}" height="${h}" rx="3" class="bar"/>
        ${m.count ? `<text x="${i * W + W / 2}" y="${H - 17 - h}" text-anchor="middle" class="bl">${m.count}</text>` : ''}<text x="${i * W + W / 2}" y="${H - 2}" text-anchor="middle" class="bx">${esc(ml(m.month))}</text></g>`;
    }).join('');
    const rows = [...months].reverse().filter((m) => m.count).map((m) => `<tr><td>${esc(ml(m.month))} ${m.month.slice(0, 4)}</td><td class="n">${m.count}</td><td class="n">${m.returned}</td><td class="n">${f1(m.mean)}</td><td class="n">${f1(m.median)}</td><td class="n">${m.confirmed ? `${f1(m.confirmedMean)} <span class="mut small">(${m.confirmed})</span>` : '—'}</td><td class="n">${m.late || '—'}</td></tr>`).join('');
    return `${config.sites.length > 1 ? `<h2>${esc(site.name)}</h2>` : ''}
      <div class="grid kpis">${kpi('Enlèvements (12 mois)', String(months.reduce((a, m) => a + m.count, 0)), `ce mois-ci : ${months.at(-1).count}`)}
        ${kpi('Durée de traitement', f1(st.mean), `médiane ${f1(st.median)} · de ${st.min ?? '—'} à ${st.max ?? '—'} j`)}
        ${kpi('Retours confirmés', st.confirmed ? f1(st.confirmedMean) : '—', `${st.confirmed} lot(s) indiqués à la main`)}
        ${kpi('Dans les délais', st.onTime == null ? '—' : `${Math.round(st.onTime * 100)} %`, st.withLimit ? `${st.withLimit} lot(s) avec date limite` : 'aucune date limite')}</div>
      <div class="card"><h3 style="margin-top:0">Enlèvements par mois</h3><svg class="lotbars" viewBox="0 0 ${months.length * W} ${H}" role="img" aria-label="Enlèvements par mois">${bars}</svg></div>
      ${fold('Détail par mois', 'enlèvements, revenus, durées, retards', `<div class="scroll"><table><tr><th>Mois</th><th class="n">Enlèvements</th><th class="n">Revenus</th><th class="n">Durée moy.</th><th class="n">Médiane</th><th class="n">Confirmés</th><th class="n">En retard</th></tr>${rows}</table></div>`)}
      ${costs}
      <p class="mut small">Durée : jours calendaires entre l’enlèvement et le retour. Un lot non confirmé compte pour sa date de retour prévue (acceptée d’office) ; la colonne Confirmés ne retient que les retours indiqués à la main. Données depuis le ${esc(formatDay(st.first))} (l’historique commence avec cette version, plus les lots encore en mémoire).</p>`;
  }).join('');
  return page(ctx, 'Linge', `${head}${blocks}<style>.grid.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:12px}.grid.kpis .kpi{margin:0}.lotbars{width:100%;height:auto;max-height:180px}.lotbars .bar{fill:var(--ll-accent,#0b6bcb)}.lotbars .bl{font-size:10px;font-weight:600;fill:var(--ll-fg,currentColor)}.lotbars .bx{font-size:8px;fill:var(--ll-muted,#888)}.inv-m{padding:10px 0;border-top:1px solid var(--ll-line)}.inv-m:first-child{border-top:0;padding-top:0}.inv-m .n{text-align:right}.inv-f{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:8px 0 0}.inv-f label{margin:0;font-size:13px}.inv-f input{width:100px;text-align:right;padding:6px 8px}.inv-f button{padding:6px 10px}.inv-g{margin-left:auto;font-size:13px}</style>`);
}

/** Coûts de la blanchisserie : lessives saisies, coût par lot, rapprochement avec la facture. */
function costHtml(site, ws, today) {
  const MON = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const ml = (m) => `${MON[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
  const kpi = (label, value, sub = '') => `<div class="kpi"><span>${esc(label)}</span><b>${value}</b>${sub ? `<small class="mut">${sub}</small>` : ''}</div>`;
  const noPrice = !(site.services ?? []).some((x) => x.price > 0);
  const f1 = (x) => (Math.round(x * 10) / 10).toString().replace('.', ',');
  const months = ws.perMonth.filter((m) => m.lots || m.missing.length || m.invoice || m.month === today.slice(0, 7)).reverse();
  const gapTxt = (m) => {
    if (m.gap == null) return '<span class="mut">écart : saisis la facture</span>';
    if (Math.abs(m.gap) < 0.01) return `<span style="color:var(--t-ok-fg)">${icon('check', 14)} conforme</span>`;
    return `<b style="color:var(--t-bad-fg)">écart ${m.gap > 0 ? '+' : ''}${eur(m.gap)}</b>`;
  };
  const rows = months.map((m) => `<div class="inv-m"><div class="row between"><span><b>${esc(ml(m.month))}</b><br><span class="mut small">${m.lots} lot${m.lots > 1 ? 's' : ''} · ${m.washes} lessive${m.washes > 1 ? 's' : ''}${m.missing.length ? ` · <span style="color:var(--t-warn-fg)">${m.missing.length} sans saisie</span>` : ''}</span></span><span class="n"><span class="mut small">calculé</span><br><b>${eur(m.cost)}</b></span></div>
    <form method="post" action="/stock/facture?site=${encodeURIComponent(site.id)}&mois=${m.month}" class="inv-f"><label for="inv-${esc(site.id)}-${m.month}">Facturé</label><input id="inv-${esc(site.id)}-${m.month}" name="amount" value="${m.invoice ? esc(String(m.invoice.amount).replace('.', ',')) : ''}" inputmode="decimal" placeholder="montant €"><button class="small" aria-label="Enregistrer la facture">${icon('check', 14)}</button><span class="inv-g">${gapTxt(m)}</span></form></div>`).join('');
  const svc = ws.services.length ? fold('Par prestation', `${ws.services.length} prestation${ws.services.length > 1 ? 's' : ''} sur 12 mois`, `<div class="scroll"><table><tr><th>Prestation</th><th class="n">Lessives</th><th class="n">Montant</th></tr>${ws.services.map((x) => `<tr><td>${esc(x.label)}</td><td class="n">${x.qty}</td><td class="n">${eur(x.total)}</td></tr>`).join('')}</table></div>`) : '';
  return `<h3 style="margin:18px 0 8px">Coûts de la blanchisserie</h3>
    ${noPrice ? `<div class="ag-ann t-info">${icon('calc', 14)}<span>Renseigne les prix des prestations dans <a href="/lieux#tarifs-${esc(site.id)}">Configuration → Lieux</a> pour calculer les coûts.</span></div>` : ''}
    ${ws.missing ? `<div class="ag-ann t-warn">${icon('alert', 14)}<span>${ws.missing} lot${ws.missing > 1 ? 's' : ''} revenu${ws.missing > 1 ? 's' : ''} sans lessives saisies : le contrôle de la facture est incomplet. <a href="/stock?vue=lots">Saisir depuis les lots</a></span></div>` : ''}
    <div class="grid kpis">${kpi('Coût (12 mois)', eur(ws.cost), `${ws.lots} lot${ws.lots > 1 ? 's' : ''} saisi${ws.lots > 1 ? 's' : ''}`)}
      ${kpi('Lessives', String(ws.washes), ws.washesPerLot != null ? `${f1(ws.washesPerLot)} par lot` : '')}
      ${kpi('Coût moyen par lot', eur(ws.perLot))}
      ${kpi('Coût par séjour', eur(ws.perStay), 'séjours dont le linge est parti')}</div>
    ${fold('Contrôle de la facture', 'par mois : calculé d’après les tickets, facturé, écart', `${rows || '<p class="mut">Aucun lot sur la période.</p>'}
      <p class="mut small">Calculé : somme des tickets saisis du mois (${site.billingBasis === 'pickup' ? 'date d’enlèvement du lot' : 'date du ticket'}, réglable dans <a href="/lieux#tarifs-${esc(site.id)}">Configuration → Lieux</a>). Saisis le montant de la facture : l’écart apparaît (positif = facturé en plus). Vide = effacer.</p>`, { open: months.some((m) => m.invoice && Math.abs(m.gap) >= 0.01) })}
    ${svc}`;
}

async function pageStock(env, ctx) {
  const state = await loadState(env).catch(() => null);
  const config = state?.config ?? await loadConfig(env);
  if (!config.sites.length) return page(ctx, 'Linge', '<div class="head"><h1>Linge</h1></div><div class="card mut">Crée d’abord un <a href="/lieux">lieu</a>.</div>');
  const labels = Object.fromEntries(config.items.map((i) => [i.key, i.label]));
  const body = config.sites.map((site) => {
    const plan = state?.plans.find((p) => p.site.id === site.id);
    const s = plan?.stockNow;
    const days60 = plan ? dailyProjection(plan, state.today, 60, labels) : [];
    const days = days60.slice(0, 30);
    const sxId = `sx-${site.id.replace(/[^a-z0-9_-]/gi, '')}`;
    const jour = /^\d{4}-\d{2}-\d{2}$/.test(ctx.url.searchParams.get('jour') ?? '') ? ctx.url.searchParams.get('jour') : null;
    const explorer = plan ? explorerHtml(sxId.slice(3), explorerData(plan, days60, config.items), { day: jour }) : '';
    const props = Object.entries(config.properties).filter(([, p]) => p.enabled && p.siteId === site.id).map(([id, p]) => ({ id, ...p }));
    const reserveAuto = reserveItems(props, config.items, site.reserveSets);
    const rows = config.items.map((i) => {
      let live = '<td colspan="6" class="mut">—</td>';
      if (s) {
        const values = days.map((d) => d.clean[i.key] ?? 0);
        const min = Math.min(...values);
        const minDay = days[values.indexOf(min)];
        const neg = days.find((d) => (d.clean[i.key] ?? 0) < 0);
        const dispo = s.clean[i.key] - s.reserve[i.key];
        const target = outFixTarget(plan, state.today);
        const autoRes = reserveAuto[i.key];
        live = `<td class="n">${stepv(site, i, 'sorti', s.out[i.key], `Linge sorti : ${i.label}`, target ? `Dans les lits, sale ou à la blanchisserie. L’écart est rattaché au ${target.label} et reviendra propre avec lui ; le total ne change pas.` : '', !target)}</td>
          <td class="n">${stepv(site, i, 'propre', s.clean[i.key], `Propre au placard : ${i.label}`, `Compte ce qu’il y a au placard. Le linge sorti (${s.out[i.key]}) ne change pas : le total s’ajuste.`)}</td>
          <td class="n">${stepv(site, i, 'reserve', s.reserve[i.key], `Réserve : ${i.label}`, `${site.reserveOverride?.[i.key] !== undefined ? 'Fixée à la main' : 'Automatique'} (calcul : ${autoRes}, d’après ${site.reserveSets} jeu(x) du plus grand logement).`, false, site.reserveOverride?.[i.key] !== undefined ? autoRes : null)}</td>
          <td class="n ${dispo < 0 ? 'negc' : ''}">${dispo}</td>
          <td class="n ${min < 0 ? 'negc' : min < s.reserve[i.key] ? 'lowc' : ''}">${min}<div class="mut small">${minDay ? esc(formatDay(minDay.date)) : ''}</div></td>
          <td>${neg ? chip('bad', 'alert', `rupture le ${formatDay(neg.date)}`) : chip('ok', 'check', 'aucune')}</td>
          <td style="width:130px" class="spk" data-sx-k="${esc(i.key)}" data-sx-site="${esc(sxId)}" title="Explorer cet article dans le temps">${sparkSvg(values, { reserve: s.reserve[i.key], w: 130 })}</td>`;
      }
      return `<tr><td><b>${esc(i.label)}</b></td><td class="n">${stepv(site, i, 'total', site.stock[i.key] ?? 0, `Total possédé : ${i.label}`, 'Après un achat, une perte ou un inventaire complet.')}</td>${live}</tr>`;
    }).join('');
    // Vue courte : une ligne par article ; le tableau (saisie) et l'explorateur se déplient
    const shortRows = s ? config.items.map((i) => {
      const values = days.map((d) => d.clean[i.key] ?? 0);
      const min = Math.min(...values);
      const minDay = days[values.indexOf(min)];
      const neg = days.find((d) => (d.clean[i.key] ?? 0) < 0);
      const tone = neg ? 'bad' : min < s.reserve[i.key] ? 'warn' : 'ok';
      return { tone, html: `<li class="stk-l"><span class="dot t-${tone}"></span><span><b>${esc(i.label)}</b><br><span class="mut small">${esc(stockPhrase(s.clean[i.key], i.label, s.reserve[i.key]))} au placard · ${s.out[i.key]} sorti${s.out[i.key] > 1 ? 's' : ''}${neg ? ` · <b class="negc">rupture le ${esc(formatDay(neg.date))}</b>` : min < s.reserve[i.key] ? ` · sous la réserve le ${esc(formatDay(minDay.date))}` : ''}</span></span></li>` };
    }) : [];
    const attention = shortRows.filter((r) => r.tone !== 'ok');
    const fine = shortRows.filter((r) => r.tone === 'ok');
    const short = attention.map((r) => r.html).join('')
      + (fine.length ? (attention.length ? `<li class="stk-more"><details><summary>${fine.length} autre${fine.length > 1 ? 's' : ''} article${fine.length > 1 ? 's' : ''} sans souci</summary><ul class="stk-list">${fine.map((r) => r.html).join('')}</ul></details></li>` : fine.map((r) => r.html).join('')) : '');
    const worstN = s ? config.items.filter((i) => days.some((d) => (d.clean[i.key] ?? 0) < (s.reserve[i.key] ?? 0))).length : 0;
    return `<div class="card" style="margin-bottom:0"><div class="row between"><h3 style="margin:0">${esc(site.name)}</h3><span class="mut small">${s ? (worstN ? `${worstN} article${worstN > 1 ? 's' : ''} sous la réserve d’ici 30 j` : 'stock suffisant sur 30 j') : ''}</span></div>${short ? `<ul class="stk-list">${short}</ul>` : ''}</div>
      ${explorer ? fold('Explorer dans le temps', 'graphique jour par jour sur 60 jours', explorer, { id: `fx-${sxId}`, open: Boolean(jour) }) : ''}
      ${fold('Détail et corrections du stock', 'total, sorti, propre, réserve, minimum sur 30 j · touche une valeur pour la corriger', `<div class="card flat" style="margin:0">
      <div class="row between" style="padding:14px 16px 0"><span class="mut small">Touche une valeur pour la corriger : les calculs automatiques continuent à partir d’elle.</span></div>
      <div class="scroll"><table class="stock-t"><tr><th>Article</th><th class="n">Total</th><th class="n">Sorti</th><th class="n">Propre</th><th class="n">Réserve</th><th class="n">Dispo</th><th class="n">Min. 30 j</th><th>Rupture prévue</th><th>Projection 30 j</th></tr>${rows}</table></div>
      </div>`, { id: `fs-${sxId}` })}`;
  }).join('');
  const invs = await loadInventories(env).catch(() => ({}));
  const invLine = config.sites.map((site) => {
    const last = invs[site.id]?.[0];
    const all = invs[site.id] ?? [];
    const hist = all.length ? fold(`Inventaires${config.sites.length > 1 ? ` · ${esc(site.name)}` : ''}`, `${all.length} enregistré${all.length > 1 ? 's' : ''}`, `<ul>${all.map((v) => `<li><b>${esc(dt(v.at, state?.tz ?? 'Europe/Paris'))}</b>${v.by ? ` · ${esc(v.by)}` : ''} · ${v.counted} compté${v.counted > 1 ? 's' : ''}, ${v.diffs} écart${v.diffs > 1 ? 's' : ''}${v.reason ? ` · ${esc(v.reason)}` : ''}${v.lines.some((l) => l.counted !== l.expected) ? `<br><span class="mut small">${v.lines.filter((l) => l.counted !== l.expected).map((l) => `${esc(l.label)} : ${l.expected} → ${l.counted}`).join(' · ')}</span>` : ''}</li>`).join('')}</ul>`) : '';
    return hist + `<div class="ag-ann ${last ? 'mut' : 't-info'}">${icon('check', 14)}<span>${config.sites.length > 1 ? `${esc(site.name)} : ` : ''}${last ? `dernier inventaire le ${esc(dt(last.at, state?.tz ?? 'Europe/Paris'))} (${last.diffs ? `${last.diffs} écart${last.diffs > 1 ? 's' : ''} corrigé${last.diffs > 1 ? 's' : ''}` : 'aucun écart'})` : 'aucun inventaire enregistré'} · <a href="/stock/inventaire?site=${encodeURIComponent(site.id)}">Faire un inventaire</a></span></div>`;
  }).join('');
  return page(ctx, 'Linge', `<div class="head"><div><h1>Linge</h1><p class="sub">Stock calculé d’après les séjours et les lots ; touche une valeur pour la corriger, ou fais un inventaire.</p></div><a class="btn" href="/stock/inventaire?site=${encodeURIComponent(config.sites[0].id)}">${icon('check', 16)}Inventaire</a></div>${lingeTabs('stock')}${invLine}${stepSheet()}
    ${state ? '' : '<div class="card t-warn">Lodgify ne répond pas : colonnes calculées indisponibles.</div>'}${body}
    <p class="mut small">Sorti : dans les lits, sale ou à la blanchisserie. Propre : au placard. Dispo : propre moins la réserve. Min. 30 j et projection : stock propre en fin de journée sur les 30 prochains jours (touche une projection pour l’explorer en grand).</p>
    <style>${EXPLORER_CSS}</style><script>${EXPLORER_JS}</script>`);
}

/** Accueil de la configuration. */
async function pageConfigHub(env, ctx) {
  const config = await loadConfig(env);
  const counts = {
    '/lieux': `${config.sites.length} lieu(x)`,
    '/logements': `${Object.values(config.properties).filter((p) => p.enabled).length} suivi(s)`,
    '/articles': `${config.items.length} article(s)`,
    '/reglages': config.general.correctionMode === 'review' ? 'correctifs à valider' : 'correctifs automatiques',
  };
  return page(ctx, 'Configuration', `<div class="head"><div><h1>Configuration</h1><p class="sub">Tout ce qui se règle une fois, puis de temps en temps.</p></div></div>
    <div class="grid">${CONFIG_NAV.map((c) => `<a class="card" href="${c.href}" style="text-decoration:none;color:inherit;display:flex;gap:12px;align-items:flex-start;margin:0">
      <span class="ico t-info" style="width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none">${icon(c.icon, 20)}</span>
      <span><b>${esc(c.label)}</b>${counts[c.href] ? ` <span class="chip t-neutral">${esc(counts[c.href])}</span>` : ''}<br><span class="mut">${esc(c.desc)}</span></span></a>`).join('')}</div>`);
}

/** Valeur du stock à toucher pour la corriger (ouvre le sélecteur ±). */
function stepv(site, item, field, value, title, hint = '', disabled = false, auto = null) {
  const cfg = { site: site.id, key: item.key, field, value, title, hint, auto };
  return `<button type="button" class="stepv" data-st="${esc(JSON.stringify(cfg))}"${disabled ? ' disabled title="Aucun lot en cours : seul le linge des lits en place est sorti"' : ''}>${value}</button>`;
}

/** Feuille de saisie ± partagée par les valeurs du stock. */
function stepSheet() {
  return `<div class="sheet-bg" id="stepsheet" hidden><form method="post" action="/stock/corriger" class="sheet">
    <h3 class="st-t" style="margin:0 0 4px"></h3><p class="st-h mut small" style="margin:0 0 12px"></p>
    <input type="hidden" name="site"><input type="hidden" name="key"><input type="hidden" name="field">
    <div class="stepper"><button type="button" data-d="-1" aria-label="Moins">−</button><input name="value" type="number" min="0" max="9999" inputmode="numeric" aria-label="Valeur"><button type="button" data-d="1" aria-label="Plus">+</button></div>
    <div class="st-r"><label>Motif (facultatif)</label><input name="reason" placeholder="Achat, perte, inventaire…"></div>
    <div class="actions"><button type="button" class="ghost" data-sheet-close>Annuler</button><button name="auto" value="1" class="ghost" hidden></button><button class="primary">${icon('check', 16)}Valider</button></div>
  </form></div>`;
}

async function postStockFix(env, ctx, form) {
  try {
    const auto = form.get('auto') === '1';
    const r = await correctStock(env, { siteId: String(form.get('site') ?? ''), key: String(form.get('key') ?? ''), field: String(form.get('field') ?? ''), value: auto ? null : String(form.get('value') ?? ''), reason: String(form.get('reason') ?? ''), by: ctx.user });
    return redirect('/stock', r.message);
  } catch (err) {
    return redirect('/stock', err.message, 'err');
  }
}

// --- Inventaire (assistant pas à pas) ---------------------------------------------------

async function pageInventory(env, ctx) {
  const q = ctx.url.searchParams;
  const state = await loadState(env).catch((err) => ({ error: err }));
  if (state.error) return page(ctx, 'Inventaire', `<div class="card t-bad">${esc(lodgifyErrorText(state.error.message))}</div>`);
  const { config } = state;
  const plan = state.plans.find((p) => p.site.id === q.get('site')) ?? state.plans[0];
  if (!plan) return page(ctx, 'Inventaire', '<h1>Inventaire</h1><div class="card mut">Aucun lieu suivi.</div>');
  const site = plan.site;
  const items = config.items;
  const n = items.length;
  const i = Math.max(0, Math.min(n, Number.parseInt(q.get('i'), 10) || 0));
  const counts = Object.fromEntries(items.filter((it) => q.has(`c_${it.key}`)).map((it) => [it.key, Math.max(0, Number.parseInt(q.get(`c_${it.key}`), 10) || 0)]));
  const keep = (except) => Object.entries(counts).filter(([k]) => k !== except).map(([k, v]) => `<input type="hidden" name="c_${esc(k)}" value="${v}">`).join('');
  const qsOf = (extra) => new URLSearchParams({ site: site.id, ...Object.fromEntries(Object.entries(counts).map(([k, v]) => [`c_${k}`, v])), ...extra });
  const bar = `<div class="wz-steps" aria-label="Étape ${Math.min(i + 1, n + 1)} sur ${n + 1}">${Array.from({ length: n + 1 }, (_, k) => `<span class="${k < i ? 'done' : k === i ? 'on' : ''}"></span>`).join('')}</div>`;
  const s = plan.stockNow;
  const sitePick = state.plans.length > 1 ? `<p class="sub">${state.plans.map((pl) => pl.site.id === site.id ? `<b>${esc(pl.site.name)}</b>` : `<a href="/stock/inventaire?site=${encodeURIComponent(pl.site.id)}">${esc(pl.site.name)}</a>`).join(' · ')}</p>` : `<p class="sub">${esc(site.name)}</p>`;
  if (i < n) {
    const it = items[i];
    const expected = s.clean[it.key] ?? 0;
    const cur = counts[it.key] ?? expected;
    return page(ctx, 'Inventaire', `<h1>Inventaire</h1>${sitePick}${bar}
      <form method="get" action="/stock/inventaire" class="card wz-card"><input type="hidden" name="site" value="${esc(site.id)}"><input type="hidden" name="i" value="${i + 1}">${keep(it.key)}
        <p class="mut small" style="margin:0">Article ${i + 1} sur ${n}</p>
        <h2 style="margin:4px 0 6px">${esc(it.label)}</h2>
        <p style="margin:0 0 12px">Combien de ${esc(pluralLabel(it.label, 2))} <b>propres au placard</b> ?<br><span class="mut small">Calcul actuel : ${expected} · sortis (lits, sale, blanchisserie) : ${s.out[it.key] ?? 0}, non comptés ici.</span></p>
        <div class="stepper"><button type="button" data-d="-1" aria-label="Moins">−</button><input name="c_${esc(it.key)}" type="number" min="0" max="9999" inputmode="numeric" value="${cur}" aria-label="Nombre compté"><button type="button" data-d="1" aria-label="Plus">+</button></div>
        <div class="actions">${i > 0 ? `<a class="btn ghost" href="/stock/inventaire?${qsOf({ i: String(i - 1) })}">Précédent</a>` : `<a class="btn ghost" href="/stock">Annuler</a>`}
          <a class="btn ghost" href="/stock/inventaire?${new URLSearchParams([...qsOf({ i: String(i + 1) })].filter(([k]) => k !== `c_${it.key}`))}">Pas compté</a>
          <button class="primary">Suivant ${icon('arrow', 16)}</button></div>
      </form>`);
  }
  const lines = items.map((it) => ({ it, expected: s.clean[it.key] ?? 0, counted: counts[it.key] }));
  const diffs = lines.filter((l) => l.counted !== undefined && l.counted !== l.expected);
  const rows = lines.map((l) => `<tr${l.counted !== undefined && l.counted !== l.expected ? ' class="info"' : ''}><td>${esc(l.it.label)}</td><td class="n">${l.expected}</td><td class="n">${l.counted ?? '<span class="mut">—</span>'}</td><td class="n">${l.counted === undefined ? '' : l.counted - l.expected > 0 ? `+${l.counted - l.expected}` : l.counted - l.expected || '='}</td></tr>`).join('');
  return page(ctx, 'Inventaire', `<h1>Inventaire</h1>${sitePick}${bar}
    <form method="post" action="/stock/inventaire" class="card wz-card"><input type="hidden" name="site" value="${esc(site.id)}">${keep('')}
      <h2 style="margin:0 0 6px">Récapitulatif</h2>
      <p class="mut small" style="margin:0 0 8px">${Object.keys(counts).length} article${Object.keys(counts).length > 1 ? 's' : ''} compté${Object.keys(counts).length > 1 ? 's' : ''} · ${diffs.length ? `${diffs.length} écart${diffs.length > 1 ? 's' : ''} : le total de ces articles sera ajusté (le linge sorti ne change pas)` : 'aucun écart'}.</p>
      <div class="scroll"><table><tr><th>Article</th><th class="n">Calcul</th><th class="n">Compté</th><th class="n">Écart</th></tr>${rows}</table></div>
      <label>Commentaire (facultatif)</label><input name="reason" placeholder="Inventaire du 1er du mois, 2 torchons abîmés jetés…">
      <div class="actions"><a class="btn ghost" href="/stock/inventaire?${qsOf({ i: String(n - 1) })}">Précédent</a><button class="primary">${icon('check', 16)}Valider l’inventaire</button></div>
    </form>`);
}

async function postInventory(env, ctx, form) {
  try {
    const config = await loadConfig(env);
    const counts = Object.fromEntries(config.items.filter((it) => form.has(`c_${it.key}`)).map((it) => [it.key, form.get(`c_${it.key}`)]));
    const r = await applyInventory(env, { siteId: String(form.get('site') ?? ''), counts, reason: String(form.get('reason') ?? ''), by: ctx.user });
    return redirect('/stock', r.diffs ? `Inventaire enregistré : ${r.diffs} écart${r.diffs > 1 ? 's' : ''} corrigé${r.diffs > 1 ? 's' : ''}` : 'Inventaire enregistré : aucun écart');
  } catch (err) {
    return redirect('/stock', err.message, 'err');
  }
}

async function postStock(env, ctx, form) {
  const config = await loadConfig(env);
  const site = config.sites.find((s) => s.id === ctx.url.searchParams.get('site'));
  if (!site) return redirect('/stock', 'Lieu inconnu', 'err');
  const changes = {};
  for (const i of config.items) {
    const v = Number.parseInt(form.get(`q_${i.key}`), 10);
    if (Number.isFinite(v) && v >= 0 && v !== (site.stock[i.key] ?? 0)) {
      changes[i.label] = [site.stock[i.key] ?? 0, v];
      site.stock[i.key] = v;
    }
  }
  if (!Object.keys(changes).length) return redirect('/stock', 'Aucun changement');
  await saveConfig(env, config, { by: ctx.user, what: `Stock ${site.name}`, details: { changes, reason: String(form.get('reason') ?? '').slice(0, 200) } });
  return redirect('/stock', `Stock de ${site.name} enregistré`);
}

// --- Logements -----------------------------------------------------------------------

async function pageProperties(env, ctx) {
  const config = await loadConfig(env);
  let lodgify = [];
  let err = '';
  try { lodgify = await cachedProperties(env); } catch (e) { err = lodgifyErrorText(e.message); }
  const ids = new Set([...lodgify.map((p) => p.id), ...Object.keys(config.properties)]);
  const names = new Map(lodgify.map((p) => [p.id, p.name]));
  const cards = [...ids].map((id) => {
    const p = { ...defaultProperty(), ...(config.properties[id] ?? {}) };
    const name = names.get(id) || p.name || `Logement ${id}`;
    const gone = !names.has(id) && lodgify.length ? badge('warn', 'absent de Lodgify') : '';
    const state = p.enabled && p.siteId ? badge('ok', 'suivi') : badge('info', 'non suivi');
    const options = ['<option value="">— non suivi —</option>',
      ...config.sites.map((s) => `<option value="${esc(s.id)}" ${s.id === p.siteId ? 'selected' : ''}>${esc(s.name)}</option>`)].join('');
    const qty = config.items.map((i) => `<tr><td>${esc(i.label)}</td><td class="mut">${esc(BASES[i.basis])}</td>
      <td class="n">${num(`q_${i.key}`, p.qty[i.key] ?? '', `placeholder="${i.qty}"`)}</td></tr>`).join('');
    const siteName = config.sites.find((x) => x.id === p.siteId)?.name;
    const custom = Object.keys(p.qty ?? {}).length;
    return fold(`${esc(name)} ${state}${gone}`, `${p.enabled && siteName ? esc(siteName) : 'non suivi'} · ${p.bedsDouble} lit${p.bedsDouble > 1 ? 's' : ''} double${p.bedsDouble > 1 ? 's' : ''}, ${p.bedsSingle} simple${p.bedsSingle > 1 ? 's' : ''}${custom ? ` · ${custom} quantité${custom > 1 ? 's' : ''} propre${custom > 1 ? 's' : ''}` : ''} · #${esc(id)}`, `<form method="post" action="/logements?id=${encodeURIComponent(id)}">
      <input type="hidden" name="name" value="${esc(name)}">
      <div class="fields">
        <div><label>Lieu</label><select name="siteId">${options}</select></div>
        <div><label>Lits doubles</label>${num('bedsDouble', p.bedsDouble)}</div>
        <div><label>Lits simples</label>${num('bedsSingle', p.bedsSingle)}</div>
      </div>
      <label class="inline" style="margin-top:12px"><input type="checkbox" name="enabled" ${p.enabled ? 'checked' : ''}> Suivre ce logement (calcul du linge et annonces)</label>
      <details><summary>Linge par séjour (vide = valeur par défaut de l’article)</summary>
        <div class="scroll"><table><tr><th>Article</th><th>Règle</th><th class="n">Quantité</th></tr>${qty}</table></div></details>
      <div class="actions"><button class="primary">Enregistrer</button></div></form>`, { id: `logement-${esc(id)}` });
  }).join('');
  return page(ctx, 'Logements', `<h1>Logements</h1><p class="sub">Liste récupérée depuis Lodgify. Rattache chaque logement à un lieu pour le suivre.</p>
    ${err ? `<div class="card bad">${esc(err)}</div>` : ''}
    ${config.sites.length ? '' : '<div class="card warn">Crée d’abord un <a href="/lieux">lieu</a>.</div>'}${cards || '<div class="card mut">Aucun logement.</div>'}`);
}

async function postProperty(env, ctx, form) {
  const config = await loadConfig(env);
  const id = String(ctx.url.searchParams.get('id') ?? '');
  if (!/^\w{1,40}$/.test(id)) return redirect('/logements', 'Logement inconnu', 'err');
  const qty = {};
  for (const i of config.items) {
    const v = form.get(`q_${i.key}`);
    if (v !== null && v !== '') qty[i.key] = v;
  }
  const siteId = String(form.get('siteId') ?? '');
  config.properties[id] = {
    name: String(form.get('name') ?? ''),
    siteId,
    enabled: form.get('enabled') === 'on' && Boolean(siteId),
    bedsDouble: form.get('bedsDouble'),
    bedsSingle: form.get('bedsSingle'),
    qty,
  };
  await saveConfig(env, config, { by: ctx.user, what: `Logement ${config.properties[id].name || id}`, details: config.properties[id] });
  return redirect('/logements', `${config.properties[id].name || 'Logement'} enregistré`);
}

// --- Lieux ----------------------------------------------------------------------------

function siteForm(site, config, { single = false } = {}) {
  const props = Object.entries(config.properties).filter(([, p]) => p.siteId === site.id);
  const days = [1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="inline"><input type="checkbox" name="wd_${d}" ${site.workdays.includes(d) ? 'checked' : ''}> ${WEEKDAYS[d]}</label>`).join('');
  const summary = `${props.length} logement${props.length > 1 ? 's' : ''} · ${site.laundry.to.length ? esc(site.laundry.to.join(', ')) : 'aucun mail de blanchisserie'} · préavis ${site.noticeDays} j ouvré${site.noticeDays > 1 ? 's' : ''} · réserve ${site.reserveSets} jeu${site.reserveSets > 1 ? 'x' : ''}`;
  return `${fold(esc(site.name), summary, `<form method="post" action="/lieux?id=${encodeURIComponent(site.id)}">
    <div class="fields">
      <div><label>Nom du lieu (apparaît dans les mails)</label><input name="name" value="${esc(site.name)}" required></div>
      <div><label>Mail(s) de la blanchisserie</label><input name="to" value="${esc(site.laundry.to.join(', '))}" placeholder="contact@blanchisserie.fr"></div>
      <div><label>Copie à</label><input name="cc" value="${esc(site.laundry.cc.join(', '))}"></div>
      <div><label>Formule d’appel</label><input name="greeting" value="${esc(site.laundry.greeting)}"></div>
      <div><label>Signature</label><input name="signature" value="${esc(site.laundry.signature)}"></div>
      <div><label>SMS en plus (numéro +33…, facultatif)</label><input name="smsTo" value="${esc(site.laundry.smsTo)}"></div>
      <div><label>Expéditeur SMS Brevo (11 car. max)</label><input name="smsSender" value="${esc(site.laundry.smsSender)}"></div>
    </div>
    <label>Jours ouvrés de la blanchisserie</label><div>${days}</div>
    <label class="inline"><input type="checkbox" name="publicHolidays" ${site.publicHolidays ? 'checked' : ''}> Exclure les jours fériés français</label>
    <div class="fields">
      <div><label>Préavis (jours ouvrés avant le ramassage)</label>${num('noticeDays', site.noticeDays)}</div>
      <div><label>Linge sale : attente maximale (jours)</label>${num('dirtyMaxDays', site.dirtyMaxDays)}</div>
      <div><label>Réserve de sécurité (jeux complets)</label>${num('reserveSets', site.reserveSets)}</div>
      <div><label>Délai de retour convenu (jours ouvrés, 0 = aucun)</label>${num('returnDays', site.returnDays, 'max="15"')}</div>
    </div>
    <details><summary>Modèle des mails d’annonce</summary>
      <div class="fields">
        <div><label>Format</label><select name="m_format">${Object.entries(MAIL_FORMATS).map(([k, v]) => `<option value="${k}" ${site.mail.format === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
        <div><label>Objet</label><input name="m_subject" value="${esc(site.mail.subject)}" placeholder="${esc(DEFAULT_MAIL.subject)}"></div>
      </div>
      <label>Introduction (après la formule d’appel, facultative)</label><textarea name="m_intro" rows="2">${esc(site.mail.intro)}</textarea>
      <label>Bloc de chaque ramassage (vide = modèle du format choisi)</label><textarea name="m_block" rows="4" placeholder="${esc(DEFAULT_BLOCKS[site.mail.format])}">${esc(site.mail.block)}</textarea>
      <label>Conclusion (avant la signature)</label><textarea name="m_outro" rows="2">${esc(site.mail.outro)}</textarea>
      <p class="mut">Variables : ${Object.entries(TEMPLATE_VARS).map(([k, v]) => `<code>{${k}}</code> ${esc(v)}`).join(' · ')}. Aperçu : contenu des mails sur la page <a href="/">État</a>.</p>
    </details>
    ${smsTemplateHtml(site)}
    <div class="actions"><button class="primary">Enregistrer</button>
      <button class="danger" formaction="/lieux/supprimer?id=${encodeURIComponent(site.id)}" ${props.length ? 'disabled title="Détache d’abord ses logements"' : ''}>Supprimer</button></div>
  </form>`, { id: `lieu-${esc(site.id)}`, open: single })}
  ${closuresCard(site)}
  ${pricesCard(site)}`;
}

function closuresCard(site, today = new Date().toISOString().slice(0, 10)) {
  const id = encodeURIComponent(site.id);
  const rows = site.closures.map((c, i) => `<tr${c.to < today ? ' class="mut"' : ''}><td>${esc(formatDay(c.from))}</td><td>${esc(formatDay(c.to))}</td><td>${esc(c.label || '—')}</td>
    <td>${c.to < today ? '<span class="mut">passée</span>' : c.from <= today ? badge('warn', 'en cours') : ''}</td>
    <td><form method="post" action="/lieux/fermeture/supprimer?id=${id}&i=${i}"><button class="danger">Supprimer</button></form></td></tr>`).join('');
  const upcoming = site.closures.filter((c) => c.to >= today);
  return fold(`${esc(site.name)} : indisponibilités de la blanchisserie`, upcoming.length ? `${upcoming.length} période${upcoming.length > 1 ? 's' : ''} à venir · prochaine du ${esc(formatDay(upcoming[0].from))} au ${esc(formatDay(upcoming[0].to))}` : 'aucune période à venir', `
    <p class="mut" style="margin:0 0 8px">Vacances, fermeture exceptionnelle… Ces jours comptent comme non ouvrés dans tous les calculs : pas de ramassage ni de retour, dates limites, préavis, délai convenu et stock projeté.</p>
    ${rows ? `<div class="scroll"><table><tr><th>Du</th><th>Au (inclus)</th><th>Motif</th><th></th><th></th></tr>${rows}</table></div>` : '<p class="mut">Aucune période.</p>'}
    <form method="post" action="/lieux/fermeture/ajouter?id=${id}"><div class="fields">
      <div><label>Du</label><input type="date" name="from" required></div>
      <div><label>Au (inclus)</label><input type="date" name="to" required></div>
      <div><label>Motif (facultatif)</label><input name="label" placeholder="Congés d’été"></div>
    </div><div class="actions"><button class="primary">Ajouter la période</button></div></form>`, { id: `fermetures-${esc(site.id)}` });
}

async function postAddClosure(env, ctx, form) {
  const config = await loadConfig(env);
  const site = config.sites.find((s) => s.id === ctx.url.searchParams.get('id'));
  if (!site) return redirect('/lieux', 'Lieu inconnu', 'err');
  const added = normalizeClosures([{ from: form.get('from'), to: form.get('to'), label: form.get('label') }]);
  if (!added.length) return redirect('/lieux', 'Dates invalides', 'err');
  site.closures = normalizeClosures([...site.closures, ...added]);
  const c = added[0];
  await saveConfig(env, config, { by: ctx.user, what: `Indisponibilité de la blanchisserie (${site.name}) : ${formatDay(c.from)} → ${formatDay(c.to)}${c.label ? `, ${c.label}` : ''}` });
  return redirect('/lieux', 'Période ajoutée : les calculs en tiennent compte');
}

/** Montant en euros. */
const eur = (x) => (x == null ? '—' : Number(x).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }));

/** Catalogue des prestations de la blanchisserie (prix unitaires), sur la page Lieux. */
function pricesCard(site) {
  const list = site.services ?? [];
  const rows = [...list, { id: '', label: '', price: '' }, { id: '', label: '', price: '' }].map((x, i) => `<tr>
    <td><input type="hidden" name="sid_${i}" value="${esc(x.id)}"><input name="slabel_${i}" value="${esc(x.label)}" placeholder="${i === list.length ? 'Ex. : Machine 23 kg' : ''}" aria-label="Prestation"></td>
    <td style="width:120px"><input name="sprice_${i}" value="${x.price === '' ? '' : esc(String(x.price).replace('.', ','))}" inputmode="decimal" placeholder="0,00" aria-label="Prix TTC" style="text-align:right"></td>
    <td style="width:40px">${x.id ? `<label class="inline" title="Retirer"><input type="checkbox" name="sdel_${i}"> ${icon('x', 14)}</label>` : ''}</td></tr>`).join('');
  const priced = list.filter((x) => x.price > 0).length;
  return fold(`${esc(site.name)} : tarifs de la blanchisserie`, list.length ? `${list.map((x) => `${esc(x.label)} ${x.price ? eur(x.price) : '(prix à renseigner)'}`).join(' · ')}` : 'aucune prestation',
    `<p class="mut" style="margin:0 0 8px">Les prestations proposées à chaque retour pour saisir les lessives du ticket. Le prix est figé au moment de la saisie : changer un tarif ne modifie pas les lots déjà saisis.</p>
    <form method="post" action="/lieux/tarifs?id=${encodeURIComponent(site.id)}">
    <label style="margin-top:0">La facture mensuelle regroupe les lots selon</label>
    <select name="billingBasis"><option value="ticket"${site.billingBasis !== 'pickup' ? ' selected' : ''}>la date du ticket (retour du linge)</option><option value="pickup"${site.billingBasis === 'pickup' ? ' selected' : ''}>la date d’enlèvement</option></select>
    <div class="scroll"><table><tr><th>Prestation</th><th class="n">Prix TTC (€)</th><th></th></tr>${rows}</table></div>
    <div class="actions"><button class="primary">Enregistrer les tarifs</button></div></form>${list.length && !priced ? '<p class="mut small">Renseigne les prix pour suivre les coûts et vérifier la facture.</p>' : ''}`, { id: `tarifs-${esc(site.id)}` });
}

async function postPrices(env, ctx, form) {
  const config = await loadConfig(env);
  const site = config.sites.find((x) => x.id === ctx.url.searchParams.get('id'));
  if (!site) return redirect('/lieux', 'Lieu inconnu', 'err');
  const out = [];
  for (let i = 0; i < 40; i += 1) {
    const label = String(form.get(`slabel_${i}`) ?? '').trim();
    if (form.get(`slabel_${i}`) === null) break;
    if (!label || form.get(`sdel_${i}`) === 'on') continue;
    const base = label.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '').slice(0, 16) || 's';
    let id = String(form.get(`sid_${i}`) ?? '');
    if (!id) { id = base; let n = 2; while (out.some((x) => x.id === id) || site.services.some((x) => x.id === id)) id = `${base}${n++}`; }
    out.push({ id, label, price: form.get(`sprice_${i}`) });
  }
  site.services = normalizeServices(out);
  if (form.get('billingBasis') !== null) site.billingBasis = form.get('billingBasis') === 'pickup' ? 'pickup' : 'ticket';
  await saveConfig(env, config, { by: ctx.user, what: `Tarifs de la blanchisserie (${site.name}, facture par date ${site.billingBasis === 'pickup' ? 'd’enlèvement' : 'du ticket'}) : ${site.services.map((x) => `${x.label} ${x.price.toFixed(2).replace('.', ',')} €`).join(', ') || 'aucun'}` });
  return redirect('/lieux', 'Tarifs enregistrés');
}

async function postDeleteClosure(env, ctx) {
  const config = await loadConfig(env);
  const site = config.sites.find((s) => s.id === ctx.url.searchParams.get('id'));
  const i = Number(ctx.url.searchParams.get('i'));
  const c = site?.closures[i];
  if (!c) return redirect('/lieux', 'Période introuvable', 'err');
  site.closures.splice(i, 1);
  await saveConfig(env, config, { by: ctx.user, what: `Indisponibilité supprimée (${site.name}) : ${formatDay(c.from)} → ${formatDay(c.to)}` });
  return redirect('/lieux', 'Période supprimée');
}

async function pageSites(env, ctx) {
  const config = await loadConfig(env);
  return page(ctx, 'Lieux', `<h1>Lieux</h1><p class="sub">Un lieu = une adresse : un stock de linge, une blanchisserie, des ramassages communs à ses logements.</p>
    ${config.sites.map((s) => siteForm(s, config, { single: config.sites.length === 1 })).join('')}
    ${fold(`${icon('plus', 14)} Nouveau lieu`, 'une autre adresse, avec son stock et sa blanchisserie', `<form method="post" action="/lieux/nouveau"><label style="margin-top:0">Nom</label><input name="name" required placeholder="Gîte des Pins">
      <div class="actions"><button class="primary">Créer</button></div></form>`, { open: !config.sites.length })}`);
}

async function postSite(env, ctx, form) {
  const config = await loadConfig(env);
  const site = config.sites.find((s) => s.id === ctx.url.searchParams.get('id'));
  if (!site) return redirect('/lieux', 'Lieu inconnu', 'err');
  Object.assign(site, {
    name: form.get('name'),
    workdays: [0, 1, 2, 3, 4, 5, 6].filter((d) => form.get(`wd_${d}`) === 'on'),
    publicHolidays: form.get('publicHolidays') === 'on',
    noticeDays: form.get('noticeDays'),
    dirtyMaxDays: form.get('dirtyMaxDays'),
    reserveSets: form.get('reserveSets'),
    returnDays: form.get('returnDays'),
    mail: {
      format: form.get('m_format'),
      subject: form.get('m_subject'),
      intro: form.get('m_intro'),
      block: form.get('m_block'),
      outro: form.get('m_outro'),
      sms: form.get('m_sms'),
      smsBlock: form.get('m_smsBlock'),
      smsCancel: form.get('m_smsCancel'),
    },
  });
  site.laundry = {
    to: emails(form.get('to')),
    cc: emails(form.get('cc')),
    greeting: form.get('greeting'),
    signature: form.get('signature'),
    smsTo: form.get('smsTo'),
    smsSender: form.get('smsSender'),
  };
  if (!site.workdays.length) return redirect('/lieux', 'Au moins un jour ouvré est nécessaire', 'err');
  await saveConfig(env, config, { by: ctx.user, what: `Lieu ${site.name}`, details: { ...site, stock: undefined } });
  return redirect('/lieux', `${site.name} enregistré`);
}

/** Éditeur des SMS d'un lieu : modèles, aperçu sur un exemple et compteur de SMS facturés. */
function smsTemplateHtml(site) {
  const m = site.mail;
  const sample = {
    lieu: site.name, date: 'lundi 14 décembre', date_courte: 'lun. 14/12', departs: 'samedi 12 et lundi 14 décembre',
    linge: '2 parures lit double ; 4 grandes serviettes', linge_liste: '- 2 parures lit double\n- 4 grandes serviettes', pieces: 34,
    retour: 'Retour du linge propre : au plus tard le samedi 19 décembre au matin.', retour_court: 'avant le samedi 19 décembre',
    retour_date: 'samedi 19 décembre', retour_date_courte: 'sam. 19/12',
  };
  const vars = Object.entries({ ...TEMPLATE_VARS, ...SMS_VARS }).filter(([k]) => !['linge_liste', 'retour'].includes(k));
  return `<details class="sms-tpl"><summary>Modèle des SMS${site.laundry.smsTo ? '' : ' <span class="mut small">(renseigne un numéro SMS pour les envoyer)</span>'}</summary>
      <label>Message d’annonce</label><textarea name="m_sms" rows="2" data-sms="main">${esc(m.sms)}</textarea>
      <label>Ligne de chaque ramassage (remplace <code>{ramassages}</code>)</label><textarea name="m_smsBlock" rows="2" data-sms="block">${esc(m.smsBlock)}</textarea>
      <label>Message d’annulation</label><textarea name="m_smsCancel" rows="2" data-sms="cancel">${esc(m.smsCancel)}</textarea>
      <div class="sms-prev"><div class="mut small">Aperçu sur un exemple (ramassage du lundi 14 décembre) :</div>
        <div class="sms-bubble" data-sms-out="main"></div><div class="sms-count mut small" data-sms-count="main"></div>
        <div class="sms-bubble" data-sms-out="cancel"></div><div class="sms-count mut small" data-sms-count="cancel"></div></div>
      <p class="mut small">Un correctif est précédé de « CORRECTIF ». Un SMS compte 160 caractères, mais seulement 70 dès qu’il contient un emoji ou un accent hors alphabet SMS (â, ê, î, ô, û, ç…) ; au-delà, il est facturé en plusieurs SMS. Laisser un champ vide rétablit le modèle par défaut.<br>
      Variables : ${vars.map(([k, v]) => `<code>{${k}}</code> ${esc(v)}`).join(' · ')}.</p>
      <script type="application/json" class="sms-sample">${JSON.stringify(sample).replace(/</g, '\\u003c')}</script>
    </details>`;
}

async function postNewSite(env, ctx, form) {
  const config = await loadConfig(env);
  const name = String(form.get('name') ?? '').trim();
  let id = slug(name) || 'lieu';
  while (config.sites.some((s) => s.id === id)) id = `${id}-2`;
  config.sites.push(defaultSite(id, name || 'Lieu'));
  await saveConfig(env, config, { by: ctx.user, what: `Création du lieu ${name}` });
  return redirect('/lieux', `${name} créé`);
}

async function postDeleteSite(env, ctx) {
  const config = await loadConfig(env);
  const id = ctx.url.searchParams.get('id');
  if (Object.values(config.properties).some((p) => p.siteId === id)) return redirect('/lieux', 'Détache d’abord ses logements', 'err');
  const site = config.sites.find((s) => s.id === id);
  config.sites = config.sites.filter((s) => s.id !== id);
  await saveConfig(env, config, { by: ctx.user, what: `Suppression du lieu ${site?.name ?? id}` });
  return redirect('/lieux', 'Lieu supprimé');
}

// --- Articles -------------------------------------------------------------------------

async function pageItems(env, ctx) {
  const config = await loadConfig(env);
  const bases = (sel) => Object.entries(BASES).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
  const rows = config.items.map((i) => `<tr>
    <td><input name="label_${esc(i.key)}" value="${esc(i.label)}"></td>
    <td><select name="basis_${esc(i.key)}">${bases(i.basis)}</select></td>
    <td class="n">${num(`qty_${i.key}`, i.qty)}</td>
    <td><label class="inline"><input type="checkbox" name="del_${esc(i.key)}"> retirer</label></td></tr>`).join('');
  return page(ctx, 'Articles', `<h1>Articles de linge</h1>
    <p class="sub">Chaque article se calcule par lit double, par lit simple, par lit, par voyageur ou par séjour. La quantité est la valeur par défaut, modifiable logement par logement.</p>
    <form method="post" action="/articles" class="card"><div class="scroll"><table>
      <tr><th>Libellé</th><th>Règle</th><th class="n">Quantité</th><th></th></tr>${rows}
      <tr><td><input name="new_label" placeholder="Nouvel article (ex. Serviette de plage)"></td><td><select name="new_basis">${bases('guest')}</select></td>
        <td class="n">${num('new_qty', 1)}</td><td class="mut">ajout</td></tr></table></div>
      <p class="mut">Retirer un article le supprime aussi du stock et des quantités par logement.</p>
      <div class="actions"><button class="primary">Enregistrer</button></div></form>`);
}

async function postItems(env, ctx, form) {
  const config = await loadConfig(env);
  config.items = config.items
    .filter((i) => form.get(`del_${i.key}`) !== 'on')
    .map((i) => ({ ...i, label: form.get(`label_${i.key}`) ?? i.label, basis: form.get(`basis_${i.key}`) ?? i.basis, qty: form.get(`qty_${i.key}`) ?? i.qty }));
  const label = String(form.get('new_label') ?? '').trim();
  if (label) {
    let key = slug(label);
    while (config.items.some((i) => i.key === key)) key = `${key}-2`;
    config.items.push({ key, label, basis: form.get('new_basis'), qty: form.get('new_qty') });
  }
  await saveConfig(env, config, { by: ctx.user, what: 'Articles', details: config.items });
  return redirect('/articles', 'Articles enregistrés');
}

// --- Calculs ------------------------------------------------------------------------------

const EXAMPLES = [
  [1, 0, 0], [1, 2, 0], [2, 0, 0], [2, 1, 0], [2, 2, 0], [2, 0, 1], [3, 0, 0], [3, 2, 0], [4, 0, 0], [4, 2, 0], [6, 0, 0],
];

function beds(setup) {
  const parts = [];
  if (setup.doubles) parts.push(`${setup.doubles} double${setup.doubles > 1 ? 's' : ''}`);
  if (setup.singles) parts.push(`${setup.singles} simple${setup.singles > 1 ? 's' : ''}`);
  if (setup.sofa) parts.push('canapé');
  return parts.join(' + ') || '—';
}

function who([a, c, i]) {
  const parts = [`${a} adulte${a > 1 ? 's' : ''}`];
  if (c) parts.push(`${c} enfant${c > 1 ? 's' : ''}`);
  if (i) parts.push(`${i} bébé${i > 1 ? 's' : ''}`);
  return parts.join(' + ');
}

async function pageCalc(env, ctx) {
  const config = await loadConfig(env);
  const c = config.calc;
  const q = ctx.url.searchParams;
  const props = Object.entries(config.properties).map(([id, p]) => ({ id, ...p, name: p.name || `Logement ${id}` }));
  const custom = { id: '_', name: 'Logement personnalisé', bedsDouble: int(q.get('d'), 2), bedsSingle: int(q.get('s'), 4), qty: {} };
  const chosen = props.find((p) => p.id === q.get('logement')) ?? (q.get('logement') === '_' ? custom : props.find((p) => p.enabled) ?? props[0] ?? custom);
  const capacity = 2 * chosen.bedsDouble + chosen.bedsSingle;
  const rows = EXAMPLES.filter(([a, ch]) => a + ch <= capacity + 2);
  if (!rows.some(([a, ch]) => a + ch === capacity)) rows.push([capacity, 0, 0]);
  const tested = q.get('a') ? [int(q.get('a'), 2, 0, 40), int(q.get('e'), 0, 0, 40), int(q.get('b'), 0, 0, 10)] : null;
  const line = (comp, label = who(comp), mark = false) => {
    const setup = staySetup({ adults: comp[0], children: comp[1], infants: comp[2] }, chosen, c);
    const linen = itemLines(stayItems(setup, chosen, config.items), config.items);
    return `<tr${mark ? ' class="info"' : ''}><td>${esc(label)}${setup.assumed ? '<br><span class="mut">nombre inconnu</span>' : ''}</td><td>${esc(beds(setup))}</td>
      <td>${linen.length ? `<details class="why" style="margin:0"><summary>${linen.length} article${linen.length > 1 ? 's' : ''}</summary><ul>${linen.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>` : '<span class="mut">—</span>'}</td></tr>`;
  };
  const table = [tested ? line(tested, `${who(tested)} (test)`, true) : '', ...rows.map((r) => line(r)), line([0, 0, 0], 'Voyageurs inconnus')].join('');
  const opts = [...props.map((p) => `<option value="${esc(p.id)}" ${p.id === chosen.id ? 'selected' : ''}>${esc(p.name)} (${p.bedsDouble} doubles, ${p.bedsSingle} simples)</option>`),
    `<option value="_" ${chosen.id === '_' ? 'selected' : ''}>Autre configuration de lits…</option>`].join('');
  const radio = (name, map, value) => Object.entries(map).map(([k, label]) =>
    `<label class="inline"><input type="radio" name="${name}" value="${k}" ${value === k ? 'checked' : ''}> ${esc(label)}</label>`).join('<br>');
  return page(ctx, 'Calculs', `<h1>Calculs du linge</h1>
    <p class="sub">Comment les voyageurs d’une réservation sont répartis dans les lits. Le linge de chaque séjour en découle, avec les règles de la page <a href="/articles">Articles</a> et les quantités propres à chaque logement.</p>
    ${fold('Règles de répartition', esc([c.pairAdults ? 'adultes par deux' : 'adultes seuls', FILL_ORDERS[c.fillOrder] ? `surplus : ${FILL_ORDERS[c.fillOrder]}` : '', c.unknownGuests ? `inconnu = ${c.unknownGuests} adulte(s)` : 'inconnu = logement plein'].filter(Boolean).join(' · ')), `<form method="post" action="/calculs">
      <label class="inline" style="margin-top:12px"><input type="checkbox" name="pairAdults" ${c.pairAdults ? 'checked' : ''}> Les adultes dorment par deux dans les lits doubles</label><br>
      <label class="inline"><input type="checkbox" name="smallGroupOneDouble" ${c.smallGroupOneDouble ? 'checked' : ''}> Une ou deux personnes n’occupent qu’un lit double (même un adulte et un enfant)</label>
      <label>Personnes restantes après ces règles (surplus) : d’abord les…</label>${radio('fillOrder', FILL_ORDERS, c.fillOrder)}
      <p class="mut" style="margin:6px 0 0">S’il manque encore des lits : canapé-lit (article « par canapé-lit utilisé » dans Articles pour en compter le linge).</p>
      <label class="inline"><input type="checkbox" name="soloAdultDouble" ${c.soloAdultDouble ? 'checked' : ''}> Un adulte seul dort en priorité dans un lit double libre</label><br>
      <label class="inline"><input type="checkbox" name="childrenSingles" ${c.childrenSingles ? 'checked' : ''}> Les enfants dorment en priorité dans les lits simples</label><br>
      <label class="inline"><input type="checkbox" name="mixedSharing" ${c.mixedSharing ? 'checked' : ''}> Un adulte et un enfant peuvent partager un lit double</label>
      <label>Bébés</label>${radio('infants', INFANT_MODES, c.infants)}
      <label>Nombre de voyageurs inconnu (blocage, canal qui ne le transmet pas)</label>
      <div class="row">${num('unknownGuests', c.unknownGuests, 'max="40"')}<span class="mut">adulte(s) — 0 = logement plein, tous les lits faits (prudent)</span></div>
      <div class="actions"><button class="primary">Enregistrer</button><button name="reset" value="1">Revenir aux valeurs par défaut</button></div></form>`)}
    <h2>Simulation</h2>
    <form method="get" action="/calculs" class="card"><div class="fields">
      <div><label>Logement</label><select name="logement">${opts}</select></div>
      ${chosen.id === '_' ? `<div><label>Lits doubles</label>${num('d', chosen.bedsDouble, 'max="20"')}</div><div><label>Lits simples</label>${num('s', chosen.bedsSingle, 'max="30"')}</div>` : ''}
      <div><label>Tester : adultes</label>${num('a', tested?.[0] ?? '', 'max="40"')}</div>
      <div><label>enfants</label>${num('e', tested?.[1] ?? '', 'max="40"')}</div>
      <div><label>bébés</label>${num('b', tested?.[2] ?? '', 'max="10"')}</div>
    </div><div class="actions"><button>Calculer</button></div></form>
    <div class="card scroll"><p class="mut" style="margin:0 0 6px">${esc(chosen.name)} : ${chosen.bedsDouble} lits doubles, ${chosen.bedsSingle} lits simples, capacité ${capacity} personnes. Règles enregistrées.</p>
      <table><tr><th>Voyageurs</th><th>Lits utilisés</th><th>Linge du séjour</th></tr>${table}</table></div>`);
}

async function postCalc(env, ctx, form) {
  const config = await loadConfig(env);
  config.calc = form.get('reset') ? {} : {
    pairAdults: form.get('pairAdults') === 'on',
    smallGroupOneDouble: form.get('smallGroupOneDouble') === 'on',
    fillOrder: form.get('fillOrder'),
    infants: form.get('infants'),
    unknownGuests: form.get('unknownGuests'),
    mixedSharing: form.get('mixedSharing') === 'on',
    soloAdultDouble: form.get('soloAdultDouble') === 'on',
    childrenSingles: form.get('childrenSingles') === 'on',
  };
  await saveConfig(env, config, { by: ctx.user, what: 'Règles de calcul', details: config.calc });
  return redirect('/calculs', form.get('reset') ? 'Règles par défaut rétablies' : 'Règles enregistrées');
}

const int = (v, d, min = 0, max = 99) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

// --- Ajustement d'un ramassage -------------------------------------------------------------

async function findPickup(env, ctx) {
  const state = await loadState(env);
  const siteId = ctx.url.searchParams.get('site');
  const anchor = ctx.url.searchParams.get('anchor');
  const plan = state.plans.find((pl) => pl.site.id === siteId);
  const pickup = plan?.pickups.find((p) => p.departures.some((s) => String(s.id) === anchor));
  return { state, plan, pickup, siteId, anchor };
}

const RETURN_CHOICES = [2, 3, 5, 7];
const safeBack = (v) => (/^\/[a-z]*$/.test(String(v ?? '')) ? String(v) : '/');

/** Effet d'un ajustement sur le stock : minimum projeté sur 30 jours et première rupture. */
function simulate(state, plan, p, patch) {
  const announced = [...state.registry.values()].filter((e) => e.siteId === plan.site.id);
  const base = p.override ? { ...p.override } : {};
  delete base.anchor;
  const overrides = { ...plan.adjust.overrides, [p.anchor]: { ...base, ...patch } };
  const sim = planSite(state.bookings, {
    site: plan.site, properties: plan.properties, items: state.config.items, today: state.today, announced,
    includeTentative: state.config.general.includeTentative, calc: state.config.calc, adjust: { merges: plan.adjust.merges, overrides },
  });
  const days = dailyProjection(sim, state.today, 30);
  let firstLow = null;
  let firstNeg = null;
  for (const d of days) {
    for (const k of sim.keys) {
      if (!firstNeg && d.clean[k] < 0) firstNeg = d.date;
      if (!firstLow && d.clean[k] < (sim.stockNow.reserve[k] ?? 0)) firstLow = d.date;
    }
  }
  return { firstLow, firstNeg };
}

function impactLabel(r) {
  if (r.firstNeg) return `<small class="w">rupture le ${esc(formatDay(r.firstNeg))}</small>`;
  if (r.firstLow) return `<small>réserve entamée le ${esc(formatDay(r.firstLow))}</small>`;
  return '<small>stock suffisant</small>';
}

async function pageAdjust(env, ctx) {
  const { state, plan, pickup: p } = await findPickup(env, ctx);
  if (!p) return page(ctx, 'Ramassage', '<h1>Ramassage introuvable</h1><p class="sub">Les réservations ont peut-être changé. <a href="/">Retour à l’accueil</a></p>');
  const { site, multi } = plan;
  const items = state.config.items;
  const o = p.override ?? {};
  const pending = classifyChanges(plan, state.registry).corrections.includes(p);
  const reg = state.registry.get(regKey(site.id, p.date));
  const qs = `site=${encodeURIComponent(site.id)}&anchor=${encodeURIComponent(p.anchor)}`;
  const back = ctx.url.searchParams.get('back') || '/';
  // Quantités
  const rows = items.map((i) => {
    const calc = p.computedItems[i.key] ?? 0;
    const cur = p.items[i.key] ?? 0;
    return `<tr class="${cur !== calc ? 'changed' : ''}" data-calc="${calc}"><td>${esc(i.label)}</td><td class="n mut">${calc}</td>
      <td class="n"><span class="step"><button type="button" data-step="-1" aria-label="Retirer un ${esc(i.label)}">${icon('minus', 16)}</button><input type="number" min="0" max="999" name="q_${esc(i.key)}" value="${cur}" aria-label="${esc(i.label)}"><button type="button" data-step="1" aria-label="Ajouter un ${esc(i.label)}">${icon('plus', 16)}</button></span></td></tr>`;
  }).join('');
  // Retour : options annotées de leur effet sur le stock
  const mode = o.returnMode ?? 'auto';
  const ret = mode === 'days' ? `d${o.returnDays}` : mode;
  const options = [
    ['auto', 'Automatique', p.computedReturnBy ? formatDay(p.computedReturnBy) : 'sans urgence', { returnMode: 'auto' }],
    ...RETURN_CHOICES.map((n) => [`d${n}`, `J+${n} ouvrés`, null, { returnMode: 'days', returnDays: n }]),
    ['none', 'Aucune date', null, { returnMode: 'none' }],
  ];
  const chipsHtml = options.map(([value, label, hint, patch]) => {
    const r = simulate(state, plan, p, patch);
    return `<label><input type="radio" name="ret" value="${value}" ${ret === value ? 'checked' : ''}><span>${esc(label)}${hint ? ` · ${esc(hint)}` : ''}</span>${impactLabel(r)}</label>`;
  }).join('');
  const deps = p.departures.map((s) => `<li>${esc(formatDay(s.departure))}${multi ? ` – ${esc(s.propertyName)}` : ''} · ${s.setup.guests} pers.${s.setup.assumed ? ' (inconnu)' : ''}</li>`).join('');
  const preview = renderPickups([p], { site, items, multi });
  const next = plan.pickups.find((x) => x.date > p.date && x.anchor);
  const log = (await loadLog(env, 200).catch(() => [])).filter((e) => e.siteName === site.name && String(e.subject ?? '').includes(formatDay(p.date))).slice(0, 5);
  const canSend = !p.skipped && site.laundry.to.length && (!p.announced || pending);
  const changedN = items.filter((i) => (p.items[i.key] ?? 0) !== (p.computedItems[i.key] ?? 0)).length;
  const retSummary = mode === 'auto' ? `automatique · ${p.computedReturnBy ? `avant le ${formatDay(p.computedReturnBy)}` : 'sans urgence'}` : mode === 'none' ? 'aucune date demandée' : mode === 'days' ? `J+${o.returnDays} ouvrés` : `le ${formatDay(o.returnDate)}`;
  const hist = [...log.map((e) => ({ at: e.at, text: `${e.kind} · ${e.subject}` })), ...(reg?.events ?? [])].sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 10);
  const lotQs = `site=${encodeURIComponent(site.id)}&date=${encodeURIComponent(p.date)}&back=${encodeURIComponent(`/ramassage?${qs}&back=${encodeURIComponent(back)}`)}`;
  const picked = reg && (p.date <= state.today || reg.pickedUpOn);
  // Action principale selon le moment, le reste dans le menu ⋯
  const main = canSend
    ? `<form method="post" action="/actions/envoyer?${qs}" data-confirm="Envoyer ce mail à la blanchisserie maintenant ?"><button class="primary">${icon('send', 16)}${p.announced ? 'Envoyer le correctif' : 'Envoyer l’annonce'}</button></form>`
    : picked && !reg.pickedUpOn
      ? `<form method="post" action="/lot/enleve?${lotQs}"><input type="hidden" name="mode" value="ok"><input type="hidden" name="date" value="${esc(p.date)}"><button class="primary">${icon('truck', 16)}Enlèvement réalisé</button></form>`
      : '';
  const more = [
    picked ? { label: 'Enlevé un autre jour…', icon: 'calendar', href: `/lot?${lotQs}#enlevement` } : null,
    picked && reg.pickedUpOn ? { label: 'Annuler la confirmation d’enlèvement', icon: 'undo', post: `/lot/enleve?${lotQs}`, fields: [['mode', 'annuler']] } : null,
    reg ? { label: 'Voir le lot (retour, lessives…)', icon: 'stock', href: `/lot?${lotQs}` } : null,
    { label: 'SMS…', icon: 'send', href: smsLink(`p:${site.id}:${p.anchor}`, '/planning') },
    { label: p.skipped ? 'Reprendre l’envoi auto' : 'Gérer à la main', icon: p.skipped ? 'undo' : 'hand', post: `/ramassage/manuel?${qs}` },
    next ? { label: `Fusionner avec le ${formatDay(next.date)}`, icon: 'merge', post: `/ramassage/fusionner?${qs}&with=${encodeURIComponent(next.anchor)}`, confirm: `Fusionner avec le ramassage du ${formatDay(next.date)} ?` } : null,
    p.mergeId ? { label: 'Séparer', icon: 'split', post: `/ramassage/separer?${qs}&merge=${encodeURIComponent(p.mergeId)}` } : null,
    reg ? { label: 'Oublier l’annonce', icon: 'undo', post: '/actions/forget', fields: [['key', regKey(site.id, p.date)]], confirm: 'L’annonce sera renvoyée au prochain passage. Continuer ?' } : null,
  ].filter(Boolean);
  const pickupFact = picked
    ? (reg.pickedUpOn ? `${icon('check', 14)} confirmé${reg.pickedUpOn !== p.date ? `, fait le <b>${esc(formatDay(reg.pickedUpOn))}</b>` : ''}` : '<span class="mut">considéré comme fait · non confirmé</span>')
    : reg ? 'annoncé' : p.skipped ? 'géré à la main' : `<span class="mut">annonce le ${esc(formatDay(p.notifyBy))}</span>`;
  const fact = (ic, label, value) => `<div class="fact"><span class="fact-l">${icon(ic, 16)}${label}</span><span class="fact-v">${value}</span></div>`;
  const hasOv = Boolean(p.override && (Object.keys(p.override.items ?? {}).length || (p.override.returnMode && p.override.returnMode !== 'auto') || p.override.mailNote || p.override.mailText));
  const body = `
  <div class="row" style="gap:6px">${pickupDoneChip(reg, p.date, state.today) || pickupChip(p, state.today, { pending })}${p.mergeId ? chip('neutral', 'merge', 'Fusionné') : ''}${p.skipped && p.announced ? chip('neutral', 'hand', 'Manuel') : ''}</div>
  <h1 style="margin-top:8px">Ramassage du ${esc(formatDay(p.date))}</h1>
  <p class="sub">${esc(site.name)}${reg ? ` · annoncé le ${esc(dt(reg.notifiedAt, state.tz))}` : ''}</p>
  <div class="card rs" id="enlevement">
    ${fact('truck', 'Enlèvement', `${esc(formatDay(p.date))}${p.dateForced ? ` <span class="mut">(prévu le ${esc(formatDay(p.originalDate))})</span>` : ''} · ${pickupFact}`)}
    ${fact('undo', 'Retour limite', p.returnBy ? `<b>${esc(formatDay(p.returnBy))}</b>` : p.returnMode === 'none' ? 'aucune date' : 'sans urgence')}
    ${fact('list', 'Départs', p.departures.length > 1 ? `${p.departures.length} départs <span class="mut">· du ${esc(formatDay(p.departures[0].departure))} au ${esc(formatDay(p.departures.at(-1).departure))}</span>` : esc(p.departures.map((x) => formatDay(x.departure)).join('')) || '—')}
    <div class="rs-acts">${alertsFold(p.warnings)}${main}${agendaMenu(`Ramassage du ${formatDay(p.date)}`, more)}</div>
  </div>
  <h2 class="grp">Ajuster</h2>
  <div class="fgroup">
  ${fold('Date', `${esc(formatDay(p.date))}${p.dateForced ? ' · choisie à la main' : ' · calculée'}`, `
    <p class="${p.dateForced ? '' : 'mut'}" style="margin:0 0 8px">${p.dateForced ? `Choisie à la main · <b>prévu initialement le ${esc(formatDay(p.originalDate))}</b>` : 'Date calculée (premier jour ouvré après les départs).'}</p>
    <form method="post" action="/ramassage/date?${qs}" class="row" style="gap:8px;flex-wrap:wrap"><input type="hidden" name="back" value="${esc(back)}">
      <input type="date" name="date" value="${esc(p.date)}" min="${esc([state.today, p.departures.reduce((m, s) => (s.departure > m ? s.departure : m), '')].sort().at(-1))}" style="width:auto" aria-label="Nouvelle date du ramassage">
      <button>${icon('clock', 16)}Changer la date</button>
      ${p.dateForced ? `<button name="date" value="" class="ghost">${icon('undo', 16)}Revenir au ${esc(formatDay(p.originalDate))}</button>` : ''}</form>
    ${p.announced ? '<p class="mut small" style="margin:8px 0 0">Déjà annoncé : un correctif partira à la blanchisserie avec la nouvelle date.</p>' : ''}`, { id: 'date', open: ctx.url.hash === '#date' })}
  <form method="post" action="/ramassage?${qs}" class="adj${hasOv ? ' has-ov' : ''}" data-dirty-watch>
    <input type="hidden" name="back" value="${esc(back)}">
    ${fold('Linge à reprendre', changedN ? `${changedN} article${changedN > 1 ? 's' : ''} ajusté${changedN > 1 ? 's' : ''} à la main` : 'estimé d’après les voyageurs', `<p class="mut" style="margin:0 0 6px">Les lignes modifiées sont surlignées ; les autres suivent le calcul.</p>
      <div class="scroll"><table><tr><th>Article</th><th class="n">Calcul</th><th class="n">À reprendre</th></tr>${rows}</table></div>`, { id: 'linge' })}
    ${fold('Retour du linge propre', esc(retSummary), `<p class="mut" style="margin:0 0 6px">Chaque choix indique son effet sur le stock des 30 prochains jours.</p>
      <div class="chips">${chipsHtml}</div>
      <div class="chips"><label><input type="radio" name="ret" value="date" ${ret === 'date' ? 'checked' : ''}><span>Date précise</span><small>choisir ci-contre</small></label>
        <input type="date" name="retDate" value="${esc(o.returnDate ?? '')}" min="${esc(p.date)}" style="width:auto" aria-label="Date de retour"></div>
      ${p.earliestReturn ? `<p class="mut">Délai convenu : retour possible à partir du ${esc(formatDay(p.earliestReturn))}.</p>` : ''}`, { id: 'retour' })}
    ${fold('Mail', o.mailText ? 'texte personnalisé' : o.mailNote ? `note : ${esc(o.mailNote.slice(0, 60))}` : 'texte par défaut', `
      <label style="margin-top:0">Note ajoutée pour ce ramassage</label><textarea name="mailNote" rows="2" placeholder="Merci de passer avant 11 h.">${esc(o.mailNote ?? '')}</textarea>
      <label>Texte personnalisé (remplace le bloc ; variables {date}, {linge}, {retour}…)</label><textarea name="mailText" rows="3">${esc(o.mailText ?? '')}</textarea>
      <details${pending ? ' open' : ''}><summary>Aperçu du mail</summary><pre>${esc(preview.subject)}\n\n${esc(preview.text)}</pre></details>`, { id: 'mail' })}
    <input type="hidden" name="skip" value="${o.skip ? 'on' : ''}">
    <div class="adj-acts"><button class="primary">${icon('check', 16)}Enregistrer</button><button formaction="/ramassage/retablir?${qs}" class="ghost">Tout rétablir</button></div>
  </form>
  </div>
  <h2 class="grp">Détails</h2>
  <div class="fgroup">
  ${p.need ? fold(`Pourquoi un retour avant le ${esc(formatDay(p.need.prepDate))} ?`, `arrivée le ${esc(formatDay(p.need.arrival ?? p.need.prepDate))} · lits à faire dès le ${esc(formatDay(p.need.prepDate))}`, `<ul>${needLines(p, { multi }).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`, { id: 'pourquoi' }) : ''}
  ${fold('Séjours concernés', `${p.departures.length} départ${p.departures.length > 1 ? 's' : ''}`, `<ul>${deps}</ul>`)}
  ${hist.length ? fold('Historique', `${hist.length} événement${hist.length > 1 ? 's' : ''} · dernier : ${esc(hist[0].text)}`, `<ul>${hist.map((e) => `<li><span class="mut">${esc(dt(e.at, state.tz))}</span> · ${esc(e.text)}${e.by ? ` <span class="mut">(${esc(e.by)})</span>` : ''}</li>`).join('')}</ul>`, { id: 'historique' }) : ''}
  </div>`;
  return page(ctx, `Ramassage du ${formatDay(p.date)}`, body);
}

/** Retire les ajustements portés par les autres réservations du même ramassage. */
function dropSiblingOverrides(adjust, p, keep) {
  for (const s of p.departures) if (String(s.id) !== keep) delete adjust.overrides[String(s.id)];
}

async function postAdjust(env, ctx, form) {
  const { state, pickup: p, siteId, anchor } = await findPickup(env, ctx);
  if (!p) return redirect('/', 'Ramassage introuvable', 'err');
  const adjust = await loadAdjust(env, siteId);
  const items = {};
  for (const i of state.config.items) {
    const v = Number.parseInt(form.get(`q_${i.key}`), 10);
    if (Number.isFinite(v) && v >= 0 && v !== (p.computedItems[i.key] ?? 0)) items[i.key] = Math.min(v, 999);
  }
  const ret = String(form.get('ret') ?? 'auto');
  const o = { items };
  if (ret === 'none') o.returnMode = 'none';
  else if (ret === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(String(form.get('retDate')))) Object.assign(o, { returnMode: 'date', returnDate: String(form.get('retDate')) });
  else if (/^d\d+$/.test(ret)) Object.assign(o, { returnMode: 'days', returnDays: Math.min(Number(ret.slice(1)), 30) });
  else o.returnMode = 'auto';
  o.mailNote = String(form.get('mailNote') ?? '').trim().slice(0, 1000);
  o.mailText = String(form.get('mailText') ?? '').replace(/\r\n/g, '\n').trim().slice(0, 3000);
  o.skip = form.get('skip') === 'on';
  if (p.override?.date) Object.assign(o, { date: p.override.date, originalDate: p.override.originalDate }); // date changée à part
  const back = safeBack(form.get('back'));
  const empty = !Object.keys(items).length && o.returnMode === 'auto' && !o.mailNote && !o.mailText && !o.skip && !o.date;
  dropSiblingOverrides(adjust, p, anchor);
  if (empty) delete adjust.overrides[anchor];
  else adjust.overrides[anchor] = { ...o, at: new Date().toISOString(), by: ctx.user };
  await saveAdjust(env, siteId, adjust);
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: `Ramassage du ${formatDay(p.date)} ajusté`, details: adjust.overrides[anchor] ?? null });
  return redirect(back, `Ramassage du ${formatDay(p.date)} enregistré`);
}

async function postResetAdjust(env, ctx) {
  const { pickup: p, siteId, anchor } = await findPickup(env, ctx);
  const adjust = await loadAdjust(env, siteId);
  if (p) dropSiblingOverrides(adjust, p, null);
  delete adjust.overrides[anchor];
  // La date choisie à la main se rétablit à part (elle a pu déplacer une annonce)
  if (p?.override?.date) adjust.overrides[anchor] = { date: p.override.date, originalDate: p.override.originalDate, at: new Date().toISOString(), by: ctx.user };
  await saveAdjust(env, siteId, adjust);
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: `Ajustements retirés${p ? ` (ramassage du ${formatDay(p.date)})` : ''}` });
  return redirect('/', 'Ajustements retirés : le calcul reprend la main');
}

async function postMoveDate(env, ctx, form) {
  const siteId = ctx.url.searchParams.get('site');
  const anchor = ctx.url.searchParams.get('anchor');
  const raw = String(form.get('back') ?? '/');
  const back = `/ramassage?${new URLSearchParams({ site: siteId ?? '', anchor: anchor ?? '', back: /^\/[\w/?=&%.,:-]*$/.test(raw) ? raw : '/' })}`;
  try {
    const r = await movePickup(env, { siteId, anchor, date: String(form.get('date') ?? ''), by: ctx.user });
    return redirect(back, r.reset ? `Ramassage remis au ${formatDay(r.to)}` : `Ramassage déplacé au ${formatDay(r.to)} (prévu le ${formatDay(r.from)})`);
  } catch (err) {
    return redirect(back, err.message, 'err');
  }
}

async function postToggleManual(env, ctx) {
  const { pickup: p, siteId, anchor } = await findPickup(env, ctx);
  if (!p) return redirect('/', 'Ramassage introuvable', 'err');
  const adjust = await loadAdjust(env, siteId);
  const current = p.override ?? {};
  const { anchor: _a, ...rest } = current;
  dropSiblingOverrides(adjust, p, anchor);
  adjust.overrides[anchor] = { ...rest, skip: !current.skip, at: new Date().toISOString(), by: ctx.user };
  await saveAdjust(env, siteId, adjust);
  const what = current.skip ? 'repris en envoi automatique' : 'géré à la main';
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: `Ramassage du ${formatDay(p.date)} ${what}` });
  return redirect('/', `Ramassage du ${formatDay(p.date)} ${what}`);
}

async function postMerge(env, ctx) {
  const { plan, pickup: p, siteId } = await findPickup(env, ctx);
  const other = plan?.pickups.find((x) => x.departures.some((s) => String(s.id) === ctx.url.searchParams.get('with')));
  if (!p || !other || other === p) return redirect('/', 'Ramassages introuvables', 'err');
  const adjust = await loadAdjust(env, siteId);
  const ids = new Set([...p.departures, ...other.departures].map((s) => String(s.id)));
  const touched = adjust.merges.filter((m) => m.ids.some((id) => ids.has(String(id))));
  for (const m of touched) m.ids.forEach((id) => ids.add(String(id)));
  adjust.merges = adjust.merges.filter((m) => !touched.includes(m));
  adjust.merges.push({ id: Math.random().toString(36).slice(2, 10), ids: [...ids], at: new Date().toISOString(), by: ctx.user });
  await saveAdjust(env, siteId, adjust);
  const label = `Ramassages du ${formatDay(p.date)} et du ${formatDay(other.date)} fusionnés`;
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: label });
  return redirect('/', label);
}

async function postSplit(env, ctx) {
  const siteId = ctx.url.searchParams.get('site');
  const adjust = await loadAdjust(env, siteId);
  const id = ctx.url.searchParams.get('merge');
  if (!adjust.merges.some((m) => m.id === id)) return redirect('/', 'Fusion introuvable', 'err');
  adjust.merges = adjust.merges.filter((m) => m.id !== id);
  await saveAdjust(env, siteId, adjust);
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: 'Fusion de ramassages annulée' });
  return redirect('/', 'Fusion annulée : les ramassages sont recalculés');
}

// --- Planning --------------------------------------------------------------------------

const DOW = ['di', 'lu', 'ma', 'me', 'je', 've', 'sa'];
const dow = (d) => DOW[new Date(`${d}T12:00:00Z`).getUTCDay()];
const pieces = (items) => Object.values(items).reduce((a, b) => a + b, 0);
const SPANS = [7, 14, 30, 60];
const toneColor = { neutral: 'var(--t-neutral-fg)', info: 'var(--t-info-fg)', ok: 'var(--t-ok-fg)', warn: 'var(--t-warn-fg)', bad: 'var(--t-bad-fg)' };
const toneFill = { neutral: 'var(--t-neutral-bg)', info: 'var(--t-info-bg)', ok: 'var(--t-ok-bg)', warn: 'var(--t-warn-bg)', bad: 'var(--t-bad-bg)' };

/** Frise : séjours par logement, ligne blanchisserie et bandes de stock, sur un même axe. */
function planningSvg(state, windows, start, span, pendingSet, show = new Set(DEFAULT_SHOW)) {
  const { today, config } = state;
  const W = span <= 7 ? 100 : span <= 14 ? 60 : span <= 30 ? 34 : 20;
  const L = 180;
  const width = L + span * W;
  const dates = Array.from({ length: span }, (_, i) => addDays(start, i));
  const x = (d) => L + Math.round((Date.parse(d) - Date.parse(start)) / 86400000) * W;
  const end = addDays(start, span);
  const parts = [];
  let y = 40;
  // En-tête des jours
  dates.forEach((d, i) => {
    const big = span <= 30 || i % 2 === 0;
    if (big) parts.push(`<text x="${L + i * W + W / 2}" y="16" text-anchor="middle" class="m">${dow(d)}</text><text x="${L + i * W + W / 2}" y="31" text-anchor="middle" class="${d === today ? 'h' : ''}"${d === today ? ' fill="var(--ll-accent-text)"' : ''}>${Number(d.slice(8))}</text>`);
  });
  const defs = `<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--ll-closed)"/><line x1="0" y1="0" x2="0" y2="6" stroke="var(--ll-hatch)" stroke-width="3"/></pattern></defs>`;
  for (const { plan, days } of windows) {
    const { site } = plan;
    const rowsStart = y;
    const props = show.has('sejours') || show.has('lits') ? plan.properties : [];
    const propRows = props.length;
    const bandH = 30;
    const items = show.has('stock') ? config.items : [];
    const rots = show.has('menage') ? (state.cleaningRots ?? []).filter((r) => r.siteId === site.id && r.date >= start && r.date < end) : [];
    const menageH = show.has('menage') && (state.cleaningRots ?? []).some((r) => r.siteId === site.id) ? 34 : 0;
    const blockH = 26 + propRows * 34 + menageH + 44 + 10 + items.length * bandH;
    // Fond : jours non ouvrés, indisponibilités
    dates.forEach((d, i) => {
      const closed = closureOn(d, plan.rules);
      if (closed) parts.push(`<rect x="${L + i * W}" y="${y}" width="${W}" height="${blockH}" fill="url(#hatch)"><title>${esc(`Blanchisserie indisponible${closed.label ? ` : ${closed.label}` : ''}`)}</title></rect>`);
      else if (!isLaundryDay(d, plan.rules)) parts.push(`<rect x="${L + i * W}" y="${y}" width="${W}" height="${blockH}" fill="var(--ll-bg)"/>`);
    });
    parts.push(`<text x="12" y="${y + 17}" class="h">${esc(site.name)}</text>`);
    y += 26;
    for (const prop of props) {
      parts.push(`<line x1="0" x2="${width}" y1="${y}" y2="${y}" stroke="var(--ll-line)"/><text x="12" y="${y + 21}">${esc(prop.name.length > 24 ? `${prop.name.slice(0, 23)}…` : prop.name)}</text>`);
      for (const st of show.has('sejours') ? plan.stays.filter((v) => v.propertyId === String(prop.id) && v.departure > start && v.arrival < end) : []) {
        const x1 = Math.max(L + 1, x(st.arrival) + W / 2);
        const x2 = Math.min(width - 1, x(st.departure) + W / 2);
        const label = `${st.setup.guests} pers.${st.setup.assumed ? ' ?' : ''}`;
        parts.push(`<g><title>${esc(`Réservation ${st.id} · ${formatDay(st.arrival)} → ${formatDay(st.departure)} · ${st.setup.guests} pers. (${st.adults} ad., ${st.children} enf.)${st.setup.assumed ? ' · nombre inconnu' : ''}`)}</title>
          <rect x="${x1}" y="${y + 6}" width="${Math.max(6, x2 - x1)}" height="22" rx="11" fill="var(--t-info-bg)" stroke="var(--t-info-fg)" stroke-width="1"${st.setup.assumed ? ' stroke-dasharray="4 3"' : ''}/>
          ${x2 - x1 > 54 ? `<text x="${x1 + 10}" y="${y + 21}" fill="var(--t-info-fg)" font-weight="600">${esc(label)}</text>` : ''}</g>`);
      }
      for (const st of show.has('lits') ? plan.stays.filter((v) => v.propertyId === String(prop.id) && v.prepDate >= start && v.prepDate < end && v.prepDate !== v.arrival) : []) {
        parts.push(`<g><title>${esc(`Lits préparés le ${formatDay(st.prepDate)} pour la réservation ${st.id}`)}</title><circle cx="${x(st.prepDate) + W / 2}" cy="${y + 17}" r="4" fill="var(--ll-card)" stroke="var(--ll-muted)" stroke-width="2"/></g>`);
      }
      y += 34;
    }
    // Ligne ménage : une pastille par rotation (initiale de l'intervenant, « ! » si personne)
    if (menageH) {
      parts.push(`<line x1="0" x2="${width}" y1="${y}" y2="${y}" stroke="var(--ll-line)"/><text x="12" y="${y + 21}" font-weight="600">Ménage</text>`);
      for (const r of rots) {
        const cx = x(r.date) + W / 2;
        const tone = rotTone(r);
        const label = r.covered ? (W >= 56 ? firstName(r.staffName).slice(0, 7) : firstName(r.staffName).charAt(0)) : '!';
        const pw = Math.max(22, Math.min(W - 6, 70));
        parts.push(`<a href="/menage" aria-label="${esc(rotText(r))}"><title>${esc(`${formatDay(r.date)} · ${rotText(r)}`)}</title>
          <rect x="${cx - pw / 2}" y="${y + 6}" width="${pw}" height="22" rx="11" fill="${toneFill[tone]}" stroke="${toneColor[tone]}" stroke-width="${r.priority ? 2.5 : 1.5}"/>
          <text x="${cx}" y="${y + 21}" text-anchor="middle" fill="${toneColor[tone]}" font-weight="700">${esc(label)}</text></a>`);
      }
      y += 34;
    }
    // Ligne blanchisserie
    parts.push(`<line x1="0" x2="${width}" y1="${y}" y2="${y}" stroke="var(--ll-line)"/><text x="12" y="${y + 26}" font-weight="600">Blanchisserie</text>`);
    // Linge déjà ramassé, attendu en retour
    for (const r of show.has('ramassages') ? plan.awaiting ?? [] : []) {
      if (r.expectedReturn < start || r.expectedReturn >= end) continue;
      const rx = x(r.expectedReturn) + W / 2;
      const aria = `Retour attendu du linge du ${formatDay(r.date)}${r.returnDelayTo ? ' (reporté)' : ''}`;
      parts.push(`<a href="${returnHref(site.id, r.date)}" data-drawer aria-label="${esc(aria)}"><title>${esc(aria)}</title><path d="M${rx - 8} ${y + 12} h16 l-8 12 z" fill="${r.returnDelayTo ? 'var(--t-warn-fg)' : 'var(--t-ok-fg)'}"/></a>`);
    }
    for (const p of !show.has('ramassages') ? [] : plan.pickups.filter((v) => v.date >= start && v.date < end || (v.returnBy && v.returnBy >= start && v.date < end))) {
      const st = pickupState(p, today, { pending: pendingSet.has(`${site.id}:${p.date}`) });
      const cx = x(p.date) + W / 2;
      if (p.returnBy && p.returnBy > p.date) {
        const rx = Math.min(x(p.returnBy) + W / 2, width - 2);
        parts.push(`<line x1="${cx}" x2="${rx}" y1="${y + 22}" y2="${y + 22}" stroke="${toneColor[st.tone]}" stroke-dasharray="3 3" stroke-width="1.5"/>`);
        if (p.returnBy < end) parts.push(`<g><title>${esc(`Retour du linge du ${formatDay(p.date)} au plus tard le ${formatDay(p.returnBy)}`)}</title><path d="M${rx - 7} ${y + 13} h14 l-7 10 z" fill="var(--t-info-fg)"/></g>`);
      }
      if (show.has('annonces') && !p.announced && !p.skipped && p.departures.length && p.notifyBy >= start && p.notifyBy < end) {
        const nx = x(p.notifyBy) + W / 2;
        parts.push(`<g><title>${esc(`Annonce prévue le ${formatDay(p.notifyBy)}`)}</title><path d="M${nx} ${y + 15} l6 7 l-6 7 l-6 -7 z" fill="var(--ll-card)" stroke="var(--t-warn-fg)" stroke-width="2"/></g>`);
      }
      if (p.date < start || !p.anchor) continue;
      const pw = Math.max(28, Math.min(W - 6, 76));
      const label = W >= 70 ? 'Ramassage' : '';
      const aria = `Ramassage du ${formatDay(p.date)}, ${st.label}${p.returnBy ? `, retour avant le ${formatDay(p.returnBy)}` : ''}`;
      parts.push(`<a href="/ramassage?site=${encodeURIComponent(site.id)}&anchor=${encodeURIComponent(p.anchor)}&back=/planning" data-drawer aria-label="${esc(aria)}"><title>${esc(aria)}</title>
        <rect x="${cx - pw / 2}" y="${y + 10}" width="${pw}" height="24" rx="12" fill="${toneFill[st.tone]}" stroke="${toneColor[st.tone]}" stroke-width="1.5"${st.tone === 'neutral' ? ' stroke-dasharray="3 2"' : ''}/>
        <path d="M${cx - (label ? 16 : 6)} ${y + 18} h8 v8 h-8 z M${cx - (label ? 8 : -2)} ${y + 21} h3 l2 2 v3 h-5 z" fill="${toneColor[st.tone]}"/>
        ${label ? `<text x="${cx + 4}" y="${y + 26}" fill="${toneColor[st.tone]}" font-weight="700">${label}</text>` : ''}</a>`);
    }
    y += 44;
    // Bandes de stock
    parts.push(`<line x1="0" x2="${width}" y1="${y}" y2="${y}" stroke="var(--ll-line)"/>`);
    y += 10;
    const reserve = plan.stockNow.reserve;
    for (const it of items) {
      const vals = days.map((d) => d.clean[it.key] ?? 0);
      const r = reserve[it.key] ?? 0;
      const max = Math.max(plan.stockNow.total[it.key] ?? 0, ...vals, r, 1);
      const min = Math.min(0, ...vals);
      const yy = (v) => y + 3 + (1 - (v - min) / (max - min || 1)) * (bandH - 8);
      let path = `M${L},${yy(vals[0] ?? 0).toFixed(1)}`;
      vals.forEach((v, i) => { path += `H${L + i * W}V${yy(v).toFixed(1)}H${L + (i + 1) * W}`; });
      const lowMin = Math.min(...vals);
      parts.push(`<text x="12" y="${y + 18}" class="m">${esc(it.label.length > 18 ? `${it.label.slice(0, 17)}…` : it.label)}</text>
        <text x="${L - 8}" y="${y + 18}" text-anchor="end" font-weight="600" fill="${lowMin < 0 ? 'var(--t-bad-fg)' : lowMin < r ? 'var(--t-warn-fg)' : 'var(--ll-muted)'}">${lowMin}</text>`);
      vals.forEach((v, i) => {
        if (v < r) parts.push(`<rect x="${L + i * W}" y="${y + 1}" width="${W}" height="${bandH - 4}" fill="${v < 0 ? 'var(--t-bad-bg)' : 'var(--t-warn-bg)'}"/>`);
      });
      parts.push(`<line x1="${L}" x2="${width}" y1="${yy(r).toFixed(1)}" y2="${yy(r).toFixed(1)}" stroke="var(--t-warn-fg)" stroke-dasharray="3 3" stroke-width="1"/>
        <path d="${path}" fill="none" stroke="var(--ll-accent)" stroke-width="1.75"/>`);
      vals.forEach((v, i) => parts.push(`<rect x="${L + i * W}" y="${y}" width="${W}" height="${bandH}" fill="transparent"><title>${esc(`${it.label} · ${formatDay(dates[i])} · ${v} propre(s) en fin de journée (réserve ${r})`)}</title></rect>`));
      y += bandH;
    }
    y += 16;
    parts.push(`<line x1="0" x2="${width}" y1="${y - 8}" y2="${y - 8}" stroke="var(--ll-line)" stroke-width="2"/>`);
    void rowsStart;
  }
  if (today >= start && today < end) parts.push(`<line x1="${x(today) + W / 2}" x2="${x(today) + W / 2}" y1="36" y2="${y - 8}" stroke="var(--ll-accent)" stroke-width="2" opacity=".6"/>`);
  return `<div class="tl-wrap"><svg width="${width}" height="${y}" viewBox="0 0 ${width} ${y}" role="img" aria-label="Planning des séjours, des ramassages et du stock">${defs}${parts.join('')}</svg></div>`;
}

const LEGEND = `<div class="legend"><span><i style="background:var(--t-info-bg);border:1px solid var(--t-info-fg);border-radius:6px"></i>séjour</span>
  <span><i style="background:var(--t-ok-bg);border:1px solid var(--t-ok-fg);border-radius:6px"></i>ménage (initiale de l’intervenant, « ! » : personne)</span>
  <span><i style="border:2px solid var(--ll-muted);border-radius:50%;width:10px"></i>lits préparés</span>
  <span><i style="background:var(--t-warn-bg);border:1px solid var(--t-warn-fg);border-radius:6px"></i>ramassage à annoncer</span>
  <span><i style="background:var(--t-info-bg);border:1px solid var(--t-info-fg);border-radius:6px"></i>annoncé</span>
  <span>◇ annonce prévue</span><span style="color:var(--t-info-fg)">▼</span><span style="margin-left:-12px">retour limite</span>
  <span><i style="background:var(--ll-bg);border:1px solid var(--ll-line)"></i>jour non ouvré</span><span><i style="background:repeating-linear-gradient(45deg,var(--ll-hatch) 0 3px,var(--ll-closed) 3px 6px)"></i>blanchisserie indisponible</span>
  <span><i style="background:var(--t-warn-bg)"></i>stock sous la réserve</span><span><i style="background:var(--t-bad-bg)"></i>manque</span></div>`;

const FILTERS = [
  ['ramassages', 'Ramassages et retours', 'truck', true],
  ['annonces', 'Annonces', 'send', true],
  ['stock', 'Stock', 'stock', true],
  ['alertes', 'Alertes', 'alert', true],
  ['sejours', 'Séjours', 'home', false],
  ['lits', 'Lits préparés', 'shirt', false],
  ['menage', 'Ménage', 'broom', true],
  ['sms', 'SMS manuels', 'send', true],
];
const DEFAULT_SHOW = FILTERS.filter((f) => f[3]).map((f) => f[0]);

const returnHref = (siteId, date) => `/retour?site=${encodeURIComponent(siteId)}&date=${encodeURIComponent(date)}`;
const pickupHref = (siteId, anchor) => `/ramassage?site=${encodeURIComponent(siteId)}&anchor=${encodeURIComponent(anchor)}`;

const SHORT_STATE = { 'À annoncer': 'à annoncer', Annoncé: 'annoncé', 'Correctif en attente': 'correctif', 'Géré à la main': 'à la main', 'Annulation à envoyer': 'annulation' };
const dm = (d) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

/** Rotations de ménage d'un lieu pour un jour (calculées une fois par page). */
const rotationsOf = (state, siteId, date) => (state.cleaningRots ?? []).filter((r) => r.siteId === siteId && r.date === date);
const firstName = (n) => String(n ?? '').split(/\s+/)[0];
const rotTone = (r) => (!r.covered || r.sms?.tone === 'bad' ? 'bad' : r.warning ? 'warn' : 'ok');
const rotText = (r) => `Ménage · ${r.label} · ${r.staffName || 'personne'}${r.priority ? ` · arrivée ${r.next.arriveTime} le même jour` : ''}${r.staffId && r.sms && r.sms.short !== 'off' ? ` · SMS ${r.sms.label}` : ''}`;

/** Charge les rotations de ménage et les SMS manuels dans l'état (sans bloquer la page). */
async function withCleaning(env, state) {
  try {
    state.cleaningRots = (await cleaningView(env, state)).rotations;
  } catch {
    state.cleaningRots = [];
  }
  state.manualSms = await loadManualSms(env, addDays(state.today, -60)).catch(() => []);
  return state;
}
const manualOf = (state, siteId, date) => (state.manualSms ?? []).filter((m) => m.siteId === siteId && m.date === date);
const manualText = (m) => `SMS manuel → ${m.toName} · ${m.subject}`;
const manualHref = (m) => `/journal/suivi?k=${encodeURIComponent(m.logKey)}`;

function dayEvents(plan, d, items, today, show = new Set(DEFAULT_SHOW), state = null) {
  // Libellé complet (ordinateur) et libellé compact avec pictogramme (téléphone)
  const tag = (tone, ic, text, title = '', href = '', short = '') => {
    const c = chip(tone, ic, text, title, short);
    return href ? `<a href="${href}" data-drawer class="chiplink">${c}</a>` : c;
  };
  const ev = [];
  const sid = plan.site.id;
  const labels = Object.fromEntries(items.map((i) => [i.key, i.label]));
  void labels;
  if (show.has('ramassages')) {
    for (const p of d.pickups) {
      const st = pickupState(p, today);
      ev.push(tag(st.tone, 'truck', `Ramassage · ${st.label}`, depCount(p).slice(0, -3), p.anchor ? pickupHref(sid, p.anchor) : '',
        `${SHORT_STATE[st.label] ?? 'prévu'}`));
    }
    for (const r of d.returns) {
      const past = !r.departures;
      const delayed = past && r.returnDelayTo;
      ev.push(tag(delayed ? 'warn' : 'ok', 'undo', `Retour attendu${delayed ? ' · reporté' : ''} (ramassage du ${formatDay(r.date)})`, '',
        past ? returnHref(sid, r.date) : r.anchor ? pickupHref(sid, r.anchor) : '', `retour${delayed ? ' · reporté' : ''} · du ${dm(r.date)}`));
    }
    for (const p of d.deadlines) ev.push(tag('info', 'clock', `Retour limite du linge du ${formatDay(p.date)}`, '', p.anchor ? pickupHref(sid, p.anchor) : '', `limite · du ${dm(p.date)}`));
  }
  if (show.has('annonces')) for (const p of d.announces) ev.push(tag('warn', 'send', `Annonce du ramassage du ${formatDay(p.date)}`, '', p.anchor ? pickupHref(sid, p.anchor) : '', `annonce · ${dm(p.date)}`));
  if (show.has('sejours')) {
    for (const st of d.departures) ev.push(tag('neutral', 'arrow', `Départ${plan.multi ? ` ${st.propertyName}` : ''} · ${st.setup.guests} pers.`, '', '', `${st.setup.guests} pers.`));
    for (const st of d.arrivals) ev.push(tag('info', 'home', `Arrivée${plan.multi ? ` ${st.propertyName}` : ''} · ${st.setup.guests} pers.${st.setup.assumed ? ' ?' : ''}`, '', '', `${st.setup.guests}${st.setup.assumed ? ' ?' : ''} pers.`));
  }
  if (show.has('lits') && d.preps.length) ev.push(tag('neutral', 'shirt', 'Lits préparés', itemLines(d.prepItems, items).join(', '), '', 'lits'));
  if (show.has('sms') && state) {
    for (const m of manualOf(state, sid, d.date)) ev.push(`<a href="${manualHref(m)}" data-drawer class="chiplink">${chip('info', 'send', manualText(m), `envoyé le ${new Date(m.at).toLocaleString('fr-FR')}`, `SMS → ${firstName(m.toName)}`)}</a>`);
  }
  if (show.has('menage') && state) {
    for (const r of rotationsOf(state, sid, d.date)) {
      ev.push(`<a href="/menage" class="chiplink">${chip(rotTone(r), 'broom', rotText(r), '', `${firstName(r.staffName) || 'personne'}${r.priority ? ' · prio' : ''}`)}</a>`);
    }
  }
  const closedDay = closureOn(d.date, plan.rules);
  if (closedDay && (d.date === today || closedDay.from === d.date)) ev.push(tag('warn', 'pause', `Blanchisserie indisponible jusqu’au ${formatDay(closedDay.to)}${closedDay.label ? ` (${closedDay.label})` : ''}`, '', '', `fermée → ${dm(closedDay.to)}`));
  if (show.has('alertes')) {
    for (const a of d.alerts) {
      if (!show.has('stock') && /réserve|stock/.test(a.text)) continue;
      const m = a.text.match(/^(stock insuffisant|passe sous la réserve) : (.*)$/);
      const short = m ? `${m[1] === 'stock insuffisant' ? 'manque' : 'réserve'} · ${m[2].split(', ').length} art.` : 'alerte';
      ev.push(tag(a.level, 'alert', a.text, '', '', short));
    }
  }
  return ev;
}

/** Onglets du Planning : Agenda (par défaut), Frise, Stock ; les anciennes vues restent accessibles. */
function planningTabs(view) {
  const tab = (v, label, ic) => `<a href="/planning?vue=${v}" class="${view === v ? 'on' : ''}">${icon(ic, 16)}${label}</a>`;
  const old = [['semaine', 'Semaine'], ['liste', 'Liste'], ['tableau', 'Tableau']];
  return `<div class="row" style="margin-bottom:10px;gap:8px;flex-wrap:wrap"><div class="seg">${tab('agenda', 'Agenda', 'list')}${tab('frise', 'Frise', 'planning')}${tab('stock', 'Stock', 'stock')}</div>
    <details class="menu"><summary class="btn small ghost">${icon('dots', 16)}<span>Autres vues</span></summary><div class="menu-pop" role="menu">
      <a href="/stock?vue=lots">Lots (onglet Linge)</a>
      ${old.map(([v, l]) => `<a href="/planning?vue=${v}"${view === v ? ' aria-current="page"' : ''}>${esc(l)}${view === v ? ' ✓' : ''}</a>`).join('')}</div></details></div>`;
}

/** Semaines passées consultables dans l'Agenda (jours). */
const PAST_DAYS = 63;

/** Planning : agenda unifié groupé par jour (par défaut) et vue Stock. */
async function pagePlanning2(env, ctx, state, view) {
  const { today, plans, config, registry } = state;
  const q = ctx.url.searchParams;
  await withCleaning(env, state);
  state.pendingSet = new Set(plans.flatMap((pl) => classifyChanges(pl, registry).corrections.map((p) => `${pl.site.id}:${p.date}`)));
  state.lotNotes = await loadNotes(env).catch(() => ({}));
  const offset = Math.max(-PAST_DAYS, Math.min(365, Number.parseInt(q.get('debut'), 10) || 0));
  const span = Math.max(7, Math.min(120, Number.parseInt(q.get('jours'), 10) || 14));
  const mondayOf = (d) => addDays(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
  // Semaines du lundi au dimanche : aujourd'hui en premier, les semaines suivantes depuis leur lundi
  const start = offset < 0 ? mondayOf(addDays(today, offset)) : offset ? (mondayOf(addDays(today, offset)) <= today ? today : mondayOf(addDays(today, offset))) : today;
  const weekStart = mondayOf(start);
  const nextOffset = Math.round((Date.parse(addDays(weekStart, 7)) - Date.parse(today)) / 86400000);
  // Depuis la semaine en cours (commencée aujourd'hui), ← montre d'abord ses jours passés, depuis lundi
  const prevOffset = Math.max(-PAST_DAYS, Math.round((Date.parse(start > weekStart ? weekStart : addDays(weekStart, -7)) - Date.parse(today)) / 86400000));
  const siteFilter = plans.some((pl) => pl.site.id === q.get('site')) ? q.get('site') : '';
  const shown = { ...state, plans: siteFilter ? plans.filter((pl) => pl.site.id === siteFilter) : plans };
  shown.stockAlerts = stockAlertsOf(shown, offset + span);
  const flux = ['tout', 'linge', 'menage'].includes(q.get('flux')) ? q.get('flux') : 'tout';
  const stays = q.get('sejours') !== '0';
  const sms = q.get('sms') !== '0';
  const link = (extra) => {
    const u = new URLSearchParams({ vue: view, ...(offset ? { debut: String(offset) } : {}), ...(span !== 14 ? { jours: String(span) } : {}), ...(flux !== 'tout' ? { flux } : {}), ...(stays ? {} : { sejours: '0' }), ...(sms ? {} : { sms: '0' }), ...(siteFilter ? { site: siteFilter } : {}), ...extra });
    for (const [k, v] of [...u]) if (v === '' || (k === 'debut' && v === '0') || (k === 'jours' && v === '14') || (k === 'flux' && v === 'tout')) u.delete(k);
    return `/planning?${u}`;
  };
  const head = `<div class="head"><div><h1>Planning</h1><p class="sub">Données Lodgify de ${esc(dt(state.lodgifyAt, state.tz))}</p></div>${refreshButton('/planning', state.lodgifyAt, state.tz)}</div>${planningTabs(view)}`;
  if (view === 'stock') return page(ctx, 'Planning', head + stockBarsHtml(shown, start, span, link));

  const back = link({});
  const chips = [['tout', 'Tout'], ['linge', 'Linge'], ['menage', 'Ménage']].map(([k, l]) => `<a href="${link({ flux: k })}" class="filter${flux === k ? ' on' : ''}" aria-pressed="${flux === k}">${esc(l)}</a>`).join('');
  const opts = `<details class="menu"><summary class="btn small ghost" aria-label="Options d’affichage">${icon('sliders', 16)}</summary><div class="menu-pop" role="menu"><div class="menu-head"><b>Afficher</b></div>
    <a href="${link({ sejours: stays ? '0' : '' })}">${icon(stays ? 'check' : 'home', 18)}Départs et arrivées</a>
    <a href="${link({ sms: sms ? '0' : '' })}">${icon(sms ? 'check' : 'send', 18)}SMS manuels</a>
    ${plans.length > 1 ? [['', 'Tous les lieux'], ...plans.map((pl) => [pl.site.id, pl.site.name])].map(([id, n]) => `<a href="${link({ site: id })}">${icon(siteFilter === id ? 'check' : 'map', 18)}${esc(n)}</a>`).join('') : ''}</div></details>`;
  const strip = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d) => {
    if (d < start) return `<span class="past">${esc(DOW[new Date(`${d}T12:00:00Z`).getUTCDay()])}<b>${Number(d.slice(8))}</b><i></i></span>`;
    const k = dayKinds(shown, d, { flux, stays, sms });
    return `<a href="#d-${d}" class="${d === today ? 'today' : ''}">${esc(DOW[new Date(`${d}T12:00:00Z`).getUTCDay()])}<b>${Number(d.slice(8))}</b><i class="${k.bad ? 'bad' : k.warn ? 'warn' : k.count ? 'on' : ''}"></i></a>`;
  }).join('');
  const nav = `<div class="seg">${[[link({ debut: String(prevOffset) }), icon('arrow', 16).replace('<svg', '<svg style="transform:rotate(180deg)"'), 'ArrowLeft'], [link({ debut: '0' }), 'Aujourd’hui', 't'], [link({ debut: String(nextOffset) }), icon('arrow', 16), 'ArrowRight']].map(([h, l, k]) => `<a href="${h}" data-key="${k}">${l}</a>`).join('')}</div>`;
  const days = [];
  const stockCache = new Map();
  const stockOf = (d) => (flux === 'menage' ? '' : dayStockHtml(shown, d, stockCache));
  let quiet = [];
  const flushQuiet = () => {
    if (!quiet.length) return;
    const label = quiet.length === 1 ? formatDay(quiet[0]) : `${formatDay(quiet[0])} → ${formatDay(quiet.at(-1))}`;
    const st = stockOf(quiet.at(-1)).replace('Détails du stock', quiet.length > 1 ? 'Détails du stock sur cette période' : 'Détails du stock');
    days.push(`<details class="ag-quiet">${quiet.map((d) => `<span id="d-${d}" class="anchor"></span>`).join('')}<summary>${icon('arrow', 14)} ${esc(label)} · rien de prévu</summary>${st}</details>`);
    quiet = [];
  };
  for (let i = 0; i < span; i += 1) {
    const d = addDays(start, i);
    const html = agendaDay(shown, d, { flux, stays, sms, back });
    const k = dayKinds(shown, d, { flux, stays, sms });
    if (!html || (!k.count && d !== today)) {
      if (d === today) { flushQuiet(); days.push(`<section class="ag-day" id="d-${d}"><h2 class="ag-h today">Aujourd’hui · ${esc(formatDay(d))}</h2><p class="ag-empty">Rien de prévu.</p>${stockOf(d)}</section>`); continue; }
      quiet.push(d);
      continue;
    }
    flushQuiet();
    const rel = d === today ? 'Aujourd’hui · ' : d === addDays(today, 1) ? 'Demain · ' : '';
    days.push(`<section class="ag-day" id="d-${d}"><h2 class="ag-h${d === today ? ' today' : ''}">${rel}${esc(formatDay(d))}</h2><div class="ag-list">${html}</div>${stockOf(d)}</section>`);
  }
  flushQuiet();
  const body = `${head}
    <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px"><div class="filters" role="group" aria-label="Flux">${chips}</div>${opts}<span class="grow"></span>${nav}</div>
    <nav class="wkstrip" aria-label="Semaine">${strip}</nav>
    <div class="feed">${days.join('')}</div>
    <a class="btn ghost" href="${link({ jours: String(Math.min(120, span + 14)) })}" style="width:100%;justify-content:center">${icon('plus', 16)}Charger 14 jours de plus</a>
    <script>(function(){try{localStorage.setItem('ll_planning_vue2','${view}')}catch(e){}})();</script>`;
  return page(ctx, 'Planning', body);
}

/** Détail du stock d'un jour : lits possibles avec le stock propre (estimé et pessimiste) et articles. */
function dayStockHtml(state, date, cache) {
  const items = state.config.items;
  const span = Math.round((Date.parse(date) - Date.parse(state.today)) / 86400000) + 1;
  if (span < 1) return '';
  const daysOf = (plan) => {
    if (!cache.has(plan) || cache.get(plan).length < span) cache.set(plan, dailyProjection(plan, state.today, Math.max(span, 30)));
    return cache.get(plan);
  };
  const capLine = (cap) => {
    const parts = [];
    if (cap.double) parts.push(`${cap.double.n} lit${cap.double.n > 1 ? 's' : ''} double${cap.double.n > 1 ? 's' : ''}`);
    if (cap.single) parts.push(`${cap.single.n} lit${cap.single.n > 1 ? 's' : ''} simple${cap.single.n > 1 ? 's' : ''}`);
    if (cap.guest) parts.push(`serviettes pour ${cap.guest.n} pers.`);
    if (cap.stay) parts.push(`linge de séjour pour ${cap.stay.n} arrivée${cap.stay.n > 1 ? 's' : ''}`);
    return parts.join(' · ');
  };
  const limits = (cap) => [...new Set([cap.double, cap.single].filter(Boolean).map((c) => pluralLabel(c.label, 2)))].join(', ');
  const blocks = state.plans.map((plan) => {
    const d = daysOf(plan).find((x) => x.date === date);
    if (!d) return '';
    const cap = bedCapacity(d.clean, items);
    const pd = plan.pess ? daysOf(plan.pess).find((x) => x.date === date) : null;
    const pcap = pd ? bedCapacity(pd.clean, items) : null;
    const reserve = plan.stockNow.reserve;
    const rows = items.map((i) => {
      const n = d.clean[i.key] ?? 0;
      const r = reserve[i.key] ?? 0;
      return `<li class="${n < 0 ? 'negc' : n < r ? 'lowc' : ''}">${esc(stockPhrase(n, i.label, r))}</li>`;
    }).join('');
    return `${state.plans.length > 1 ? `<h4>${esc(plan.site.name)}</h4>` : ''}
      <p><b>Lits possibles avec le linge propre</b> <span class="mut small">(fin de journée, réserve comprise)</span><br>${esc(capLine(cap)) || '—'}${cap.shared ? '<br><span class="mut small">Certains articles servent aux deux types de lits : c’est l’un ou l’autre.</span>' : ''}${limits(cap) ? `<br><span class="mut small">Limité par : ${esc(limits(cap))}</span>` : ''}</p>
      ${pcap ? `<p><b>Hypothèse pessimiste</b> <span class="mut small">(tous les lits doubles faits à chaque séjour)</span><br>${esc(capLine(pcap)) || '—'}</p>` : ''}
      <ul class="dstk">${rows}</ul>`;
  }).join('');
  return blocks ? `<details class="ag-stock"><summary>${icon('stock', 14)} Détails du stock</summary><div class="card">${blocks}</div></details>` : '';
}

/** Vue Stock : une barre par article (plus bas niveau sur la période, réserve, date de passage sous la réserve). */
function stockBarsHtml(state, start, span, link) {
  const labels = Object.fromEntries(state.config.items.map((i) => [i.key, i.label]));
  return state.plans.map((plan) => {
    const offset = Math.round((Date.parse(start) - Date.parse(state.today)) / 86400000);
    const days = dailyProjection(plan, state.today, offset + span, labels).slice(offset);
    const rows = plan.keys.map((k) => {
      const vals = days.map((d) => d.clean[k] ?? 0);
      const min = Math.min(...vals);
      const reserve = plan.stockNow.reserve[k] ?? 0;
      const totalK = Math.max(plan.stockNow.total[k] ?? 0, 1, ...vals);
      const below = days.find((d) => (d.clean[k] ?? 0) < reserve);
      const tone = min < 0 ? 'bad' : min < reserve ? 'warn' : 'ok';
      return { k, min, reserve, totalK, below, tone, margin: min - reserve };
    }).sort((a, b) => a.margin - b.margin);
    return `${state.plans.length > 1 ? `<h2>${esc(plan.site.name)}</h2>` : ''}<div class="card flat stockbars">${rows.map((r) => `<div class="sb"><b>${esc(labels[r.k] ?? r.k)}</b>
      <span class="bar" title="Plus bas : ${r.min} · réserve ${r.reserve} · total ${r.totalK}"><b class="${r.tone === 'ok' ? '' : r.tone}" style="width:${Math.max(0, (r.min / r.totalK) * 100)}%"></b><i style="left:${(r.reserve / r.totalK) * 100}%"></i></span>
      <span class="small">${esc(stockPhrase(r.min, labels[r.k] ?? r.k, r.reserve))} ${r.tone === 'ok' ? chip('ok', 'check', 'OK') : chip(r.tone, 'alert', `${r.tone === 'bad' ? 'manque' : 'sous la réserve'} ${r.below ? `le ${formatDay(r.below.date)}` : ''}`, '', r.tone === 'bad' ? 'manque' : 'réserve')}</span></div>`).join('')}</div>`;
  }).join('') + `<p class="mut small">Barre : niveau le plus bas du linge propre sur la période (${span} jours) ; trait : réserve. <a href="${link({ vue: 'tableau' }).replace(/vue=stock/, 'vue=tableau')}">Détail jour par jour</a> · <a href="/stock">Page Stock</a></p>`;
}

async function pageTimeline(env, ctx) {
  const state = await loadState(env).catch((err) => ({ error: err }));
  if (state.error) return page(ctx, 'Planning', `<div class="head"><h1>Planning</h1>${refreshButton('/planning')}</div><div class="card t-bad">${esc(lodgifyErrorText(state.error.message))}</div>`);
  const { plans, today, config, registry } = state;
  await withCleaning(env, state);
  if (!plans.length) return page(ctx, 'Planning', '<div class="head"><h1>Planning</h1></div><div class="card mut">Aucun lieu configuré.</div>');
  const q = ctx.url.searchParams;
  const span0 = SPANS.includes(Number(q.get('jours'))) ? Number(q.get('jours')) : 14;
  const span = q.get('vue') === 'semaine' ? 7 : span0;
  let offset = Math.max(0, Math.min(365, Number.parseInt(q.get('debut'), 10) || 0));
  const view = ['agenda', 'stock', 'lots', 'semaine', 'frise', 'tableau', 'liste'].includes(q.get('vue')) ? q.get('vue') : 'agenda';
  if (view === 'agenda' || view === 'stock') return pagePlanning2(env, ctx, state, view);
  if (view === 'lots') return redirect('/stock?vue=lots');
  const siteFilter = q.get('site');
  const shown = siteFilter ? plans.filter((pl) => pl.site.id === siteFilter) : plans;
  const voir = q.has('voir') ? q.get('voir').split(',').filter((k) => FILTERS.some((f) => f[0] === k)) : DEFAULT_SHOW;
  const show = new Set(voir);
  const mondayOf = (d) => addDays(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
  // Vue Semaine : du lundi au dimanche
  if (view === 'semaine') {
    const m = mondayOf(addDays(today, offset));
    offset = m > today ? Math.round((Date.parse(m) - Date.parse(today)) / 86400000) : 0;
  }
  const start = addDays(today, offset);
  const weekStart = mondayOf(start);
  const items = config.items;
  const labels = Object.fromEntries(items.map((i) => [i.key, i.label]));
  const windows = shown.map((plan) => ({ plan, days: dailyProjection(plan, today, offset + span, labels).slice(offset) }));
  const pendingSet = new Set(plans.flatMap((pl) => classifyChanges(pl, registry).corrections.map((p) => `${pl.site.id}:${p.date}`)));
  const link = (extra) => {
    const u = new URLSearchParams({ jours: String(span0), debut: String(offset), vue: view, ...(siteFilter ? { site: siteFilter } : {}), voir: voir.join(','), ...extra });
    if (u.get('debut') === '0') u.delete('debut');
    return `/planning?${u}`;
  };
  const seg = (list) => `<div class="seg">${list.map(([href, label, on, key]) => `<a href="${href}" class="${on ? 'on' : ''}"${key ? ` data-key="${key}"` : ''}>${label}</a>`).join('')}</div>`;
  const toolbar = `${planningTabs(view)}<div class="row" style="margin-bottom:12px">
    ${seg([[link({ debut: String(Math.max(0, offset - span)) }), icon('arrow', 16).replace('<svg', '<svg style="transform:rotate(180deg)"'), false, 'ArrowLeft'], [link({ debut: '0' }), 'Aujourd’hui', offset === 0, 't'], [link({ debut: String(offset + span) }), icon('arrow', 16), false, 'ArrowRight']])}
    ${view === 'semaine' ? '' : seg(SPANS.map((n) => [link({ jours: String(n) }), `${n} j`, n === span]))}
    ${plans.length > 1 ? seg([[link({ site: '' }).replace(/&?site=/, ''), 'Tous les lieux', !siteFilter], ...plans.map((pl) => [link({ site: pl.site.id }), esc(pl.site.name), siteFilter === pl.site.id])]) : ''}
  </div>
  ${(() => {
    const chips = FILTERS.map(([k, label, ic]) => {
      const on = show.has(k);
      const next = on ? voir.filter((x) => x !== k) : [...voir, k];
      return `<a href="${link({ voir: next.join(',') })}" class="filter${on ? ' on' : ''}" aria-pressed="${on}">${icon(on ? 'check' : ic, 15)}${esc(label)}</a>`;
    }).join('');
    return `<div class="filters only-desktop" role="group" aria-label="Afficher">${chips}</div>
      <details class="fbox only-mobile"><summary>${icon('sliders', 16)}Afficher · ${show.size} sur ${FILTERS.length}</summary><div class="filters" role="group" aria-label="Afficher">${chips}</div></details>`;
  })()}
  <script>(function(){try{var k='ll_planning_voir',kv='ll_planning_vue2',u=new URL(location.href),go=false;
    if(!u.searchParams.has('voir')){var v=localStorage.getItem(k);if(v!==null&&v!=='${DEFAULT_SHOW.join(',')}'){u.searchParams.set('voir',v);go=true;}}
    else localStorage.setItem(k,u.searchParams.get('voir'));
    if(u.searchParams.has('vue'))localStorage.setItem(kv,u.searchParams.get('vue'));
    if(go)location.replace(u);}catch(e){}})();</script>`;
  const alertDays = show.has('alertes') ? windows.flatMap(({ plan, days }) => days.filter((d) => d.alerts.length).map((d) => ({ plan, d }))) : [];
  const banner = !show.has('alertes') ? '' : alertDays.length
    ? `<div class="card t-bad"><div class="row">${icon('alert', 18)}<b>${alertDays.length} jour(s) en alerte</b><span>${[...new Set(alertDays.map(({ d }) => formatDay(d.date)))].slice(0, 6).map(esc).join(' · ')}</span></div>
      <details style="margin-top:6px"><summary style="color:inherit">Détail</summary><ul style="margin:6px 0 0">${alertDays.map(({ plan, d }) => `<li><b>${esc(formatDay(d.date))}${plans.length > 1 ? ` · ${esc(plan.site.name)}` : ''}</b> : ${esc(d.alerts.map((a) => a.text).join(' ; '))}</li>`).join('')}</ul></details></div>`
    : `<div class="card t-ok row">${icon('check', 18)}<b>Aucune alerte de stock sur la période.</b></div>`;
  let content;
  if (view === 'frise') {
    content = `<div class="card flat" style="padding:8px 0 4px">${planningSvg(state, windows, start, span, pendingSet, show)}</div>${LEGEND}
      <p class="mut small">Clique un ramassage pour l’ouvrir. Survole une bande de stock pour la valeur du jour. Hypothèse : chaque lot revient à sa date limite (sinon au délai convenu, ou 7 jours après le ramassage).</p>`;
  } else if (view === 'lots') {
    content = lotsHtml(state, shown, start, addDays(start, span), pendingSet, items);
  } else if (view === 'semaine') {
    content = weekHtml(state, windows, weekStart, q.get('jour'), show, items, link);
  } else if (view === 'liste') {
    content = windows.map(({ plan, days }) => `${plans.length > 1 ? `<h2>${esc(plan.site.name)}</h2>` : ''}<div class="card flat daylist">${days.map((d) => {
      const ev = dayEvents(plan, d, items, today, show, state);
      if (!ev.length && d.date !== today) return '';
      return `<div class="day">${dateBox(d.date, today)}<div class="grow ev">${ev.join('') || '<span class="mut">Rien de prévu</span>'}</div></div>`;
    }).join('')}</div>`).join('');
  } else {
    content = windows.map(({ plan, days }) => {
      const reserve = plan.stockNow.reserve;
      const rows = days.map((d) => {
        const cells = items.map((i) => { const v = d.clean[i.key] ?? 0; return `<td class="n ${v < 0 ? 'negc' : v < (reserve[i.key] ?? 0) ? 'lowc' : ''}">${v}</td>`; }).join('');
        return `<tr><td style="white-space:nowrap"><b>${dow(d.date)} ${Number(d.date.slice(8))}/${Number(d.date.slice(5, 7))}</b></td><td><div class="ev row" style="gap:4px">${dayEvents(plan, d, items, today, show, state).join('')}</div></td>${show.has('stock') ? cells : ''}</tr>`;
      }).join('');
      return `${plans.length > 1 ? `<h2>${esc(plan.site.name)}</h2>` : ''}<div class="card flat scroll"><table><tr><th>Jour</th><th>Événements</th>${show.has('stock') ? items.map((i) => `<th class="n" title="${esc(i.label)}">${esc(i.label.length > 10 ? `${i.label.slice(0, 9)}…` : i.label)}</th>`).join('') : ''}</tr>${rows}</table></div>`;
    }).join('') + '<p class="mut small">Chiffres : stock propre en fin de journée. Orange : sous la réserve. Rouge : manque.</p>';
  }
  return page(ctx, 'Planning', `<div class="head"><div><h1>Planning</h1><p class="sub">Du ${esc(formatDay(start))} au ${esc(formatDay(addDays(start, span - 1)))} · données Lodgify de ${esc(dt(state.lodgifyAt, state.tz))}</p></div>${refreshButton('/planning', state.lodgifyAt, state.tz)}</div>${toolbar}${banner}${content}`);
}

// --- Retour du linge d'un ramassage déjà fait ----------------------------------------------

async function findReturn(env, ctx) {
  const state = await loadState(env);
  const siteId = ctx.url.searchParams.get('site');
  const date = ctx.url.searchParams.get('date');
  const plan = state.plans.find((pl) => pl.site.id === siteId);
  const entry = state.registry.get(regKey(siteId, date));
  const awaiting = plan?.awaiting.find((r) => r.date === date);
  return { state, plan, entry, awaiting, siteId, date };
}

async function pageReturn(env, ctx) {
  const { state, plan, entry, awaiting, siteId, date } = await findReturn(env, ctx);
  if (!plan || !entry) return page(ctx, 'Retour', '<h1>Ramassage introuvable</h1><p class="sub"><a href="/">Retour à l’accueil</a></p>');
  const items = state.config.items;
  const qs = `site=${encodeURIComponent(siteId)}&date=${encodeURIComponent(date)}`;
  const expected = awaiting?.expectedReturn;
  const status = entry.returnedAt ? chip('ok', 'check', `Revenu le ${formatDay(entry.returnedAt)}`)
    : entry.returnDelayTo ? chip('warn', 'clock', `Reporté au ${formatDay(entry.returnDelayTo)}`)
      : expected ? chip('info', 'undo', `Attendu le ${formatDay(expected)}`) : chip('neutral', 'check', 'Considéré comme revenu');
  const base = entry.returnDelayTo ?? expected ?? state.today;
  const delays = [1, 2, 3, 5].map((n) => laundryDaysAfter(base, n, plan.rules));
  const body = `<div class="row">${status}</div>
  <h1 style="margin-top:8px">Linge du ramassage du ${esc(formatDay(date))}</h1>
  <p class="sub">${esc(plan.site.name)}${entry.returnBy ? ` · retour demandé avant le ${esc(formatDay(entry.returnBy))}` : ''}</p>
  <div class="section"><h3>Le linge est revenu</h3><p class="mut" style="margin:4px 0 8px">Il repasse dans le stock propre à cette date (les calculs et alertes sont mis à jour).</p>
    <form method="post" action="/retour?${qs}" class="row" style="align-items:flex-end"><input type="hidden" name="mode" value="revenu">
      <div><label style="margin-top:0">Date de retour</label><input type="date" name="date" value="${esc(state.today)}" max="${esc(state.today)}" min="${esc(date)}" style="width:auto"></div>
      <button class="primary">${icon('check', 16)}Marquer comme revenu</button></form></div>
  <div class="section"><h3>Retard annoncé par la blanchisserie</h3><p class="mut" style="margin:4px 0 8px">Nouvelle date attendue (aucun mail n’est envoyé).</p>
    <form method="post" action="/retour?${qs}"><input type="hidden" name="mode" value="reporter">
      <div class="chips">${delays.map((d, i) => `<label><input type="radio" name="to" value="${d}" ${i === 0 ? 'checked' : ''}><span>+${[1, 2, 3, 5][i]} j ouvré${i ? 's' : ''}</span><small>${esc(formatDay(d))}</small></label>`).join('')}
        <label><input type="radio" name="to" value="custom"><span>Autre date</span><small>ci-contre</small></label><input type="date" name="custom" min="${esc(addDays(state.today, 1))}" style="width:auto" aria-label="Autre date"></div>
      <div class="actions"><button>${icon('clock', 16)}Reporter le retour</button></div></form></div>
  ${entry.returnedAt || entry.returnDelayTo ? `<div class="section"><form method="post" action="/retour?${qs}"><input type="hidden" name="mode" value="annuler"><button class="ghost">${icon('undo', 16)}Revenir à la date prévue</button></form></div>` : ''}`;
  return page(ctx, 'Retour du linge', body);
}

async function postLotNote(env, ctx, form) {
  const siteId = String(ctx.url.searchParams.get('site') ?? '');
  const date = String(ctx.url.searchParams.get('date') ?? '');
  const config = await loadConfig(env);
  if (!config.sites.some((s) => s.id === siteId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return redirect('/stock?vue=lots', 'Lot inconnu', 'err');
  const note = await saveNote(env, siteId, date, form.get('text'), ctx.user);
  return redirect('/stock?vue=lots', note ? `Commentaire du lot du ${formatDay(date)} enregistré` : `Commentaire du lot du ${formatDay(date)} effacé`);
}

async function postReturn(env, ctx, form) {
  const siteId = ctx.url.searchParams.get('site');
  const date = ctx.url.searchParams.get('date');
  const mode = String(form.get('mode'));
  const iso = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : null);
  try {
    let msg;
    if (mode === 'revenu') {
      const d = iso(form.get('date')) ?? todayIn(env.TZ || 'Europe/Paris');
      await setReturnStatus(env, siteId, date, { returnedAt: d }, ctx.user);
      msg = `Linge du ${formatDay(date)} revenu le ${formatDay(d)}`;
    } else if (mode === 'reporter') {
      const to = form.get('to') === 'custom' ? iso(form.get('custom')) : iso(form.get('to'));
      if (!to) return redirect('/', 'Choisis une date', 'err');
      await setReturnStatus(env, siteId, date, { returnDelayTo: to }, ctx.user);
      msg = `Retour du linge du ${formatDay(date)} reporté au ${formatDay(to)}`;
    } else {
      await setReturnStatus(env, siteId, date, { clear: true });
      msg = `Retour du linge du ${formatDay(date)} : date prévue rétablie`;
    }
    await clearCalendarCache(env).catch(() => {});
    await saveConfig(env, await loadConfig(env), { by: ctx.user, what: msg });
    return redirect('/', msg);
  } catch (err) {
    return redirect('/', err.message, 'err');
  }
}

// --- Vues « Lots » et « Semaine » ------------------------------------------------------------

/** Vue par lot de linge : sale → ramassé → retour, avec l'étape en cours. */
const shortDay = (d) => { const x = new Date(`${d}T12:00:00Z`); return `${DOW_SHORT[x.getUTCDay()]} ${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`; };

function lotsHtml(state, plans, start, end, pendingSet, items, { notes = {}, washes = null, back = '/stock?vue=lots', doneDays = 30 } = {}) {
  const { today } = state;
  const multiSite = plans.length > 1 && state.plans.length > 1;
  const dmy = (d) => shortDay(d);
  const stayLine = (s, multi) => {
    const who = s.setup ? setupText(s.setup) : null;
    const name = s.guestName || `Réservation ${s.id}`;
    return `<li><b>${esc(name)}</b>${multi && s.propertyName ? ` · ${esc(s.propertyName)}` : ''}${s.arrival ? ` · ${esc(dm(s.arrival))} → ${esc(dm(s.departure))}` : ''}${who ? `<span class="mut"> · ${esc(who.who)} · ${esc(who.beds)}</span>` : ''}</li>`;
  };
  const stays = (list, multi) => (!list.length ? '' : list.length <= 2 ? `<ul class="lot-stays">${list.map((s) => stayLine(s, multi)).join('')}</ul>`
    : `<ul class="lot-stays">${list.slice(0, 2).map((s) => stayLine(s, multi)).join('')}</ul><details class="why" style="margin:0 0 4px"><summary>${list.length - 2} autre${list.length > 3 ? 's' : ''} séjour${list.length > 3 ? 's' : ''}</summary><ul class="lot-stays">${list.slice(2).map((s) => stayLine(s, multi)).join('')}</ul></details>`);
  const qs = (sid, date) => `site=${encodeURIComponent(sid)}&date=${encodeURIComponent(date)}&back=${encodeURIComponent(back)}`;
  const lotHref = (sid, date, anchor = '') => `/lot?site=${encodeURIComponent(sid)}&date=${encodeURIComponent(date)}&back=${encodeURIComponent(back)}${anchor ? `#${anchor}` : ''}`;
  const washLine = (sid, date) => {
    if (!washes) return '';
    const w = washes[`${sid}:${date}`];
    return w ? `<div class="lot-ret">${icon('calc', 14)}${w.count} lessive${w.count > 1 ? 's' : ''} · <b>${eur(w.total)}</b> <span class="mut">(${esc(w.lines.map((l) => `${l.qty} × ${l.label}`).join(', '))})</span></div>`
      : `<div class="lot-ret"><a href="${lotHref(sid, date, 'lessives')}" data-drawer>${icon('calc', 14)}Saisir les lessives du ticket</a></div>`;
  };
  const noteLine = (sid, date) => { const n = notes[`${sid}:${date}`]; return n ? `<div class="lot-note">${icon('pencil', 14)}<span>${esc(n.text)}</span></div>` : ''; };
  const pickupLine = (reg, date) => {
    if (!reg || (date > today && !reg.pickedUpOn)) return '';
    return reg.pickedUpOn
      ? `<div class="lot-ret">${icon('check', 14)}Enlèvement confirmé${reg.pickedUpOn !== date ? ` le <b>${esc(formatDay(reg.pickedUpOn))}</b>` : ''}</div>`
      : `<div class="lot-ret mut">${icon('truck', 14)}Enlèvement considéré comme fait${date === today ? ' aujourd’hui' : ''} (non confirmé)</div>`;
  };
  const card = (title, chipHtml, href, body, items) => `<div class="lot">
      <div class="lh"><a href="${href}" data-drawer><b>${title}</b></a><span class="row" style="gap:4px;flex-wrap:nowrap">${chipHtml}${agendaMenu(title.replace(/<[^>]+>/g, ''), items)}</span></div>${body}</div>`;

  const atLaundry = [];
  const upcoming = [];
  const done = [];
  for (const plan of plans) {
    const sid = plan.site.id;
    const prefix = multiSite ? `${esc(plan.site.name)} · ` : '';
    for (const r of plan.history ?? []) {
      const title = `${prefix}Enlevé le ${esc(dmy(r.pickedUpOn ?? r.date))}`;
      const n = notes[`${sid}:${r.date}`];
      const body = stays(r.stays ?? [], plan.multi) + pickupLine(r, r.date);
      const items = lotMenuItems({ sid, date: r.date, today, reg: r, hist: r, back, note: n });
      if (r.status === 'awaiting' || r.status === 'delayed') {
        const delayed = r.status === 'delayed';
        const info = `<div class="lot-ret">${icon('undo', 14)}Retour ${delayed ? 'reporté au' : 'prévu le'} <b>${esc(formatDay(r.expectedReturn))}</b> <span class="mut">(compté comme reçu ce jour-là sans indication contraire)</span></div>`;
        atLaundry.push({ sort: r.expectedReturn, html: card(title, delayed ? chip('warn', 'clock', 'reporté', '', 'reporté') : chip('info', 'truck', 'à la blanchisserie', '', 'en cours'), lotHref(sid, r.date), body + info + noteLine(sid, r.date), items) });
      } else if (r.date >= addDays(today, -doneDays)) {
        const auto = r.status === 'auto';
        const dur = r.receivedOn ? Math.round((Date.parse(r.receivedOn) - Date.parse(r.pickedUpOn ?? r.date)) / 86400000) : null;
        const info = `<div class="lot-ret">${icon('check', 14)}Reçu le <b>${esc(formatDay(r.receivedOn))}</b> ${auto ? '<span class="mut">(date prévue, non confirmé)</span>' : '(confirmé)'}${dur != null ? ` · ${dur} j de traitement` : ''}</div>`;
        done.push({ sort: r.receivedOn ?? r.date, html: card(title, chip('ok', 'check', 'reçu', '', 'reçu'), lotHref(sid, r.date), body + info + washLine(sid, r.date) + noteLine(sid, r.date), items) });
      }
    }
    for (const p of plan.pickups) {
      if (!p.departures.length || !p.anchor || p.date < today || p.date >= end) continue;
      const st = pickupState(p, today, { pending: pendingSet.has(`${sid}:${p.date}`) });
      const reg = state.registry?.get(regKey(sid, p.date)) ?? null;
      const n = notes[`${sid}:${p.date}`];
      const gone = Boolean(reg) && p.date <= today; // enlevé aujourd'hui (confirmé ou d'office) : le retour peut déjà s'indiquer
      const ret = p.returnBy ? `Retour prévu au plus tard le <b>${esc(formatDay(p.returnBy))}</b>` : p.returnMode === 'none' ? 'Pas de date de retour demandée' : `Retour sans urgence, attendu vers le <b>${esc(formatDay(p.expectedReturn))}</b>`;
      const why = p.need ? `<details class="why"><summary>${icon('help', 14)}Pourquoi cette date ?</summary><ul>${needLines(p, { multi: plan.multi }).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>` : '';
      const body = stays(p.departures, plan.multi) + pickupLine(reg, p.date) + (gone && reg.returnedAt ? `<div class="lot-ret">${icon('check', 14)}Reçu le <b>${esc(formatDay(reg.returnedAt))}</b> (confirmé)</div>` : `<div class="lot-ret">${icon('undo', 14)}${ret}</div>${why}`)
        + (p.warnings.length ? `<div class="lm bad-t">${icon('alert', 14)}<span>${p.warnings.length > 1 ? `${p.warnings.length} alertes : ` : ''}${esc(p.warnings[0])}</span></div>` : '') + noteLine(sid, p.date);
      const items = lotMenuItems({ sid, date: p.date, today, reg, hist: gone ? reg : null, anchor: p.anchor, back, note: n });
      (gone ? atLaundry : upcoming).push({ sort: gone ? (reg.returnedAt ?? p.expectedReturn ?? p.date) : p.date, html: card(`${prefix}Enlèvement le ${esc(dmy(p.date))}`, pickupDoneChip(reg, p.date, today) || chip(st.tone, st.icon, st.label, '', SHORT_STATE[st.label] ?? `annonce le ${dm(p.notifyBy)}`), pickupHref(sid, p.anchor), body, items) });
    }
  }
  const section = (title, sub, list, desc = false) => (list.length
    ? `<h2 class="lots-h">${esc(title)} <span class="mut">${list.length}</span></h2>${sub ? `<p class="sub" style="margin:-4px 0 8px">${esc(sub)}</p>` : ''}<div class="card flat lots">${list.sort((a, b) => (desc ? b.sort.localeCompare(a.sort) : a.sort.localeCompare(b.sort))).map((c) => c.html).join('')}</div>`
    : '');
  const html = section('À la blanchisserie', 'Linge enlevé, en attente de retour.', atLaundry)
    + section('À enlever', 'Prochains ramassages et linge concerné.', upcoming)
    + section('Revenus', `${doneDays} derniers jours.`, done, true);
  return html || '<div class="card mut">Aucun lot de linge en cours ni prévu sur la période.</div>';
}

/** Écart admis entre l'enlèvement réel et la date prévue (jours, avant). */
const PICKUP_SLACK = 30;

/** Panneau d'un lot : enlèvement, retour, commentaire. */
async function pageLot(env, ctx) {
  const state = await loadState(env).catch((err) => ({ error: err }));
  if (state.error) return page(ctx, 'Lot', `<div class="card t-bad">${esc(lodgifyErrorText(state.error.message))}</div>`);
  const siteId = String(ctx.url.searchParams.get('site') ?? '');
  const date = String(ctx.url.searchParams.get('date') ?? '');
  const rawBack = String(ctx.url.searchParams.get('back') ?? '/stock?vue=lots');
  const back = BACK_OK.test(rawBack) ? rawBack : '/stock?vue=lots';
  const plan = state.plans.find((pl) => pl.site.id === siteId);
  if (!plan || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return page(ctx, 'Lot', '<h1>Lot introuvable</h1>');
  const { today } = state;
  const reg = state.registry.get(regKey(siteId, date)) ?? null;
  const upc = plan.pickups.find((x) => x.date === date);
  const hist = (plan.history ?? []).find((r) => r.date === date)
    ?? (reg && date <= today ? { ...reg, expectedReturn: upc?.expectedReturn ?? upc?.returnBy ?? date, status: reg.returnedAt ? 'received' : 'awaiting' } : null);
  const [notes, washes] = await Promise.all([loadNotes(env).catch(() => ({})), loadWashes(env).catch(() => ({}))]);
  const n = notes[`${siteId}:${date}`];
  const w = washes[`${siteId}:${date}`] ?? null;
  const qs = `site=${encodeURIComponent(siteId)}&date=${encodeURIComponent(date)}&back=${encodeURIComponent(back)}`;
  const pickup = !reg ? '<p class="mut">Ramassage pas encore annoncé : l’enlèvement se confirme une fois annoncé, le jour venu.</p>'
      : `<p>${date > today && !reg.pickedUpOn ? `Prévu le ${esc(formatDay(date))}. S’il est déjà parti en avance, indique la date :` : ''}${date > today && !reg.pickedUpOn ? '' : reg.pickedUpOn ? `Confirmé le <b>${esc(formatDay(reg.pickedUpOn))}</b>.` : 'Considéré comme fait à la date prévue (non confirmé).'}</p>
        <form method="post" action="/lot/enleve?${qs}" class="row" style="align-items:flex-end"><input type="hidden" name="mode" value="ok">
          <div><label style="margin-top:0">Enlevé le</label><input type="date" name="date" value="${esc(reg.pickedUpOn ?? (date > today ? today : date))}" min="${esc(addDays(date, -PICKUP_SLACK))}" max="${esc(today)}" style="width:auto"></div>
          <button class="primary">${icon('check', 16)}Enlèvement réalisé</button></form>
        ${reg.pickedUpOn ? `<form method="post" action="/lot/enleve?${qs}" style="margin-top:8px"><input type="hidden" name="mode" value="annuler"><button class="ghost small">${icon('undo', 16)}Annuler la confirmation</button></form>` : ''}`;
  const retour = !hist ? '<p class="mut">Le retour s’indique une fois le linge enlevé.</p>'
    : `<p>${hist.returnedAt ? `Reçu le <b>${esc(formatDay(hist.returnedAt))}</b> (confirmé).` : hist.status === 'auto' ? `Compté comme reçu le ${esc(formatDay(hist.receivedOn))} (date prévue, non confirmé).` : `Attendu le <b>${esc(formatDay(hist.expectedReturn))}</b>${hist.returnDelayTo ? ' (reporté)' : ''}.`}</p>
      <form method="post" action="/retour?${qs}" class="row" style="align-items:flex-end"><input type="hidden" name="mode" value="revenu">
        <div><label style="margin-top:0">Reçu le</label><input type="date" name="date" value="${esc(hist.returnedAt ?? today)}" min="${esc(date)}" max="${esc(today)}" style="width:auto"></div>
        <button class="primary">${icon('check', 16)}Retour reçu</button></form>
      <form method="post" action="/retour?${qs}" class="row" style="align-items:flex-end;margin-top:10px"><input type="hidden" name="mode" value="reporter"><input type="hidden" name="to" value="custom">
        <div><label style="margin-top:0">Pas reçu : nouvelle date attendue</label><input type="date" name="custom" min="${esc(addDays(today, 1))}" value="${esc(addDays(today, 1))}" style="width:auto"></div>
        <button>${icon('clock', 16)}Pas reçu</button></form>
      ${hist.returnedAt || hist.returnDelayTo ? `<form method="post" action="/retour?${qs}" style="margin-top:8px"><input type="hidden" name="mode" value="annuler"><button class="ghost small">${icon('undo', 16)}Revenir à la date prévue</button></form>` : ''}`;
  const body = `<h1>Lot du ${esc(formatDay(date))}</h1><p class="sub">${esc(plan.site.name)}</p>
    <div class="section" id="enlevement"><h3>Enlèvement</h3>${pickup}</div>
    <div class="section" id="retour"><h3>Retour</h3>${retour}</div>
    <div class="section" id="lessives"><h3>Lessives</h3>${washForm(plan.site, w, hist, today, qs)}</div>
    <div class="section" id="note"><h3>Commentaire</h3>
      <form method="post" action="/lot/note?${qs}"><textarea name="text" rows="4" maxlength="1000" placeholder="Ex. : 2 draps tachés, facture n°…">${esc(n?.text ?? '')}</textarea>
        <div class="actions"><button class="primary">${icon('check', 16)}Enregistrer</button>${n ? '<button class="ghost" name="text" value="">Effacer</button>' : ''}</div></form></div>`;
  return page(ctx, 'Lot', body);
}

/** Lignes proposées à la saisie : catalogue actuel, plus les prestations déjà saisies (prix figé). */
function washLines(site, w) {
  const out = (site.services ?? []).map((x) => ({ ...x, qty: 0 }));
  for (const l of w?.lines ?? []) {
    const cur = out.find((x) => x.id === l.id);
    if (cur) Object.assign(cur, { label: l.label, price: l.price, qty: l.qty });
    else out.push({ ...l });
  }
  return out;
}

function washForm(site, w, hist, today, qs) {
  if (!hist) return '<p class="mut">Les lessives se saisissent au retour du linge, d’après le ticket de la blanchisserie.</p>';
  const lines = washLines(site, w);
  if (!lines.length) return '<p class="mut">Aucune prestation définie : ajoute les tarifs de la blanchisserie dans <a href="/lieux">Configuration → Lieux</a>.</p>';
  const rows = lines.map((l) => `<div class="wash-l"><span><b>${esc(l.label)}</b><br><span class="mut small">${l.price ? `${eur(l.price)} l’unité` : 'prix à renseigner'}</span></span>
    <span class="stepper sm"><button type="button" data-d="-1" aria-label="Moins">−</button><input type="number" name="q_${esc(l.id)}" value="${l.qty}" min="0" max="99" inputmode="numeric" aria-label="${esc(l.label)}"><button type="button" data-d="1" aria-label="Plus">+</button></span></div>`).join('');
  const on = w?.on ?? (hist.receivedOn && hist.receivedOn <= today ? hist.receivedOn : today);
  return `${w ? `<p>${w.count} lessive${w.count > 1 ? 's' : ''} · <b>${eur(w.total)}</b> <span class="mut small">(ticket du ${esc(formatDay(w.on))}${w.by ? `, saisi par ${esc(w.by)}` : ''})</span></p>` : '<p class="mut">D’après le ticket laissé avec le linge propre.</p>'}
    <form method="post" action="/lot/lessives?${qs}">${rows}
      <div class="row" style="align-items:flex-end;margin-top:8px"><div><label style="margin-top:0">Date du ticket</label><input type="date" name="on" value="${esc(on)}" max="${esc(today)}" style="width:auto"></div>
      <button class="primary">${icon('check', 16)}Enregistrer</button>${w ? '<button class="ghost" name="clear" value="1">Effacer</button>' : ''}</div>
      <p class="mut small">${site.billingBasis === 'pickup' ? 'La facture mensuelle regroupe les lots par date d’enlèvement' : 'Le mois du ticket sert au rapprochement avec la facture mensuelle'} (Linge → Statistiques).</p></form>`;
}

async function postWashes(env, ctx, form) {
  const siteId = String(ctx.url.searchParams.get('site') ?? '');
  const date = String(ctx.url.searchParams.get('date') ?? '');
  const rawBack = String(ctx.url.searchParams.get('back') ?? '/stock?vue=lots');
  const back = BACK_OK.test(rawBack) ? rawBack : '/stock?vue=lots';
  const config = await loadConfig(env);
  const site = config.sites.find((x) => x.id === siteId);
  if (!site || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return redirect(back, 'Lot inconnu', 'err');
  const today = todayIn(env.TZ || 'Europe/Paris');
  const on = /^\d{4}-\d{2}-\d{2}$/.test(String(form.get('on') ?? '')) && String(form.get('on')) <= today ? String(form.get('on')) : today;
  const cur = (await loadWashes(env))[`${siteId}:${date}`] ?? null;
  const lines = form.get('clear') ? [] : washLines(site, cur).map((l) => ({ ...l, qty: form.get(`q_${l.id}`) }));
  const rec = await saveWashes(env, siteId, date, { lines, on, by: ctx.user });
  const what = rec ? `Lessives du lot du ${formatDay(date)} (${site.name}) : ${rec.lines.map((l) => `${l.qty} × ${l.label}`).join(', ')} = ${rec.total.toFixed(2).replace('.', ',')} €` : `Lessives du lot du ${formatDay(date)} (${site.name}) effacées`;
  await saveConfig(env, config, { by: ctx.user, what });
  return redirect(back, rec ? `${rec.count} lessive${rec.count > 1 ? 's' : ''} enregistrée${rec.count > 1 ? 's' : ''} · ${eur(rec.total)}` : 'Lessives effacées');
}

async function postInvoice(env, ctx, form) {
  const siteId = String(ctx.url.searchParams.get('site') ?? '');
  const month = String(ctx.url.searchParams.get('mois') ?? '');
  const config = await loadConfig(env);
  const site = config.sites.find((x) => x.id === siteId);
  if (!site || !/^\d{4}-\d{2}$/.test(month)) return redirect('/stock?vue=stats', 'Mois inconnu', 'err');
  const rec = await saveInvoice(env, siteId, month, { amount: String(form.get('amount') ?? '').trim(), note: form.get('note'), by: ctx.user });
  await saveConfig(env, config, { by: ctx.user, what: rec ? `Facture blanchisserie ${month} (${site.name}) : ${rec.amount.toFixed(2).replace('.', ',')} €` : `Facture blanchisserie ${month} (${site.name}) effacée` });
  return redirect('/stock?vue=stats', rec ? `Facture de ${month} enregistrée` : `Facture de ${month} effacée`);
}

async function postPickupDone(env, ctx, form) {
  const siteId = String(ctx.url.searchParams.get('site') ?? '');
  const date = String(ctx.url.searchParams.get('date') ?? '');
  const today = todayIn(env.TZ || 'Europe/Paris');
  const iso = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : null);
  try {
    let msg;
    if (form.get('mode') === 'annuler') {
      await setPickupDone(env, siteId, date, { clear: true }, ctx.user);
      msg = `Enlèvement du ${formatDay(date)} : confirmation annulée`;
    } else {
      const d = iso(form.get('date')) ?? (date > today ? today : date);
      if (d > today) return redirect('/stock?vue=lots', 'L’enlèvement ne peut pas être confirmé à l’avance', 'err');
      if (d < addDays(date, -PICKUP_SLACK) || d > addDays(date, 60)) return redirect('/stock?vue=lots', `Date trop éloignée du ramassage prévu (${formatDay(date)})`, 'err');
      await setPickupDone(env, siteId, date, { pickedUpOn: d }, ctx.user);
      msg = `Enlèvement du ${formatDay(date)} confirmé${d !== date ? ` (fait le ${formatDay(d)})` : ''}`;
    }
    await saveConfig(env, await loadConfig(env), { by: ctx.user, what: msg });
    return redirect('/stock?vue=lots', msg);
  } catch (err) {
    return redirect('/stock?vue=lots', err.message, 'err');
  }
}

/** Vue semaine : 7 jours avec un point par type d'événement, détail du jour choisi. */
function weekHtml(state, windows, start, selected, show, items, link) {
  const { today } = state;
  const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const sel = dates.includes(selected) ? selected : dates.includes(today) ? today : dates[0];
  const multi = windows.length > 1;
  const byDay = (date) => windows.map(({ plan, days }) => ({ plan, d: days.find((x) => x.date === date) })).filter((x) => x.d);
  const dotsFor = (date) => {
    const dots = new Set();
    for (const { plan, d } of byDay(date)) {
      if (show.has('ramassages') && d.pickups.length) dots.add('w');
      if (show.has('ramassages') && d.returns.length) dots.add('o');
      if (show.has('ramassages') && d.deadlines.length) dots.add('i');
      if (show.has('annonces') && d.announces.length) dots.add('a');
      if (show.has('alertes') && d.alerts.length) dots.add('r');
      if (show.has('sejours') && (d.arrivals.length || d.departures.length)) dots.add('n');
      if (show.has('sms') && manualOf(state, plan.site.id, date).length) dots.add('i');
      if (show.has('menage') && rotationsOf(state, plan.site.id, date).length) dots.add(rotationsOf(state, plan.site.id, date).some((r) => !r.covered) ? 'r' : 'm');
      if (closureOn(date, plan.rules)) dots.add('c');
    }
    return [...dots];
  };
  const strip = dates.map((date) => {
    const off = !windows.some(({ plan }) => isLaundryDay(date, plan.rules));
    const dots = dotsFor(date);
    return `<a class="dd${date === sel ? ' sel' : ''}${off ? ' off' : ''}${date === today ? ' today' : ''}" href="${link({ jour: date })}" aria-label="${esc(formatDay(date))}${dots.length ? `, ${dots.length} type(s) d’événement` : ''}"${date === sel ? ' aria-current="date"' : ''}>
      ${DOW[new Date(`${date}T12:00:00Z`).getUTCDay()]}<b>${Number(date.slice(8))}</b><span class="dots">${dots.map((k) => `<span class="k-${k}"></span>`).join('')}</span></a>`;
  }).join('');
  const rows = [];
  for (const { plan, d } of byDay(sel)) {
    const sid = plan.site.id;
    const tag = multi ? `${plan.site.name} · ` : '';
    const row = (tone, ic, title, sub, href) => {
      const inner = `<span class="tile t-${tone}">${icon(ic, 18)}</span><div class="grow"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>${href ? `<span class="mut">${icon('arrow', 16)}</span>` : ''}`;
      rows.push(href ? `<a class="wrow" href="${href}" data-drawer>${inner}</a>` : `<div class="wrow">${inner}</div>`);
    };
    if (show.has('ramassages')) {
      for (const p of d.pickups) { const st = pickupState(p, today); row(st.tone, 'truck', 'Ramassage', `${tag}${st.label}${p.returnBy ? ` · retour avant le ${formatDay(p.returnBy)}` : ''}`, p.anchor ? pickupHref(sid, p.anchor) : ''); }
      for (const r of d.returns) { const past = !r.departures; row(past && r.returnDelayTo ? 'warn' : 'ok', 'undo', `Retour attendu${past && r.returnDelayTo ? ' (reporté)' : ''}`, `${tag}lot du ${formatDay(r.date)}`, past ? returnHref(sid, r.date) : r.anchor ? pickupHref(sid, r.anchor) : ''); }
      for (const p of d.deadlines) row('info', 'clock', 'Retour limite', `${tag}lot du ${formatDay(p.date)}`, p.anchor ? pickupHref(sid, p.anchor) : '');
    }
    if (show.has('annonces')) for (const p of d.announces) row('warn', 'send', `Annonce du ramassage du ${formatDay(p.date)}`, `${tag}${depCount(p).slice(0, -3)}`, p.anchor ? pickupHref(sid, p.anchor) : '');
    if (show.has('sejours')) {
      for (const st of d.departures) row('neutral', 'arrow', `Départ · ${st.setup.guests} pers.`, `${tag}${st.propertyName}`, '');
      for (const st of d.arrivals) row('info', 'home', `Arrivée · ${st.setup.guests} pers.${st.setup.assumed ? ' (inconnu)' : ''}`, `${tag}${st.propertyName}`, '');
    }
    if (show.has('lits') && d.preps.length) row('neutral', 'shirt', 'Lits préparés', `${tag}${d.preps.map((x) => x.propertyName).join(', ')}`, '');
    if (show.has('sms')) {
      for (const m of manualOf(state, sid, sel)) rows.push(`<a class="wrow" href="${manualHref(m)}" data-drawer><span class="tile t-info">${icon('send', 18)}</span><div class="grow"><b>${esc(`SMS manuel → ${m.toName}`)}</b><small>${esc(`${m.subject} · envoyé le ${new Date(m.at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`)}</small></div><span class="mut">${icon('arrow', 16)}</span></a>`);
    }
    if (show.has('menage')) {
      for (const r of rotationsOf(state, sid, sel)) {
        const inner = `<span class="tile t-${rotTone(r)}">${icon('broom', 18)}</span><div class="grow"><b>${esc(`Ménage · ${r.label} · ${r.staffName || 'personne'}`)}</b><small>${esc(`${tag}départ ${r.departTime}${r.next ? (r.next.sameDay ? ` · arrivée ${r.next.arriveTime} (${r.next.guests} pers.)` : ` · arrivée suivante ${formatDay(r.next.arrival)}`) : ''}${r.staffId && r.sms && r.sms.short !== 'off' ? ` · SMS ${r.sms.label}` : ''}`)}</small></div><span class="mut">${icon('arrow', 16)}</span>`;
        rows.push(`<a class="wrow" href="/menage">${inner}</a>`);
      }
    }
    const c = closureOn(sel, plan.rules);
    if (c) row('warn', 'pause', 'Blanchisserie indisponible', `${tag}jusqu’au ${formatDay(c.to)}${c.label ? ` · ${c.label}` : ''}`, '');
    if (show.has('alertes')) for (const a of d.alerts) row(a.level, 'alert', a.text.charAt(0).toUpperCase() + a.text.slice(1), tag.replace(/ · $/, ''), '');
  }
  return `<div class="card flat week"><div class="wk">${strip}</div>
    <div class="wdet"><h3>${esc(formatDay(sel))}</h3>${rows.join('') || '<p class="mut">Rien de prévu ce jour-là.</p>'}</div></div>
    <div class="legend"><span><i class="k-w"></i>ramassage</span><span><i class="k-o"></i>retour</span><span><i class="k-i"></i>retour limite</span><span><i class="k-a"></i>annonce</span><span><i class="k-m"></i>ménage</span><span><i class="k-c"></i>indisponible</span><span><i class="k-r"></i>alerte</span></div>
    <script>(function(){var w=document.querySelector('.wk'),x=null;if(!w)return;w.addEventListener('touchstart',function(e){x=e.touches[0].clientX;},{passive:true});
      w.addEventListener('touchend',function(e){if(x===null)return;var dx=e.changedTouches[0].clientX-x;x=null;if(Math.abs(dx)>50){var k=document.querySelector('[data-key="'+(dx<0?'ArrowRight':'ArrowLeft')+'"]');if(k)k.click();}});})();</script>`;
}

// --- Calendrier -------------------------------------------------------------------------

async function pageCalendar(env, ctx, created = null) {
  const tz = env.TZ || 'Europe/Paris';
  const [config, tokens] = await Promise.all([loadConfig(env), listTokens(env)]);
  const scopeName = (scope) => (scope === 'all' ? 'Tous les lieux' : config.sites.find((s) => s.id === scope)?.name ?? `${scope} (lieu supprimé)`);
  const rows = tokens.map((t) => `<tr><td>${esc(t.label)}</td><td>${esc(scopeName(t.scope))}</td>
    <td class="mut">${esc(dt(t.createdAt, tz))}<br>${esc(t.createdBy ?? '')}</td><td class="mut">${t.lastUsedAt ? esc(dt(t.lastUsedAt, tz)) : 'jamais'}</td>
    <td><form method="post" action="/calendrier/revoquer?id=${esc(t.id)}"><button class="danger">Révoquer</button></form></td></tr>`).join('');
  const options = ['<option value="all">Tous les lieux</option>', ...config.sites.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`)].join('');
  const fresh = created ? (() => {
    const address = `${ctx.calendarBase || 'http://<adresse-du-module>:8100'}/calendrier/${created.token}.ics`;
    const lan = ctx.calendarLan;
    return `<div class="card ok"><h3>Abonnement « ${esc(created.record.label)} » créé</h3>
      <p>Copie cette adresse maintenant : elle ne sera plus jamais affichée (seule son empreinte est conservée).</p>
      <pre style="word-break:break-all">${esc(address)}</pre>
      ${lan ? `<div class="actions"><a href="${esc(address.replace(/^https?:/, 'webcal:'))}"><button type="button" class="primary">S’abonner sur cet appareil</button></a></div>
      <p class="mut">Accessible depuis ton réseau local. iPhone : Réglages → Calendrier → Comptes → Ajouter un compte → Autre → Calendrier avec abonnement.</p>`
    : `<p class="mut">Dans Home Assistant : Paramètres → Appareils et services → Ajouter une intégration → « Calendrier distant » (Remote Calendar), puis colle cette adresse. Le calendrier apparaît dans le panneau Calendrier et l’application Home Assistant.</p>`}</div>`;
  })() : '';
  return page(ctx, 'Calendrier', `<h1>Calendrier par abonnement</h1>
    <p class="sub">Ramassages, dates limites de retour du linge propre et annonces prévues. Une adresse par abonné, révocable à tout moment.
    ${ctx.calendarLan ? 'Les adresses sont accessibles depuis ton réseau local (option « Adresse du calendrier »).' : 'Les adresses servent à l’intégration « Calendrier distant » de Home Assistant. Pour s’abonner depuis un téléphone sur ton réseau local, active le port du calendrier et renseigne l’option « Adresse du calendrier » du module (voir l’aide).'}</p>
    ${fresh}
    <h2>Abonnements</h2>${tokens.length ? `<div class="card scroll"><table><tr><th>Nom</th><th>Lieux</th><th>Créé</th><th>Dernière lecture</th><th></th></tr>${rows}</table></div>` : '<div class="card mut">Aucun abonnement.</div>'}
    <form method="post" action="/calendrier/nouveau" class="card"><h3>Nouvel abonnement</h3>
      <div class="fields"><div><label>Nom (pour s’y retrouver)</label><input name="label" placeholder="Home Assistant, iPhone…" required></div>
      <div><label>Lieux</label><select name="scope">${options}</select></div></div>
      <div class="actions"><button class="primary">Créer l’adresse</button></div></form>`);
}

async function postNewToken(env, ctx, form) {
  const config = await loadConfig(env);
  const scope = String(form.get('scope') ?? 'all');
  if (scope !== 'all' && !config.sites.some((s) => s.id === scope)) return redirect('/calendrier', 'Lieu inconnu', 'err');
  const created = await createToken(env, { label: form.get('label'), scope, by: ctx.user });
  await saveConfig(env, config, { by: ctx.user, what: `Abonnement calendrier créé : ${created.record.label}` });
  return pageCalendar(env, ctx, created);
}

async function postRevokeToken(env, ctx) {
  const found = await revokeToken(env, String(ctx.url.searchParams.get('id') ?? ''));
  if (!found) return redirect('/calendrier', 'Abonnement inconnu', 'err');
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: `Abonnement calendrier révoqué : ${found.label}` });
  return redirect('/calendrier', `Abonnement « ${found.label} » révoqué`);
}

// --- Réglages généraux ------------------------------------------------------------------

function brevoCard(g, result) {
  let out = '';
  if (result?.error) {
    out = `<div class="card t-bad" style="margin-top:12px"><div class="row">${icon('alert', 18)}<b>${esc(result.title)}</b></div><p style="margin:6px 0 0">${esc(brevoErrorText(result.error))}</p></div>`;
  } else if (result?.check) {
    const c = result.check;
    const yes = (v, ok, ko, unknown) => (v === null ? chip('neutral', 'help', unknown) : v ? chip('ok', 'check', ok) : chip('bad', 'alert', ko));
    out = `<div class="card t-ok" style="margin-top:12px"><div class="row">${icon('check', 18)}<b>Clé Brevo valide</b></div></div>
      <table style="margin-top:4px"><tr><td>Compte</td><td>${esc(c.email ?? '—')}${c.company ? ` · ${esc(c.company)}` : ''}</td></tr>
      <tr><td>Offre et crédits</td><td>${c.plans.map((pl) => `${esc(pl.type)}${pl.credits !== undefined ? ` · ${esc(String(pl.credits))} ${esc(pl.creditsType === 'sendLimit' ? 'envois' : 'crédits')}` : ''}`).join('<br>') || '—'}</td></tr>
      <tr><td>Adresse d’expédition</td><td>${esc(c.from || 'non renseignée')} ${c.from ? yes(c.senderActive, 'expéditeur actif', 'expéditeur inactif', 'pas déclarée comme expéditeur') : ''}</td></tr>
      <tr><td>Domaine ${esc(c.domain || '')}</td><td>${c.domain ? yes(c.domainAuthenticated, 'authentifié (DKIM)', 'non authentifié', 'absent de Brevo') : '—'}</td></tr></table>
      ${c.domainAuthenticated === false || (c.domainAuthenticated === null && c.senderActive === null && c.from) ? '<p class="mut">Sans domaine authentifié ni expéditeur validé, Brevo refusera l’envoi ou les mails risquent d’arriver en spam.</p>' : ''}`;
  } else if (result?.sent) {
    out = `<div class="card t-ok" style="margin-top:12px"><div class="row">${icon('send', 18)}<b>Mail de test accepté par Brevo</b></div>
      <p style="margin:6px 0 0">Envoyé à ${esc(result.sent.to)}${result.sent.messageId ? ` · identifiant ${esc(result.sent.messageId)}` : ''}. Vérifie ta boîte (et les indésirables) dans quelques instants.</p></div>`;
  }
  return fold('Tester Brevo', 'vérifier la clé API et l’expéditeur, ou envoyer un mail de test', `
    <p class="mut" style="margin:0 0 8px">Vérifie la clé API et l’expéditeur sans rien envoyer, ou envoie un vrai mail de test (enregistré dans le Journal).</p>
    <div class="row" style="align-items:flex-end">
      <form method="post" action="/reglages/brevo/verifier"><button>${icon('check', 16)}Vérifier la connexion</button></form>
      <form method="post" action="/reglages/brevo/test" class="row grow" style="align-items:flex-end">
        <div class="grow" style="min-width:220px"><label style="margin-top:0">Envoyer un mail de test à</label><input type="email" name="to" required value="${esc(result?.sent?.to ?? g.alertTo[0] ?? g.mailFrom ?? '')}" placeholder="toi@exemple.fr"></div>
        <button class="primary">${icon('send', 16)}Envoyer le test</button></form>
    </div>${out}`, { id: 'brevo', open: Boolean(out) });
}

async function haCard(env, g, result) {
  const h = g.ha;
  if (!haAvailable(env)) {
    return `<div class="card" id="ha"><h3>Home Assistant</h3><p class="mut" style="margin:4px 0 0">API Home Assistant indisponible : le module doit tourner dans Home Assistant (option <code>homeassistant_api</code>). Notifications, boutons d’action, événements et capteurs désactivés.</p></div>`;
  }
  let services = [];
  let err = '';
  try { services = await notifyServices(env); } catch (e) { err = e.message; }
  if (h.service && !services.includes(h.service)) services.unshift(h.service);
  const res = result?.ha;
  const nOn = Object.keys(HA_NOTIFY).filter((k) => h.notify[k]).length;
  return fold('Home Assistant', h.service ? `${esc(h.service)} · ${nOn} notification${nOn > 1 ? 's' : ''} activée${nOn > 1 ? 's' : ''}` : 'aucune notification', `<form method="post" action="/reglages/ha">
    <p class="mut" style="margin:0 0 8px">Notifications sur ton téléphone (avec boutons : envoyer le correctif, acquitter, linge revenu…), événements <code>lodgify_laundry_*</code> pour tes automatisations et capteurs <code>sensor.blanchisserie_*</code> pour tes tableaux de bord.</p>
    ${err ? `<div class="card t-warn">${esc(err)}</div>` : ''}
    ${res ? `<div class="card ${res.ok ? 't-ok' : 't-bad'}" style="margin:8px 0">${icon(res.ok ? 'check' : 'alert', 16)} ${esc(res.message)}</div>` : ''}
    <div class="fields"><div><label>Service de notification</label><select name="service"><option value="">Aucun (pas de notification)</option>
      ${services.map((x) => `<option value="${esc(x)}" ${x === h.service ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <p class="mut small" style="margin:4px 0 0">Par exemple <code>notify.mobile_app_iphone</code> pour l’application Home Assistant de ton téléphone.</p></div></div>
    <label>Me notifier pour</label>
    ${Object.entries(HA_NOTIFY).map(([k, v]) => `<label class="inline"><input type="checkbox" name="n_${k}" ${h.notify[k] ? 'checked' : ''}> ${esc(v)}</label>`).join('<br>')}
    <label>Options</label>
    <label class="inline"><input type="checkbox" name="actions" ${h.actions ? 'checked' : ''}> Boutons d’action dans les notifications (application mobile)</label><br>
    <label class="inline"><input type="checkbox" name="events" ${h.events ? 'checked' : ''}> Événements <code>lodgify_laundry_*</code></label><br>
    <label class="inline"><input type="checkbox" name="sensors" ${h.sensors ? 'checked' : ''}> Capteurs <code>sensor.blanchisserie_*</code></label>
    <div class="actions"><button class="primary">${icon('check', 16)}Enregistrer</button><button formaction="/reglages/ha/test" ${h.service ? '' : 'disabled title="Choisis et enregistre d’abord un service"'}>${icon('send', 16)}Envoyer une notification de test</button></div>
  </form>`, { id: 'ha', open: Boolean(res) });
}

async function pageSettings(env, ctx, result = null) {
  const { general: g } = await loadConfig(env);
  return page(ctx, 'Réglages', `<h1>Réglages généraux</h1>${brevoCard(g, result)}${await haCard(env, g, result)}
    ${fold('Mails et correctifs', `${esc(g.mailFrom || 'expéditeur non renseigné')} · annonces de ${g.sendFrom} h à ${g.sendUntil} h · correctifs ${g.correctionMode === 'review' ? 'à valider' : 'automatiques'}`, `<form method="post" action="/reglages"><div class="fields">
      <div><label>Adresse d’expédition (domaine authentifié chez Brevo)</label><input name="mailFrom" value="${esc(g.mailFrom)}" required></div>
      <div><label>Nom d’expéditeur</label><input name="mailFromName" value="${esc(g.mailFromName)}"></div>
      <div><label>Alertes (« point à vérifier ») envoyées à</label><input name="alertTo" value="${esc(g.alertTo.join(', '))}"></div>
      <div><label>Annonces à partir de (heure)</label>${num('sendFrom', g.sendFrom, 'max="23"')}</div>
      <div><label>Annonces jusqu’à (heure, exclue)</label>${num('sendUntil', g.sendUntil, 'max="24"')}</div>
    </div>
    <label class="inline" style="margin-top:12px"><input type="checkbox" name="includeTentative" ${g.includeTentative ? 'checked' : ''}> Compter aussi les réservations provisoires (tentative)</label>
    <h3 style="margin-top:18px">Correctifs</h3><p class="mut" style="margin:4px 0">Quand un ramassage déjà annoncé change (réservation, ajustement, fusion).</p>
    <label class="inline"><input type="radio" name="correctionMode" value="auto" ${g.correctionMode !== 'review' ? 'checked' : ''}> Envoyés automatiquement au passage suivant</label><br>
    <label class="inline"><input type="radio" name="correctionMode" value="review" ${g.correctionMode === 'review' ? 'checked' : ''}> À valider : ils attendent dans « À faire » jusqu’à ce que tu cliques sur « Envoyer le correctif » (les annulations restent automatiques)</label>
    <div class="actions"><button class="primary">Enregistrer</button></div></form>`, { id: 'mails' })}`);
}

async function postHa(env, ctx, form) {
  const config = await loadConfig(env);
  config.general.ha = {
    service: String(form.get('service') ?? ''),
    notify: Object.fromEntries(Object.keys(HA_NOTIFY).map((k) => [k, form.get(`n_${k}`) === 'on'])),
    actions: form.get('actions') === 'on',
    events: form.get('events') === 'on',
    sensors: form.get('sensors') === 'on',
  };
  await saveConfig(env, config, { by: ctx.user, what: 'Intégration Home Assistant', details: config.general.ha });
  if (config.general.ha.sensors) {
    loadState(env).then((st) => publishSensors(env, st)).catch(() => {});
  }
  return redirect('/reglages', 'Intégration Home Assistant enregistrée');
}

async function postHaTest(env, ctx) {
  const config = await loadConfig(env);
  const svc = config.general.ha.service;
  try {
    await haNotify(env, svc, {
      title: 'Blanchisserie : test', message: `Les notifications de Lodgify Laundry arrivent bien${ctx.user ? ` (test demandé par ${ctx.user})` : ''}.`,
      tag: 'll-test', actions: config.general.ha.actions ? [{ action: 'LL|TEST', title: 'Bouton de test' }] : [],
    });
    return pageSettings(env, ctx, { ha: { ok: true, message: `Notification envoyée via ${svc}. Touche-la : elle ouvre le panneau Blanchisserie (${await resolvePanelUrl(env)}).` } });
  } catch (err) {
    return pageSettings(env, ctx, { ha: { ok: false, message: err.message } });
  }
}

async function postBrevoCheck(env, ctx) {
  const { general } = await loadConfig(env);
  try {
    return pageSettings(env, ctx, { check: await checkBrevo(env, general) });
  } catch (err) {
    return pageSettings(env, ctx, { error: err.message, title: 'Connexion à Brevo impossible' });
  }
}

async function postBrevoTest(env, ctx, form) {
  const { general } = await loadConfig(env);
  const to = emails(form.get('to'))[0];
  if (!to) return pageSettings(env, ctx, { error: 'Adresse de destination invalide', title: 'Mail de test non envoyé' });
  try {
    const r = await sendTestMail(env, general, to, ctx.user);
    return pageSettings(env, ctx, { sent: { to, messageId: r.messageId } });
  } catch (err) {
    return pageSettings(env, ctx, { error: err.message, title: 'Mail de test refusé' });
  }
}

async function postSettings(env, ctx, form) {
  const config = await loadConfig(env);
  config.general = {
    mailFrom: form.get('mailFrom'),
    mailFromName: form.get('mailFromName'),
    alertTo: emails(form.get('alertTo')),
    sendFrom: form.get('sendFrom'),
    sendUntil: form.get('sendUntil'),
    includeTentative: form.get('includeTentative') === 'on',
    correctionMode: form.get('correctionMode') === 'review' ? 'review' : 'auto',
  };
  await saveConfig(env, config, { by: ctx.user, what: 'Réglages généraux', details: config.general });
  return redirect('/reglages', 'Réglages enregistrés');
}

// --- Journal ------------------------------------------------------------------------------

async function pageJournal(env, ctx) {
  const tz = env.TZ || 'Europe/Paris';
  const smsButton = `<a class="btn" href="/sms?retour=%2Fjournal">${icon('send', 16)}Envoyer un SMS</a>`;
  const [log, configLog] = await Promise.all([loadLog(env), loadConfigLog(env)]);
  const kinds = { annonce: 'ok', correctif: 'info', annulation: 'warn', alerte: 'bad', test: 'neutral' };
  const MENAGE_KINDS = { 'menage-reminder': 'rappel ménage', 'menage-change': 'changement ménage', 'menage-cancel': 'annulation ménage', 'menage-test': 'test ménage', 'sms-manuel': 'SMS manuel' };
  const kindOf = (k) => MENAGE_KINDS[k] ?? String(k ?? '').replace(/-sms$/, '');
  const sent = log.length ? log.map((e) => {
    const track = e.messageId
      ? `<a class="btn small ghost" href="/journal/suivi?k=${encodeURIComponent(e.key)}" data-drawer>${icon('clock', 14)}Suivi</a>`
      : '';
    const st = e.failed ? chip('bad', 'alert', 'non envoyé', '', 'échec')
      : e.status ? chip(e.status.tone, e.status.tone === 'ok' ? 'check' : e.status.tone === 'bad' ? 'alert' : 'clock', e.status.label, e.checkedAt ? `vérifié ${dt(e.checkedAt, tz)}` : '', e.status.label)
      : e.messageId ? chip('neutral', 'clock', 'envoyé', 'Touche Suivi pour voir où il en est', 'envoyé') : '';
    return `<div class="card"><div class="row">${badge(kinds[kindOf(e.kind)] ?? 'info', kindOf(e.kind))}${e.channel === 'sms' ? badge('neutral', 'SMS') : ''}${st}
    <span class="mut grow">${esc(dt(e.at, tz))}${e.siteName ? ` · ${esc(e.siteName)}` : ''} · ${esc((e.to || []).join(', '))}</span>${track}</div>
    <details><summary>${esc(e.subject)}</summary><pre>${esc(e.text)}</pre></details></div>`;
  }).join('') : '<div class="card mut">Aucun envoi.</div>';
  const changes = configLog.length ? `<div class="card scroll"><table><tr><th>Date</th><th>Par</th><th>Modification</th></tr>
    ${configLog.map((c) => `<tr><td>${esc(dt(c.at, tz))}</td><td>${esc(c.by)}</td><td>${esc(c.what)}${c.details?.changes
      ? `<br><span class="mut">${Object.entries(c.details.changes).map(([k, [a, b]]) => `${esc(k)} : ${a} → ${b}`).join(' · ')}${c.details.reason ? ` — ${esc(c.details.reason)}` : ''}</span>` : ''}</td></tr>`).join('')}
    </table></div>` : '<div class="card mut">Aucune modification.</div>';
  return page(ctx, 'Journal', `<div class="head"><h1>Journal</h1>${smsButton}</div><h2>Envois (90 jours ; SMS : 12 mois)</h2>${sent}${configLog.length ? fold('Modifications de configuration', `${configLog.length} · dernière le ${esc(dt(configLog[0].at, tz))} : ${esc(configLog[0].what)}`, changes) : `<h2>Modifications de configuration</h2>${changes}`}`);
}

/** Suivi d'un envoi : parcours chez Brevo (accepté, délivré, ouvert, rejeté…). */
async function pageDelivery(env, ctx) {
  const tz = env.TZ || 'Europe/Paris';
  const key = String(ctx.url.searchParams.get('k') ?? '');
  if (!key.startsWith(LOG_PREFIX)) return page(ctx, 'Suivi', '<h1>Envoi introuvable</h1>');
  let result;
  let error = '';
  try {
    result = await deliveryEvents(env, key);
  } catch (err) {
    error = brevoErrorText(err.message);
    result = { entry: await env.STATE.get(key, 'json'), events: [], status: null };
  }
  const { entry, events, status, diag = '' } = result;
  if (!entry) return page(ctx, 'Suivi', '<h1>Envoi introuvable</h1>');
  const sms = entry.channel === 'sms';
  const byWho = new Map();
  for (const e of events) (byWho.get(e.who) ?? byWho.set(e.who, []).get(e.who)).push(e);
  const timeline = (list) => `<ol class="dl-tl">${list.map((e) => `<li class="t-${e.tone}"><b>${esc(e.label)}</b><span class="mut small">${esc(dt(e.date, tz))}</span>${e.reason ? `<span class="small">${esc(e.reason)}</span>` : ''}${e.reply ? `<span class="small">« ${esc(e.reply)} »</span>` : ''}</li>`).join('')}</ol>`;
  const body = events.length
    ? [...byWho].map(([who, list]) => `${byWho.size > 1 || who ? `<h3 style="margin:14px 0 4px">${esc(who || 'Destinataire')}</h3>` : ''}${timeline(list)}`).join('')
    : `<p class="mut">${error ? '' : (sms ? 'Brevo n’a pas encore publié les événements de ce SMS. Son API les rend disponibles avec du retard (souvent le lendemain), alors que son site les affiche tout de suite : l’état se mettra à jour tout seul, l’application revérifie chaque heure pendant 3 jours.' : 'Brevo n’a encore rien remonté pour cet envoi. Les événements apparaissent en général en quelques secondes (l’ouverture, seulement quand le destinataire ouvre le mail et que son logiciel charge les images).')}</p>`;
  const diagHtml = diag ? `<p class="mut small">${esc(diag)}</p>` : '';
  return page(ctx, 'Suivi de l’envoi', `<h1>${sms ? 'SMS' : 'Mail'} du ${esc(dt(entry.at, tz))}</h1>
    <p class="sub">${esc((entry.to || []).join(', '))}${status ? ` · ${chip(status.tone, status.tone === 'ok' ? 'check' : status.tone === 'bad' ? 'alert' : 'clock', status.label)}` : ''}</p>
    ${error ? `<div class="card t-bad">${esc(error)}</div>` : ''}
    <div class="card">${body}${diagHtml}</div>
    ${sms && entry.smsCount ? `<p class="mut small">${entry.smsCount} SMS facturé(s)${entry.remainingCredits != null ? ` · crédits restants après l’envoi : ${esc(String(entry.remainingCredits))}` : ''}.</p>` : ''}
    ${sms ? '' : '<p class="mut small">« Ouvert » dépend du logiciel du destinataire (images chargées) : un mail délivré mais jamais « ouvert » peut très bien avoir été lu.</p>'}
    <details><summary>${esc(entry.subject)}</summary><pre>${esc(entry.text)}</pre></details>
    <p class="mut small">Identifiant Brevo : <code>${esc(entry.messageId)}</code></p>`);
}

// --- Actions ---------------------------------------------------------------------------------

async function postRun(env, ctx) {
  try {
    const report = await tracked(env, `manuel (${ctx.user})`, new Date(), { force: true });
    const n = report.sites.reduce((s, x) => s + x.announced.length + x.corrected.length + x.cancelled.length, 0);
    return redirect('/', n ? `${n} envoi(s) effectué(s)` : 'Passage effectué, rien à envoyer');
  } catch (err) {
    return redirect('/', err.message, 'err');
  }
}

const REFRESH_BACK = new Set(['/', '/planning', '/stock']);

async function postRefresh(env, ctx, form) {
  const back = REFRESH_BACK.has(String(form.get('back') ?? '')) ? String(form.get('back')) : '/';
  try {
    const state = await loadState(env, new Date(), { fresh: true });
    return redirect(back, `Données Lodgify actualisées : ${state.bookings.length} réservation(s)`);
  } catch (err) {
    return redirect(back, lodgifyErrorText(err.message), 'err');
  }
}

async function postAck(env, ctx, form) {
  const id = String(form.get('id') ?? '');
  if (!/^[0-9a-f]{8}$/.test(id)) return redirect('/', 'Alerte inconnue', 'err');
  const text = String(form.get('text') ?? '').slice(0, 500);
  await ackAlert(env, id, { by: ctx.user, text, site: String(form.get('site') ?? '').slice(0, 60) });
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: `Alerte acquittée : ${text}` });
  return redirect('/', 'Alerte ignorée : elle reviendra si elle change');
}

async function postSnooze(env, ctx, form) {
  const id = String(form.get('id') ?? '');
  if (!/^[0-9a-f]{8}$/.test(id)) return redirect('/', 'Alerte inconnue', 'err');
  // Jusqu'à demain 7 h (heure de Paris, approximée à l'heure locale du module)
  const tz = env.TZ || 'Europe/Paris';
  const now = new Date();
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now));
  const ttl = Math.max(3600, ((24 - h) + 7) * 3600);
  await ackAlert(env, id, { by: ctx.user, text: String(form.get('text') ?? '').slice(0, 500), site: String(form.get('site') ?? '').slice(0, 60), ttl, until: new Date(Date.now() + ttl * 1000).toISOString() });
  return redirect('/', 'Alerte reportée à demain matin');
}

async function postUnack(env, ctx, form) {
  const id = String(form.get('id') ?? '');
  if (!/^[0-9a-f]{8}$/.test(id)) return redirect('/', 'Alerte inconnue', 'err');
  await unackAlert(env, id);
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: 'Alerte réactivée' });
  return redirect('/', 'Alerte réactivée');
}

async function postSendNow(env, ctx) {
  try {
    const r = await sendPickupNow(env, { siteId: ctx.url.searchParams.get('site'), anchor: ctx.url.searchParams.get('anchor') });
    await saveConfig(env, await loadConfig(env), { by: ctx.user, what: `${r.kind === 'correctif' ? 'Correctif' : 'Annonce'} envoyé à la main : ramassage du ${formatDay(r.date)}` });
    return redirect('/', `${r.kind === 'correctif' ? 'Correctif envoyé' : 'Annonce envoyée'} : ramassage du ${formatDay(r.date)}`);
  } catch (err) {
    return redirect('/', err.message, 'err');
  }
}

async function postForget(env, ctx, form) {
  const key = String(form.get('key') ?? '');
  if (!/^[\w-]+:\d{4}-\d{2}-\d{2}$/.test(key)) return redirect('/', 'Ramassage inconnu', 'err');
  await forgetPickups(env, [key]);
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: `Annonce oubliée : ${key}` });
  return redirect('/', 'Annonce oubliée : le ramassage sera réannoncé au prochain passage, ou tout de suite avec « Envoyer maintenant »');
}

// --- Routage ---------------------------------------------------------------------------------

export const DEFAULT_DOCS_URL = 'https://github.com/kemathy/ha-lodgify-laundry-addon/blob/main/lodgify_laundry/DOCS.md';

/** Pages où une action peut renvoyer (« back ») après un POST : on y revient avec le message. */
const BACK_OK = /^\/(planning(\?[\w=&%.,:-]*)?|menage|stock(\?vue=(lots|stats|stock))?|ramassage\?[\w=&%.,:-]*)?$/;

export async function handleUi(request, env, workerCtx, baseCtx) {
  const res = await handleUiRoute(request, env, workerCtx, baseCtx);
  const back = baseCtx.url.searchParams.get('back');
  const loc = res?.headers?.get?.('location');
  if (request.method === 'POST' && back && BACK_OK.test(back) && loc && res.status === 303) {
    const msg = loc.includes('?') ? loc.slice(loc.indexOf('?') + 1).split('&').filter((x) => /^(ok|err)=/.test(x)).join('&') : '';
    return new Response(null, { status: 303, headers: { location: `${back}${msg ? `${back.includes('?') ? '&' : '?'}${msg}` : ''}` } });
  }
  return res;
}

async function handleUiRoute(request, env, _workerCtx, baseCtx) {
  const ctx = { ...baseCtx, docsUrl: env.DOCS_URL || DEFAULT_DOCS_URL };
  ctx.partial = ctx.url.searchParams.get('partial') === '1';
  const route = `${request.method} ${ctx.url.pathname}`;
  const form = request.method === 'POST' ? await request.formData().catch(() => new FormData()) : null;
  if (form) await clearCalendarCache(env).catch(() => {});
  if (ctx.url.pathname === '/sms') {
    const res = await smsRoute(env, ctx, route, form);
    if (res) return res;
  }
  if (ctx.url.pathname.startsWith('/menage') || ctx.url.pathname === '/configuration/menage') {
    const res = await cleaningRoute(env, ctx, route, form);
    if (res) return res;
  }
  if (ctx.url.pathname === '/configuration/suivi-sms') {
    const res = await hookRoute(env, ctx, route, form);
    if (res) return res;
  }
  switch (route) {
    case 'GET /': return pageState(env, ctx);
    case 'GET /planning': return pageTimeline(env, ctx);
    case 'GET /chronologie': return pageTimeline(env, ctx);
    case 'GET /stock': return pageLinge(env, ctx);
    case 'POST /stock/corriger': return postStockFix(env, ctx, form);
    case 'GET /stock/inventaire': return pageInventory(env, ctx);
    case 'POST /stock/inventaire': return postInventory(env, ctx, form);
    case 'POST /lot/note': return postLotNote(env, ctx, form);
    case 'POST /lot/enleve': return postPickupDone(env, ctx, form);
    case 'GET /lot': return pageLot(env, ctx);
    case 'GET /configuration': return pageConfigHub(env, ctx);
    case 'POST /stock': return postStock(env, ctx, form);
    case 'GET /logements': return pageProperties(env, ctx);
    case 'POST /logements': return postProperty(env, ctx, form);
    case 'GET /lieux': return pageSites(env, ctx);
    case 'POST /lieux': return postSite(env, ctx, form);
    case 'POST /lieux/nouveau': return postNewSite(env, ctx, form);
    case 'POST /lieux/fermeture/ajouter': return postAddClosure(env, ctx, form);
    case 'POST /lieux/fermeture/supprimer': return postDeleteClosure(env, ctx);
    case 'POST /lieux/tarifs': return postPrices(env, ctx, form);
    case 'POST /lot/lessives': return postWashes(env, ctx, form);
    case 'POST /stock/facture': return postInvoice(env, ctx, form);
    case 'POST /lieux/supprimer': return postDeleteSite(env, ctx);
    case 'GET /articles': return pageItems(env, ctx);
    case 'POST /articles': return postItems(env, ctx, form);
    case 'GET /ramassage': return pageAdjust(env, ctx);
    case 'GET /retour': return pageReturn(env, ctx);
    case 'POST /retour': return postReturn(env, ctx, form);
    case 'POST /ramassage': return postAdjust(env, ctx, form);
    case 'POST /ramassage/retablir': return postResetAdjust(env, ctx);
    case 'POST /ramassage/date': return postMoveDate(env, ctx, form);
    case 'POST /ramassage/manuel': return postToggleManual(env, ctx);
    case 'POST /ramassage/fusionner': return postMerge(env, ctx);
    case 'POST /ramassage/separer': return postSplit(env, ctx);
    case 'GET /calculs': return pageCalc(env, ctx);
    case 'POST /calculs': return postCalc(env, ctx, form);
    case 'GET /calendrier': return pageCalendar(env, ctx);
    case 'POST /calendrier/nouveau': return postNewToken(env, ctx, form);
    case 'POST /calendrier/revoquer': return postRevokeToken(env, ctx);
    case 'GET /reglages': return pageSettings(env, ctx);
    case 'POST /reglages': return postSettings(env, ctx, form);
    case 'POST /reglages/brevo/verifier': return postBrevoCheck(env, ctx);
    case 'POST /reglages/ha': return postHa(env, ctx, form);
    case 'POST /reglages/ha/test': return postHaTest(env, ctx);
    case 'POST /reglages/brevo/test': return postBrevoTest(env, ctx, form);
    case 'GET /journal': return pageJournal(env, ctx);
    case 'GET /journal/suivi': return pageDelivery(env, ctx);
    case 'POST /actions/run': return postRun(env, ctx);
    case 'POST /actions/actualiser': return postRefresh(env, ctx, form);
    case 'POST /actions/forget': return postForget(env, ctx, form);
    case 'POST /actions/envoyer': return postSendNow(env, ctx);
    case 'POST /alertes/plus-tard': return postSnooze(env, ctx, form);
    case 'POST /alertes/acquitter': return postAck(env, ctx, form);
    case 'POST /alertes/reactiver': return postUnack(env, ctx, form);
    case 'GET /api/plan':
      return new Response(JSON.stringify(await runPipeline(env, { dryRun: true }), null, 2), {
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    default:
      return page(ctx, 'Introuvable', '<h1>Page introuvable</h1>');
  }
}

