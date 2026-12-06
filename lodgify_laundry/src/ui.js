// Interface web : état, stock, logements, lieux, articles, réglages, journal.
// HTML rendu côté serveur, formulaires classiques, aucun script.

import {
  BASES,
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
  loadAdjust,
  saveAdjust,
  cachedProperties,
  lodgifyErrorText,
  forgetPickups,
  loadLog,
  loadState,
  regKey,
  runPipeline,
  tracked,
} from './app.js';
import { clearCalendarCache, createToken, listTokens, revokeToken } from './calendar.js';
import { addDays, closureOn, esc, formatDay, isLaundryDay } from './linen.js';
import { TEMPLATE_VARS, dailyProjection, itemLines, renderPickups, stayItems, staySetup } from './planning.js';

// --- Gabarit ---------------------------------------------------------------------

const CSS = `
:root{color-scheme:light dark;--bg:#f6f5f2;--card:#fff;--txt:#1f1e1c;--mut:#6b6a66;--line:#e4e2dc;--acc:#1f5fa8;
--ok:#2f7d32;--okbg:#e7f3e8;--warn:#8a5a00;--warnbg:#fbefd9;--bad:#a12a2a;--badbg:#f9e3e3;--info:#1f5fa8;--infobg:#e3eefa}
@media (prefers-color-scheme:dark){:root{--bg:#161615;--card:#1f1f1e;--txt:#ecebe8;--mut:#a3a29d;--line:#33322f;--acc:#9cc4f2;
--ok:#8fd694;--okbg:#1d3320;--warn:#f0c46c;--warnbg:#3a2e14;--bad:#f29a9a;--badbg:#3b1d1d;--info:#9cc4f2;--infobg:#17283c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
header{background:var(--card);border-bottom:1px solid var(--line)}header .in{max-width:960px;margin:0 auto;padding:10px 16px;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}
header b{font-size:16px;margin-right:4px}nav{display:flex;flex-wrap:wrap;gap:4px}nav a{color:var(--txt);text-decoration:none;padding:5px 10px;border-radius:8px;font-size:14px}
nav a.on{background:var(--infobg);color:var(--info);font-weight:600}nav a:hover{background:var(--bg)}
main{max-width:960px;margin:0 auto;padding:18px 16px 48px}h1{font-size:21px;font-weight:600;margin:0 0 4px}h2{font-size:17px;font-weight:600;margin:26px 0 10px}
h3{font-size:15px;font-weight:600;margin:0}.sub{color:var(--mut);font-size:13px;margin:0 0 14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin:0 0 12px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px}.kpi b{display:block;font-size:19px;font-weight:600}.kpi span{color:var(--mut);font-size:13px}
.badge{display:inline-block;font-size:12px;font-weight:600;padding:3px 9px;border-radius:999px}
.ok{background:var(--okbg);color:var(--ok)}.warn{background:var(--warnbg);color:var(--warn)}.bad{background:var(--badbg);color:var(--bad)}.info{background:var(--infobg);color:var(--info)}
.mut{color:var(--mut);font-size:13px}.low{color:var(--bad);font-weight:600}ul{margin:6px 0;padding-left:20px}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:6px 6px;border-bottom:1px solid var(--line);vertical-align:middle}
th{color:var(--mut);font-weight:500;font-size:12px}.n{text-align:right;font-variant-numeric:tabular-nums}.scroll{overflow-x:auto}
details{margin-top:10px}summary{cursor:pointer;color:var(--info);font-size:14px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px 12px;font:13px/1.5 ui-monospace,Menlo,monospace;margin:8px 0 0}
label{display:block;font-size:13px;color:var(--mut);margin:10px 0 4px}label.inline{display:inline-flex;gap:6px;align-items:center;color:var(--txt);font-size:14px;margin:4px 12px 4px 0}
input,select,textarea{font:inherit;color:var(--txt);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 9px;width:100%}
input[type=checkbox],input[type=radio]{width:auto}input.num{width:80px;text-align:right}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 14px}
button{font:inherit;font-weight:600;border:1px solid var(--line);background:var(--card);color:var(--txt);border-radius:8px;padding:8px 14px;cursor:pointer}
button.primary{background:var(--acc);border-color:var(--acc);color:#fff}@media (prefers-color-scheme:dark){button.primary{color:#111}}
button.danger{color:var(--bad)}.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.flash{margin:0 0 14px}
a.btn{display:inline-block;font-weight:600;border:1px solid var(--line);background:var(--card);color:var(--txt);border-radius:8px;padding:8px 14px;text-decoration:none;font-size:15px}
.actions form{display:inline}.step{display:inline-flex;align-items:center;gap:4px}.step button{padding:4px 11px;min-width:34px}.step input{width:64px;text-align:center}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0}.chips label{display:inline-flex;align-items:center;gap:6px;margin:0;border:1px solid var(--line);border-radius:999px;padding:5px 12px;color:var(--txt);font-size:14px;cursor:pointer;background:var(--card)}
.chips label:has(input:checked){background:var(--infobg);border-color:var(--info);color:var(--info);font-weight:600}.chips input{width:auto;margin:0}
tr.changed td{background:var(--warnbg)}
.gantt{overflow-x:auto;-webkit-overflow-scrolling:touch}.gantt svg{display:block}.gantt text{font:11px system-ui,sans-serif;fill:var(--txt)}
.gantt .mutf{fill:var(--mut)}.small{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}
.small .card{padding:10px 12px;margin:0}.small svg{width:100%;height:56px;display:block}
.tl td,.tl th{white-space:nowrap}.tl td.ev{white-space:normal;min-width:220px}.tl .sticky{position:sticky;left:0;background:var(--card);z-index:1}
.tl td.lowc{color:var(--warn);font-weight:600}.tl td.negc{color:var(--bad);font-weight:700;background:var(--badbg)}.tl tr.alert td.sticky{box-shadow:inset 3px 0 var(--bad)}
.ev span{display:inline-block;margin:1px 4px 1px 0;padding:1px 7px;border-radius:999px;font-size:12px}
.legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--mut);margin:6px 0}.legend i{display:inline-block;width:12px;height:10px;border-radius:3px;margin-right:4px;vertical-align:middle}
footer{max-width:960px;margin:0 auto;padding:0 16px 30px;color:var(--mut);font-size:12px}footer a{color:var(--mut)}`;

const NAV = [
  ['/', 'État'],
  ['/chronologie', 'Chronologie'],
  ['/stock', 'Stock'],
  ['/logements', 'Logements'],
  ['/lieux', 'Lieux'],
  ['/articles', 'Articles'],
  ['/calculs', 'Calculs'],
  ['/calendrier', 'Calendrier'],
  ['/reglages', 'Réglages'],
  ['/journal', 'Journal'],
];

function page(ctx, title, body) {
  const flash = ctx.url.searchParams.get('ok');
  const err = ctx.url.searchParams.get('err');
  const nav = NAV.map(([href, label]) => `<a href="${href}" class="${ctx.url.pathname === href ? 'on' : ''}">${label}</a>`).join('')
    + `<a href="${esc(ctx.docsUrl)}" target="_blank" rel="noopener noreferrer">Aide ↗</a>`;
  return new Response(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} – Blanchisserie</title><style>${CSS}</style></head><body>
<header><div class="in"><b>Blanchisserie</b><nav>${nav}</nav></div></header><main>
${flash ? `<div class="card ok flash">${esc(flash)}</div>` : ''}${err ? `<div class="card bad flash">${esc(err)}</div>` : ''}
${body}</main><footer>Connecté : ${esc(ctx.user)} · <a href="${esc(ctx.docsUrl)}" target="_blank" rel="noopener noreferrer">Documentation</a></footer></body></html>`, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' },
  });
}

const redirect = (path, msg, kind = 'ok') => new Response(null, {
  status: 303,
  headers: { location: `${path}${msg ? `?${kind}=${encodeURIComponent(msg)}` : ''}` },
});

function badge(cls, text) {
  return `<span class="badge ${cls}">${esc(text)}</span>`;
}

function dt(iso, tz) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

const num = (name, value, attrs = '') => `<input class="num" type="number" min="0" name="${esc(name)}" value="${esc(value)}" ${attrs}>`;

// --- État ------------------------------------------------------------------------

function pickupStatus(p, today) {
  if (p.announced) return badge('ok', 'Annoncé');
  if (p.notifyBy <= today) return badge('warn', 'À annoncer au prochain passage');
  return badge('info', `Annonce prévue le ${formatDay(p.notifyBy)}`);
}

function pickupCard(plan, p, state, next = null) {
  const { site, multi } = plan;
  const { today, tz, registry, config } = state;
  const reg = registry.get(regKey(site.id, p.date));
  const msg = p.departures.length ? renderPickups([p], { site, items: config.items, multi }) : null;
  let back;
  if (p.returnBy && p.returnMode === 'auto' && p.returnFor) {
    back = `au plus tard le <b>${esc(formatDay(p.returnBy))}</b> (arrivée de ${p.returnFor.setup.guests} pers.${multi ? `, ${esc(p.returnFor.propertyName)}` : ''})`;
  } else if (p.returnBy) back = `au plus tard le <b>${esc(formatDay(p.returnBy))}</b> (date imposée)`;
  else back = p.returnMode === 'none' ? 'pas de date imposée' : 'sans urgence';
  const deps = p.departures
    .map((s) => `${esc(formatDay(s.departure))}${multi ? ` – ${esc(s.propertyName)}` : ''} (${s.setup.guests} pers.${s.setup.assumed ? ', inconnu' : ''})`)
    .join(', ');
  const o = p.override;
  const adjusted = o && (o.items && Object.keys(o.items).length || (o.returnMode && o.returnMode !== 'auto') || o.mailNote || o.mailText);
  const q = (extra = '') => `site=${encodeURIComponent(site.id)}&anchor=${encodeURIComponent(p.anchor ?? '')}${extra}`;
  const actions = [];
  if (p.anchor) {
    actions.push(`<a class="btn" href="/ramassage?${q()}">Ajuster</a>`);
    actions.push(`<form method="post" action="/ramassage/manuel?${q()}"><button>${p.skipped ? 'Reprendre l’envoi automatique' : 'Gérer à la main (aucun mail)'}</button></form>`);
  }
  if (p.anchor && next?.anchor) {
    actions.push(`<form method="post" action="/ramassage/fusionner?${q(`&with=${encodeURIComponent(next.anchor)}`)}"><button>Fusionner avec le ${esc(formatDay(next.date))}</button></form>`);
  }
  if (p.mergeId) actions.push(`<form method="post" action="/ramassage/separer?${q(`&merge=${encodeURIComponent(p.mergeId)}`)}"><button>Séparer la fusion</button></form>`);
  if (reg) {
    actions.push(`<form method="post" action="/actions/forget"><input type="hidden" name="key" value="${esc(regKey(site.id, p.date))}"><button>Oublier l'annonce</button></form>`);
  }
  return `<div class="card">
    <div class="row"><h3>Ramassage du ${esc(formatDay(p.date))}</h3>${p.skipped ? badge('warn', 'Géré à la main') : pickupStatus(p, today)}${p.mergeId ? badge('info', 'Fusionné') : ''}${adjusted ? badge('info', 'Ajusté') : ''}</div>
    <p class="mut" style="margin:4px 0 8px">${p.skipped ? 'aucun mail automatique pour ce ramassage' : reg ? `annoncé le ${esc(dt(reg.notifiedAt, tz))}` : `annonce le ${esc(formatDay(p.notifyBy))}`}</p>
    <div><b>Départs :</b> ${deps || '<span class="low">aucun (annulation à envoyer)</span>'}</div>
    <div><b>Retour du propre :</b> ${back}</div>
    ${p.warnings.length ? `<ul>${p.warnings.map((w) => `<li class="low">${esc(w)}</li>`).join('')}</ul>` : ''}
    ${msg ? `<details><summary>Contenu du mail${p.announced ? ' (version actuelle)' : ''}</summary>
      <p class="mut" style="margin:8px 0 0"><b>À :</b> ${esc(site.laundry.to.join(', ') || 'aucune adresse')} · <b>Objet :</b> ${esc(msg.subject)}</p><pre>${esc(msg.text)}</pre></details>` : ''}
    ${actions.length ? `<div class="actions">${actions.join('')}</div>` : ''}
  </div>`;
}

function closureNotice(site, today) {
  const soon = (site.closures ?? []).filter((c) => c.to >= today && c.from <= addDays(today, 30));
  return soon.map((c) => `<div class="card warn">${c.from <= today ? 'Blanchisserie indisponible' : 'Indisponibilité prévue'} du ${esc(formatDay(c.from))} au ${esc(formatDay(c.to))}${c.label ? ` (${esc(c.label)})` : ''} : les ramassages et retours sont décalés en conséquence.</div>`).join('');
}

async function pageState(env, ctx) {
  const [stateOrErr, lastRun] = await Promise.all([
    loadState(env).catch((err) => ({ error: err })),
    env.STATE.get(LAST_RUN_KEY, 'json'),
  ]);
  if (stateOrErr.error) {
    return page(ctx, 'État', `<h1>État</h1><div class="card bad">${esc(lodgifyErrorText(stateOrErr.error.message))}</div>`);
  }
  const state = stateOrErr;
  const { plans, tz, config } = state;
  if (!config.sites.length) {
    return page(ctx, 'État', `<h1>Bienvenue</h1><div class="card">
      <p>Pour commencer :</p><ol><li>renseigne l'expéditeur des mails dans <a href="/reglages">Réglages</a> ;</li>
      <li>crée un <a href="/lieux">lieu</a> (une adresse, une blanchisserie, un stock) ;</li>
      <li>rattache tes <a href="/logements">logements Lodgify</a> à ce lieu ;</li>
      <li>saisis le <a href="/stock">stock</a> de linge.</li></ol></div>`);
  }
  const all = plans.flatMap((p) => p.pickups);
  const alerts = [...new Set(plans.flatMap((pl) => [...pl.pickups.flatMap((p) => p.warnings), ...pl.shortages].map((w) => `${pl.site.name} : ${w}`)))];
  const health = !lastRun ? badge('info', 'Aucun passage') : lastRun.ok ? badge('ok', 'Dernier passage OK') : badge('bad', 'Dernier passage en échec');
  const next = all.filter((p) => p.date >= state.today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const body = `
  <h1>État</h1><p class="sub">Au ${esc(dt(state.now.toISOString(), tz))} · passage toutes les heures · annonces entre ${config.general.sendFrom} h et ${config.general.sendUntil} h les jours ouvrés · données Lodgify de ${esc(dt(state.lodgifyAt, tz))}</p>
  ${state.lodgifyStale ? `<div class="card warn">Lodgify refuse pour l'instant : affichage des dernières données connues. ${esc(lodgifyErrorText(state.lodgifyStale))}</div>` : ''}
  <div class="grid">
    <div class="kpi"><span>Dernier passage</span><b>${esc(lastRun ? dt(lastRun.at, tz) : '—')}</b><span>${health}</span></div>
    <div class="kpi"><span>Prochain ramassage</span><b>${next ? esc(formatDay(next.date)) : '—'}</b><span>${next ? pickupStatus(next, state.today) : 'aucun départ connu'}</span></div>
    <div class="kpi"><span>Ramassages prévus</span><b>${all.length}</b><span>${all.filter((p) => p.announced).length} déjà annoncé(s)</span></div>
    <div class="kpi"><span>Alertes</span><b>${alerts.length}</b><span>${alerts.length ? badge('warn', 'à vérifier') : badge('ok', 'rien à signaler')}</span></div>
  </div>
  ${lastRun && !lastRun.ok ? `<div class="card bad" style="margin-top:12px">${esc(lastRun.error)}</div>` : ''}
  ${lastRun?.ok ? `<p class="mut">${esc(lastRun.mode)} · ${esc(lastRun.summary)}</p>` : ''}
  <form method="post" action="/actions/run" class="actions"><button class="primary">Lancer un passage maintenant</button>
    <span class="mut">Envoie ce qui est dû, même hors de la plage horaire.</span></form>
  <h2>Alertes</h2>${alerts.length ? `<div class="card"><ul>${alerts.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : '<div class="card mut">Aucune alerte.</div>'}
  ${plans.map((plan) => `<h2>${esc(plan.site.name)} <span class="mut">· ${plan.properties.map((p) => esc(p.name)).join(', ') || 'aucun logement actif'}</span></h2>
    ${closureNotice(plan.site, state.today)}${plan.pickups.length ? plan.pickups.map((p, i) => pickupCard(plan, p, state, plan.pickups.slice(i + 1).find((x) => x.anchor))).join('') : '<div class="card mut">Aucun départ connu.</div>'}`).join('')}`;
  return page(ctx, 'État', body);
}

// --- Stock -------------------------------------------------------------------------

async function pageStock(env, ctx) {
  const state = await loadState(env).catch(() => null);
  const config = state?.config ?? await loadConfig(env);
  if (!config.sites.length) return page(ctx, 'Stock', '<h1>Stock</h1><div class="card mut">Crée d’abord un <a href="/lieux">lieu</a>.</div>');
  const body = config.sites.map((site) => {
    const plan = state?.plans.find((p) => p.site.id === site.id);
    const s = plan?.stockNow;
    const rows = config.items.map((i) => {
      const live = s
        ? `<td class="n">${s.out[i.key]}</td><td class="n">${s.clean[i.key]}</td><td class="n">${s.reserve[i.key]}</td>
           <td class="n ${s.clean[i.key] - s.reserve[i.key] < 0 ? 'low' : ''}">${s.clean[i.key] - s.reserve[i.key]}</td>`
        : '<td colspan="4" class="mut">—</td>';
      return `<tr><td>${esc(i.label)}</td><td class="n">${num(`q_${i.key}`, site.stock[i.key] ?? 0)}</td>${live}</tr>`;
    }).join('');
    return `<h2>${esc(site.name)}</h2><form method="post" action="/stock?site=${encodeURIComponent(site.id)}" class="card">
      <div class="scroll"><table><tr><th>Article</th><th class="n">Total</th><th class="n">Sorti</th><th class="n">Propre</th><th class="n">Rés.</th><th class="n">Dispo</th></tr>${rows}</table></div>
      <p class="mut">Total : tout le linge du lieu (placard, lits, sale, blanchisserie). Sorti : dans les lits, sale ou à la blanchisserie. Dispo : propre moins la réserve (${site.reserveSets} jeu(x) du plus grand logement).</p>
      <label>Motif de la modification</label><input name="reason" placeholder="Achat de 6 torchons, inventaire du 1er du mois…">
      <div class="actions"><button class="primary">Enregistrer le stock</button></div></form>`;
  }).join('');
  return page(ctx, 'Stock', `<h1>Stock de linge</h1><p class="sub">Un stock par lieu. Mets-le à jour après un achat, une perte ou un inventaire : les dates de retour en dépendent.</p>${state ? '' : '<div class="card warn">Lodgify ne répond pas : colonnes en direct indisponibles.</div>'}${body}`);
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
    return `<form method="post" action="/logements?id=${encodeURIComponent(id)}" class="card">
      <div class="row"><h3>${esc(name)}</h3>${state}${gone}<span class="mut">#${esc(id)}</span></div>
      <input type="hidden" name="name" value="${esc(name)}">
      <div class="fields">
        <div><label>Lieu</label><select name="siteId">${options}</select></div>
        <div><label>Lits doubles</label>${num('bedsDouble', p.bedsDouble)}</div>
        <div><label>Lits simples</label>${num('bedsSingle', p.bedsSingle)}</div>
      </div>
      <label class="inline" style="margin-top:12px"><input type="checkbox" name="enabled" ${p.enabled ? 'checked' : ''}> Suivre ce logement (calcul du linge et annonces)</label>
      <details><summary>Linge par séjour (vide = valeur par défaut de l’article)</summary>
        <div class="scroll"><table><tr><th>Article</th><th>Règle</th><th class="n">Quantité</th></tr>${qty}</table></div></details>
      <div class="actions"><button class="primary">Enregistrer</button></div></form>`;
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

function siteForm(site, config) {
  const props = Object.entries(config.properties).filter(([, p]) => p.siteId === site.id);
  const days = [1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="inline"><input type="checkbox" name="wd_${d}" ${site.workdays.includes(d) ? 'checked' : ''}> ${WEEKDAYS[d]}</label>`).join('');
  return `<form method="post" action="/lieux?id=${encodeURIComponent(site.id)}" class="card">
    <div class="row"><h3>${esc(site.name)}</h3><span class="mut">${props.length} logement(s) rattaché(s)</span></div>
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
    <div class="actions"><button class="primary">Enregistrer</button>
      <button class="danger" formaction="/lieux/supprimer?id=${encodeURIComponent(site.id)}" ${props.length ? 'disabled title="Détache d’abord ses logements"' : ''}>Supprimer</button></div>
  </form>
  ${closuresCard(site)}`;
}

function closuresCard(site, today = new Date().toISOString().slice(0, 10)) {
  const id = encodeURIComponent(site.id);
  const rows = site.closures.map((c, i) => `<tr${c.to < today ? ' class="mut"' : ''}><td>${esc(formatDay(c.from))}</td><td>${esc(formatDay(c.to))}</td><td>${esc(c.label || '—')}</td>
    <td>${c.to < today ? '<span class="mut">passée</span>' : c.from <= today ? badge('warn', 'en cours') : ''}</td>
    <td><form method="post" action="/lieux/fermeture/supprimer?id=${id}&i=${i}"><button class="danger">Supprimer</button></form></td></tr>`).join('');
  return `<div class="card" style="margin-top:-6px"><h3>${esc(site.name)} : indisponibilités de la blanchisserie</h3>
    <p class="mut" style="margin:4px 0 8px">Vacances, fermeture exceptionnelle… Ces jours comptent comme non ouvrés dans tous les calculs : pas de ramassage ni de retour, dates limites, préavis, délai convenu et stock projeté.</p>
    ${rows ? `<div class="scroll"><table><tr><th>Du</th><th>Au (inclus)</th><th>Motif</th><th></th><th></th></tr>${rows}</table></div>` : '<p class="mut">Aucune période.</p>'}
    <form method="post" action="/lieux/fermeture/ajouter?id=${id}"><div class="fields">
      <div><label>Du</label><input type="date" name="from" required></div>
      <div><label>Au (inclus)</label><input type="date" name="to" required></div>
      <div><label>Motif (facultatif)</label><input name="label" placeholder="Congés d’été"></div>
    </div><div class="actions"><button class="primary">Ajouter la période</button></div></form></div>`;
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
    ${config.sites.map((s) => siteForm(s, config)).join('')}
    <form method="post" action="/lieux/nouveau" class="card"><h3>Nouveau lieu</h3><label>Nom</label><input name="name" required placeholder="Gîte des Pins">
      <div class="actions"><button class="primary">Créer</button></div></form>`);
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
  [1, 0, 0], [2, 0, 0], [2, 1, 0], [2, 2, 0], [2, 0, 1], [3, 0, 0], [4, 0, 0], [4, 2, 0], [6, 0, 0],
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
      <td class="mut">${esc(linen.join(' ; ') || '—')}</td></tr>`;
  };
  const table = [tested ? line(tested, `${who(tested)} (test)`, true) : '', ...rows.map((r) => line(r)), line([0, 0, 0], 'Voyageurs inconnus')].join('');
  const opts = [...props.map((p) => `<option value="${esc(p.id)}" ${p.id === chosen.id ? 'selected' : ''}>${esc(p.name)} (${p.bedsDouble} doubles, ${p.bedsSingle} simples)</option>`),
    `<option value="_" ${chosen.id === '_' ? 'selected' : ''}>Autre configuration de lits…</option>`].join('');
  const radio = (name, map, value) => Object.entries(map).map(([k, label]) =>
    `<label class="inline"><input type="radio" name="${name}" value="${k}" ${value === k ? 'checked' : ''}> ${esc(label)}</label>`).join('<br>');
  return page(ctx, 'Calculs', `<h1>Calculs du linge</h1>
    <p class="sub">Comment les voyageurs d’une réservation sont répartis dans les lits. Le linge de chaque séjour en découle, avec les règles de la page <a href="/articles">Articles</a> et les quantités propres à chaque logement.</p>
    <form method="post" action="/calculs" class="card"><h3>Règles de répartition</h3>
      <label class="inline" style="margin-top:12px"><input type="checkbox" name="pairAdults" ${c.pairAdults ? 'checked' : ''}> Les adultes dorment par deux dans les lits doubles</label><br>
      <label class="inline"><input type="checkbox" name="smallGroupOneDouble" ${c.smallGroupOneDouble ? 'checked' : ''}> Une ou deux personnes n’occupent qu’un lit double (même un adulte et un enfant)</label>
      <label>Personnes restantes (enfants, adulte seul, surplus) : d’abord les…</label>${radio('fillOrder', FILL_ORDERS, c.fillOrder)}
      <p class="mut" style="margin:6px 0 0">S’il manque encore des lits : canapé-lit (article « par canapé-lit utilisé » dans Articles pour en compter le linge).</p>
      <label class="inline"><input type="checkbox" name="mixedSharing" ${c.mixedSharing ? 'checked' : ''}> Un adulte et un enfant peuvent partager un lit double</label>
      <label>Bébés</label>${radio('infants', INFANT_MODES, c.infants)}
      <label>Nombre de voyageurs inconnu (blocage, canal qui ne le transmet pas)</label>
      <div class="row">${num('unknownGuests', c.unknownGuests, 'max="40"')}<span class="mut">adulte(s) — 0 = logement plein, tous les lits faits (prudent)</span></div>
      <div class="actions"><button class="primary">Enregistrer</button><button name="reset" value="1">Revenir aux valeurs par défaut</button></div></form>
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

async function pageAdjust(env, ctx) {
  const { state, plan, pickup: p } = await findPickup(env, ctx);
  if (!p) return page(ctx, 'Ramassage', '<h1>Ramassage introuvable</h1><p class="sub">Les réservations ont peut-être changé. <a href="/">Retour à l’état</a></p>');
  const { site, multi } = plan;
  const items = state.config.items;
  const o = p.override ?? {};
  const rows = items.map((i) => {
    const calc = p.computedItems[i.key] ?? 0;
    const cur = p.items[i.key] ?? 0;
    return `<tr class="${cur !== calc ? 'changed' : ''}"><td>${esc(i.label)}</td><td class="n mut">${calc}</td>
      <td class="n"><span class="step"><button type="button" data-step="-1" aria-label="moins">−</button><input type="number" min="0" max="999" name="q_${esc(i.key)}" value="${cur}"><button type="button" data-step="1" aria-label="plus">+</button></span></td></tr>`;
  }).join('');
  const mode = o.returnMode ?? 'auto';
  const ret = mode === 'days' ? `d${o.returnDays}` : mode;
  const chip = (value, label) => `<label><input type="radio" name="ret" value="${value}" ${ret === value ? 'checked' : ''}> ${label}</label>`;
  const auto = p.computedReturnBy ? `calcul : ${esc(formatDay(p.computedReturnBy))}` : 'calcul : sans urgence';
  const deps = p.departures.map((s) => `${esc(formatDay(s.departure))}${multi ? ` – ${esc(s.propertyName)}` : ''} (${s.setup.guests} pers.)`).join(', ');
  const preview = renderPickups([p], { site, items, multi });
  return page(ctx, 'Ramassage', `<h1>Ramassage du ${esc(formatDay(p.date))}</h1>
    <p class="sub">${esc(site.name)} · départs : ${deps}${p.announced ? ' · déjà annoncé : un correctif partira au prochain passage si tu modifies quelque chose' : ''}</p>
    <form method="post" action="/ramassage?site=${encodeURIComponent(site.id)}&anchor=${encodeURIComponent(p.anchor)}">
    <div class="card"><h3>Linge à reprendre</h3>
      <p class="mut" style="margin:4px 0 8px">Ajuste les quantités avec − et +. Les lignes modifiées sont surlignées ; les autres suivent le calcul.</p>
      <div class="scroll"><table><tr><th>Article</th><th class="n">Calcul</th><th class="n">À reprendre</th></tr>${rows}</table></div></div>
    <div class="card"><h3>Retour du linge propre</h3>
      <div class="chips">${chip('auto', `Automatique (${auto})`)}${chip('none', 'Aucune date')}</div>
      <div class="chips">${RETURN_CHOICES.map((n) => chip(`d${n}`, `Dans ${n} jours ouvrés`)).join('')}</div>
      <div class="chips">${chip('date', 'Date précise')}<input type="date" name="retDate" value="${esc(o.returnDate ?? '')}" min="${esc(p.date)}" style="width:auto"></div>
      ${p.earliestReturn ? `<p class="mut">Délai convenu avec la blanchisserie : retour possible à partir du ${esc(formatDay(p.earliestReturn))}.</p>` : ''}</div>
    <div class="card"><h3>Mail</h3>
      <label>Note ajoutée au mail pour ce ramassage</label><textarea name="mailNote" rows="2" placeholder="Merci de passer avant 11 h, code du portail inchangé.">${esc(o.mailNote ?? '')}</textarea>
      <label>Texte personnalisé (remplace le bloc de ce ramassage ; vide = modèle du lieu ; variables {date}, {linge}, {retour}…)</label>
      <textarea name="mailText" rows="4">${esc(o.mailText ?? '')}</textarea>
      <details><summary>Aperçu actuel</summary><pre>${esc(preview.subject)}\n\n${esc(preview.text)}</pre></details></div>
    <div class="card"><label class="inline"><input type="checkbox" name="skip" ${o.skip ? 'checked' : ''}> Gérer ce ramassage à la main : aucun mail automatique (annonce, correctif, annulation)</label></div>
    <div class="actions"><button class="primary">Enregistrer</button><button formaction="/ramassage/retablir?site=${encodeURIComponent(site.id)}&anchor=${encodeURIComponent(p.anchor)}">Tout rétablir</button><a class="btn" href="/">Annuler</a></div>
    </form>
    <script>document.addEventListener('click',(e)=>{const b=e.target.closest('[data-step]');if(!b)return;const i=b.parentElement.querySelector('input');i.value=Math.max(0,(parseInt(i.value,10)||0)+Number(b.dataset.step));i.closest('tr').classList.toggle('changed',i.value!==i.closest('tr').children[1].textContent.trim());});</script>`);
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
  const empty = !Object.keys(items).length && o.returnMode === 'auto' && !o.mailNote && !o.mailText && !o.skip;
  dropSiblingOverrides(adjust, p, anchor);
  if (empty) delete adjust.overrides[anchor];
  else adjust.overrides[anchor] = { ...o, at: new Date().toISOString(), by: ctx.user };
  await saveAdjust(env, siteId, adjust);
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: `Ramassage du ${formatDay(p.date)} ajusté`, details: adjust.overrides[anchor] ?? null });
  return redirect('/', `Ramassage du ${formatDay(p.date)} enregistré`);
}

async function postResetAdjust(env, ctx) {
  const { pickup: p, siteId, anchor } = await findPickup(env, ctx);
  const adjust = await loadAdjust(env, siteId);
  if (p) dropSiblingOverrides(adjust, p, null);
  delete adjust.overrides[anchor];
  await saveAdjust(env, siteId, adjust);
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: `Ajustements retirés${p ? ` (ramassage du ${formatDay(p.date)})` : ''}` });
  return redirect('/', 'Ajustements retirés : le calcul reprend la main');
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

// --- Chronologie --------------------------------------------------------------------------

const DOW = ['di', 'lu', 'ma', 'me', 'je', 've', 'sa'];
const dow = (d) => DOW[new Date(`${d}T12:00:00Z`).getUTCDay()];
const pieces = (items) => Object.values(items).reduce((a, b) => a + b, 0);

function ganttSvg(plan, days, today) {
  const W = 34;
  const L = 150;
  const H = 26;
  const rows = [...plan.properties.map((p) => ({ id: String(p.id), name: p.name })), { id: '_laundry', name: 'Blanchisserie' }];
  const width = L + days.length * W;
  const height = 34 + rows.length * H + 4;
  const x = (d) => L + Math.round((Date.parse(d) - Date.parse(today)) / 86400000) * W;
  const end = addDays(today, days.length);
  const parts = [];
  days.forEach((d, i) => {
    const closed = closureOn(d.date, plan.rules);
    const off = !isLaundryDay(d.date, plan.rules);
    if (closed) parts.push(`<g><title>${esc(`Blanchisserie indisponible${closed.label ? ` : ${closed.label}` : ''}`)}</title><rect x="${L + i * W}" y="28" width="${W}" height="${rows.length * H}" fill="var(--warnbg)"/></g>`);
    else if (off) parts.push(`<rect x="${L + i * W}" y="28" width="${W}" height="${rows.length * H}" fill="var(--bg)"/>`);
    parts.push(`<text x="${L + i * W + W / 2}" y="12" text-anchor="middle" class="mutf">${dow(d.date)}</text><text x="${L + i * W + W / 2}" y="24" text-anchor="middle" ${d.date === today ? 'font-weight="700"' : 'class="mutf"'}>${Number(d.date.slice(8))}</text>`);
  });
  rows.forEach((r, j) => {
    const y = 28 + j * H;
    parts.push(`<line x1="0" x2="${width}" y1="${y + H}" y2="${y + H}" stroke="var(--line)"/><text x="6" y="${y + 17}">${esc(r.name.length > 22 ? `${r.name.slice(0, 21)}…` : r.name)}</text>`);
    if (r.id === '_laundry') return;
    for (const s of plan.stays.filter((st) => st.propertyId === r.id && st.departure > today && st.arrival < end)) {
      const x1 = Math.max(L, x(s.arrival) + W / 2);
      const x2 = Math.min(width, x(s.departure) + W / 2);
      const label = `${s.setup.guests} pers.${s.setup.assumed ? ' ?' : ''}`;
      parts.push(`<g><title>${esc(`Réservation ${s.id} : ${formatDay(s.arrival)} → ${formatDay(s.departure)}, ${s.setup.guests} pers. (${s.adults} ad., ${s.children} enf.)`)}</title>
        <rect x="${x1}" y="${y + 4}" width="${Math.max(4, x2 - x1)}" height="${H - 8}" rx="5" fill="var(--infobg)" stroke="var(--info)"/>
        ${x2 - x1 > 46 ? `<text x="${x1 + 6}" y="${y + 17}" fill="var(--info)">${esc(label)}</text>` : ''}</g>`);
    }
    for (const s of plan.stays.filter((st) => st.propertyId === r.id && st.prepDate >= today && st.prepDate < end && st.prepDate !== st.arrival)) {
      parts.push(`<g><title>${esc(`Lits préparés pour la réservation ${s.id} (${pieces(s.items)} pièces)`)}</title><circle cx="${x(s.prepDate) + W / 2}" cy="${y + H / 2}" r="3" fill="var(--mut)"/></g>`);
    }
  });
  const ly = 28 + (rows.length - 1) * H;
  for (const p of plan.pickups.filter((pk) => pk.date >= today && pk.date < end)) {
    const cx = x(p.date) + W / 2;
    const color = p.skipped ? 'var(--mut)' : p.announced ? 'var(--ok)' : 'var(--warn)';
    parts.push(`<g><title>${esc(`Ramassage du ${formatDay(p.date)} : ${pieces(p.items)} pièces${p.skipped ? ' (géré à la main)' : p.announced ? ' (annoncé)' : ''}`)}</title><path d="M${cx - 7} ${ly + 19} L${cx} ${ly + 6} L${cx + 7} ${ly + 19} Z" fill="${color}"/></g>`);
    if (p.returnBy && p.returnBy < end) {
      const rx = x(p.returnBy) + W / 2;
      parts.push(`<line x1="${cx}" x2="${rx}" y1="${ly + 13}" y2="${ly + 13}" stroke="${color}" stroke-dasharray="3 3"/>`);
      parts.push(`<g><title>${esc(`Retour du linge du ${formatDay(p.date)} au plus tard le ${formatDay(p.returnBy)}`)}</title><path d="M${rx - 7} ${ly + 7} L${rx} ${ly + 20} L${rx + 7} ${ly + 7} Z" fill="var(--info)"/></g>`);
    }
    if (!p.announced && !p.skipped && p.notifyBy >= today && p.notifyBy < end) {
      parts.push(`<g><title>${esc(`Annonce prévue le ${formatDay(p.notifyBy)}`)}</title><rect x="${x(p.notifyBy) + W / 2 - 5}" y="${ly + 8}" width="10" height="10" rx="2" fill="none" stroke="var(--warn)" stroke-width="2"/></g>`);
    }
  }
  parts.push(`<line x1="${L + W / 2}" x2="${L + W / 2}" y1="28" y2="${28 + rows.length * H}" stroke="var(--bad)" stroke-width="1.5" stroke-dasharray="2 2"/>`);
  return `<div class="gantt"><svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Réservations et passages de la blanchisserie">${parts.join('')}</svg></div>
    <div class="legend"><span><i style="background:var(--infobg);border:1px solid var(--info)"></i>séjour</span><span><i style="background:var(--mut);border-radius:50%"></i>lits préparés</span>
    <span>▲ ramassage (<b style="color:var(--warn)">à annoncer</b> / <b style="color:var(--ok)">annoncé</b>)</span><span>□ annonce prévue</span><span><b style="color:var(--info)">▼</b> retour limite</span><span><i style="background:var(--bg);border:1px solid var(--line)"></i>jour non ouvré</span><span><i style="background:var(--warnbg);border:1px solid var(--warn)"></i>blanchisserie indisponible</span></div>`;
}

function sparkline(values, reserve, total) {
  const w = 200;
  const h = 56;
  const max = Math.max(total, ...values, 1);
  const min = Math.min(0, ...values);
  const y = (v) => h - 4 - ((v - min) / (max - min || 1)) * (h - 8);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const dots = values.map((v, i) => (v < reserve ? `<circle cx="${(i * step).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.5" fill="${v < 0 ? 'var(--bad)' : 'var(--warn)'}"/>` : '')).join('');
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><line x1="0" x2="${w}" y1="${y(reserve)}" y2="${y(reserve)}" stroke="var(--warn)" stroke-dasharray="4 3"/>
    ${min < 0 ? `<line x1="0" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="var(--bad)"/>` : ''}<polyline points="${pts}" fill="none" stroke="var(--acc)" stroke-width="2"/>${dots}</svg>`;
}

async function pageTimeline(env, ctx) {
  const state = await loadState(env).catch((err) => ({ error: err }));
  if (state.error) return page(ctx, 'Chronologie', `<h1>Chronologie</h1><div class="card bad">${esc(lodgifyErrorText(state.error.message))}</div>`);
  const { plans, today, config } = state;
  if (!plans.length) return page(ctx, 'Chronologie', '<h1>Chronologie</h1><div class="card mut">Aucun lieu configuré.</div>');
  const q = ctx.url.searchParams;
  const plan = plans.find((p) => p.site.id === q.get('site')) ?? plans[0];
  const horizon = [14, 28, 42, 60].includes(Number(q.get('jours'))) ? Number(q.get('jours')) : 28;
  const allDays = q.get('tous') === '1';
  const items = config.items;
  const labels = Object.fromEntries(items.map((i) => [i.key, i.label]));
  const days = dailyProjection(plan, today, horizon, labels);
  const reserve = plan.stockNow.reserve;
  const link = (extra) => {
    const u = new URLSearchParams({ site: plan.site.id, jours: String(horizon), ...(allDays ? { tous: '1' } : {}), ...extra });
    return `/chronologie?${u}`;
  };
  const chips = (list) => `<div class="chips">${list.join('')}</div>`;
  const siteChips = plans.length > 1 ? chips(plans.map((p) => `<a class="btn" style="${p === plan ? 'background:var(--infobg);color:var(--info)' : ''}" href="${link({ site: p.site.id })}">${esc(p.site.name)}</a>`)) : '';
  const horizonChips = chips([14, 28, 42, 60].map((n) => `<a class="btn" style="${n === horizon ? 'background:var(--infobg);color:var(--info)' : ''}" href="${link({ jours: String(n) })}">${n} jours</a>`));

  const small = items.map((i) => {
    const values = days.map((d) => d.clean[i.key] ?? 0);
    const minV = Math.min(...values);
    const minDay = days[values.indexOf(minV)];
    const cls = minV < 0 ? 'negc' : minV < (reserve[i.key] ?? 0) ? 'lowc' : '';
    return `<div class="card"><div class="row" style="justify-content:space-between"><b style="font-size:13px">${esc(i.label)}</b>
      <span class="mut ${cls}" title="minimum sur la période">min ${minV}${minV < (reserve[i.key] ?? 0) ? ` le ${esc(formatDay(minDay.date))}` : ''}</span></div>
      ${sparkline(values, reserve[i.key] ?? 0, plan.stockNow.total[i.key] ?? 0)}
      <div class="mut" style="font-size:11px">réserve ${reserve[i.key] ?? 0} · total ${plan.stockNow.total[i.key] ?? 0}</div></div>`;
  }).join('');

  const tag = (cls, text, title = '') => `<span class="${cls}"${title ? ` title="${esc(title)}"` : ''}>${esc(text)}</span>`;
  const rows = days.filter((d) => allDays || d.date === today || closureOn(d.date, plan.rules)?.from === d.date || d.arrivals.length || d.departures.length || d.preps.length || d.pickups.length
    || d.returns.length || d.deadlines.length || d.announces.length || d.alerts.length).map((d) => {
    const ev = [];
    for (const s of d.departures) ev.push(tag('info', `Départ ${plan.multi ? `${s.propertyName} ` : ''}(${s.setup.guests} pers.)`));
    for (const s of d.arrivals) ev.push(tag('info', `Arrivée ${plan.multi ? `${s.propertyName} ` : ''}(${s.setup.guests} pers.${s.setup.assumed ? ', inconnu' : ''})`));
    if (d.preps.length) ev.push(tag('warn', `Lits préparés −${pieces(d.prepItems)}`, itemLines(d.prepItems, items).join(', ')));
    for (const p of d.pickups) ev.push(tag(p.skipped ? 'info' : p.announced ? 'ok' : 'warn', `Ramassage ${pieces(p.items)} pièces${p.skipped ? ' (à la main)' : p.announced ? ' (annoncé)' : ''}`, itemLines(p.items, items).join(', ')));
    if (d.returns.length) ev.push(tag('ok', `Retour attendu +${pieces(d.returnItems)}`, itemLines(d.returnItems, items).join(', ')));
    for (const p of d.deadlines) ev.push(tag('bad', `Retour limite (ramassage du ${formatDay(p.date)})`));
    for (const p of d.announces) ev.push(tag('warn', `Annonce du ramassage du ${formatDay(p.date)}`));
    const closedDay = closureOn(d.date, plan.rules);
    if (closedDay && (d.date === today || closedDay.from === d.date)) ev.push(tag('warn', `Blanchisserie indisponible jusqu’au ${formatDay(closedDay.to)}${closedDay.label ? ` (${closedDay.label})` : ''}`));
    for (const a of d.alerts) ev.push(tag(a.level, `⚠ ${a.text}`));
    const cells = items.map((i) => {
      const v = d.clean[i.key] ?? 0;
      return `<td class="n ${v < 0 ? 'negc' : v < (reserve[i.key] ?? 0) ? 'lowc' : ''}">${v}</td>`;
    }).join('');
    const off = !isLaundryDay(d.date, plan.rules);
    return `<tr class="${d.alerts.length ? 'alert' : ''}"><td class="sticky"${off ? ' style="color:var(--mut)"' : ''}><b>${dow(d.date)} ${Number(d.date.slice(8))}/${Number(d.date.slice(5, 7))}</b>${d.date === today ? ' <span class="badge info">auj.</span>' : ''}</td>
      <td class="ev">${ev.join('') || '<span class="mut">—</span>'}</td>${cells}</tr>`;
  }).join('');

  const alertDays = days.filter((d) => d.alerts.length);
  return page(ctx, 'Chronologie', `<h1>Chronologie</h1>
    <p class="sub">Réservations, linge consommé, passages de la blanchisserie et stock propre projeté en fin de journée, du ${esc(formatDay(today))} au ${esc(formatDay(addDays(today, horizon - 1)))}. Hypothèse : chaque lot revient à sa date limite (sinon au délai convenu, ou 7 jours après le ramassage).</p>
    ${siteChips}${horizonChips}
    ${alertDays.length ? `<div class="card bad"><b>${alertDays.length} jour(s) en alerte</b> : ${alertDays.slice(0, 6).map((d) => `${esc(formatDay(d.date))} (${esc(d.alerts.map((a) => a.text).join(' ; '))})`).join(' · ')}${alertDays.length > 6 ? '…' : ''}</div>` : '<div class="card ok">Aucune alerte de stock sur la période.</div>'}
    <h2>Planning</h2><div class="card">${ganttSvg(plan, days, today)}</div>
    <h2>Stock propre projeté</h2><div class="small">${small}</div>
    <h2>Jour par jour</h2>
    <div class="row"><a class="btn" href="${link({ tous: allDays ? '0' : '1' })}">${allDays ? 'Seulement les jours avec événement' : 'Afficher tous les jours'}</a></div>
    <div class="card scroll tl" style="margin-top:10px"><table><tr><th class="sticky">Jour</th><th>Événements</th>${items.map((i) => `<th class="n" title="${esc(i.label)}">${esc(i.label.length > 12 ? `${i.label.slice(0, 11)}…` : i.label)}</th>`).join('')}</tr>${rows}</table></div>
    <p class="mut">Chiffres : stock propre en fin de journée. <span style="color:var(--warn);font-weight:600">Orange</span> : sous la réserve. <span style="color:var(--bad);font-weight:700">Rouge</span> : manque.</p>`);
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

async function pageSettings(env, ctx) {
  const { general: g } = await loadConfig(env);
  return page(ctx, 'Réglages', `<h1>Réglages généraux</h1>
    <form method="post" action="/reglages" class="card"><div class="fields">
      <div><label>Adresse d’expédition (domaine authentifié chez Brevo)</label><input name="mailFrom" value="${esc(g.mailFrom)}" required></div>
      <div><label>Nom d’expéditeur</label><input name="mailFromName" value="${esc(g.mailFromName)}"></div>
      <div><label>Alertes (« point à vérifier ») envoyées à</label><input name="alertTo" value="${esc(g.alertTo.join(', '))}"></div>
      <div><label>Annonces à partir de (heure)</label>${num('sendFrom', g.sendFrom, 'max="23"')}</div>
      <div><label>Annonces jusqu’à (heure, exclue)</label>${num('sendUntil', g.sendUntil, 'max="24"')}</div>
    </div>
    <label class="inline" style="margin-top:12px"><input type="checkbox" name="includeTentative" ${g.includeTentative ? 'checked' : ''}> Compter aussi les réservations provisoires (tentative)</label>
    <div class="actions"><button class="primary">Enregistrer</button></div></form>`);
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
  };
  await saveConfig(env, config, { by: ctx.user, what: 'Réglages généraux', details: config.general });
  return redirect('/reglages', 'Réglages enregistrés');
}

// --- Journal ------------------------------------------------------------------------------

async function pageJournal(env, ctx) {
  const tz = env.TZ || 'Europe/Paris';
  const [log, configLog] = await Promise.all([loadLog(env), loadConfigLog(env)]);
  const kinds = { annonce: 'ok', correctif: 'info', annulation: 'warn', alerte: 'bad' };
  const sent = log.length ? log.map((e) => `<div class="card"><div class="row">${badge(kinds[e.kind] ?? 'info', e.kind)}
    <span class="mut">${esc(dt(e.at, tz))}${e.siteName ? ` · ${esc(e.siteName)}` : ''} · ${esc((e.to || []).join(', '))}</span></div>
    <details><summary>${esc(e.subject)}</summary><pre>${esc(e.text)}</pre></details></div>`).join('') : '<div class="card mut">Aucun envoi.</div>';
  const changes = configLog.length ? `<div class="card scroll"><table><tr><th>Date</th><th>Par</th><th>Modification</th></tr>
    ${configLog.map((c) => `<tr><td>${esc(dt(c.at, tz))}</td><td>${esc(c.by)}</td><td>${esc(c.what)}${c.details?.changes
      ? `<br><span class="mut">${Object.entries(c.details.changes).map(([k, [a, b]]) => `${esc(k)} : ${a} → ${b}`).join(' · ')}${c.details.reason ? ` — ${esc(c.details.reason)}` : ''}</span>` : ''}</td></tr>`).join('')}
    </table></div>` : '<div class="card mut">Aucune modification.</div>';
  return page(ctx, 'Journal', `<h1>Journal</h1><h2>Envois (90 jours)</h2>${sent}<h2>Modifications de configuration</h2>${changes}`);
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

async function postForget(env, ctx, form) {
  const key = String(form.get('key') ?? '');
  if (!/^[\w-]+:\d{4}-\d{2}-\d{2}$/.test(key)) return redirect('/', 'Ramassage inconnu', 'err');
  await forgetPickups(env, [key]);
  await saveConfig(env, await loadConfig(env), { by: ctx.user, what: `Annonce oubliée : ${key}` });
  return redirect('/', 'Annonce oubliée : le ramassage sera réannoncé au prochain passage');
}

// --- Routage ---------------------------------------------------------------------------------

export const DEFAULT_DOCS_URL = 'https://github.com/kemathy/ha-lodgify-laundry-addon/blob/main/lodgify_laundry/DOCS.md';

export async function handleUi(request, env, _workerCtx, baseCtx) {
  const ctx = { ...baseCtx, docsUrl: env.DOCS_URL || DEFAULT_DOCS_URL };
  const route = `${request.method} ${ctx.url.pathname}`;
  const form = request.method === 'POST' ? await request.formData().catch(() => new FormData()) : null;
  if (form) await clearCalendarCache(env).catch(() => {});
  switch (route) {
    case 'GET /': return pageState(env, ctx);
    case 'GET /chronologie': return pageTimeline(env, ctx);
    case 'GET /stock': return pageStock(env, ctx);
    case 'POST /stock': return postStock(env, ctx, form);
    case 'GET /logements': return pageProperties(env, ctx);
    case 'POST /logements': return postProperty(env, ctx, form);
    case 'GET /lieux': return pageSites(env, ctx);
    case 'POST /lieux': return postSite(env, ctx, form);
    case 'POST /lieux/nouveau': return postNewSite(env, ctx, form);
    case 'POST /lieux/fermeture/ajouter': return postAddClosure(env, ctx, form);
    case 'POST /lieux/fermeture/supprimer': return postDeleteClosure(env, ctx);
    case 'POST /lieux/supprimer': return postDeleteSite(env, ctx);
    case 'GET /articles': return pageItems(env, ctx);
    case 'POST /articles': return postItems(env, ctx, form);
    case 'GET /ramassage': return pageAdjust(env, ctx);
    case 'POST /ramassage': return postAdjust(env, ctx, form);
    case 'POST /ramassage/retablir': return postResetAdjust(env, ctx);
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
    case 'GET /journal': return pageJournal(env, ctx);
    case 'POST /actions/run': return postRun(env, ctx);
    case 'POST /actions/forget': return postForget(env, ctx, form);
    case 'GET /api/plan':
      return new Response(JSON.stringify(await runPipeline(env, { dryRun: true }), null, 2), {
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    default:
      return page(ctx, 'Introuvable', '<h1>Page introuvable</h1>');
  }
}

