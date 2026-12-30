// Kit d'interface : jetons de style alignés sur Home Assistant, icônes,
// gabarit de page (onglets, panneau latéral, palette de commandes), statuts.
//
// L'interface s'affiche dans Home Assistant (Ingress, iframe de même origine).
// Le thème de Home Assistant ne traverse pas l'iframe : un petit script lit la couleur
// de fond du document parent pour choisir le mode clair ou sombre. Sans accès au parent,
// la préférence de l'appareil s'applique. Les couleurs sont celles de theme4.js.

import { accentCss } from './accent.js';
import { esc, formatDay } from './linen.js';
import { CSS4, JS4 } from './theme4.js';

// --- Icônes (SVG en ligne, trait 2 px, 24 × 24) --------------------------------------------

const PATHS = {
  today: '<path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M16 3v4M8 3v4M4 11h16"/><path d="M8 15h2v2H8z"/>',
  planning: '<path d="M4 6h10M4 12h16M4 18h7"/><circle cx="17" cy="6" r="2"/><circle cx="14" cy="18" r="2"/>',
  stock: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  settings: '<path d="M10.3 4.3c.4-1.7 3-1.7 3.4 0a1.7 1.7 0 0 0 2.6 1.1c1.5-.9 3.3.8 2.4 2.4a1.7 1.7 0 0 0 1 2.5c1.8.4 1.8 3 0 3.4a1.7 1.7 0 0 0-1 2.6c.9 1.5-.9 3.3-2.4 2.4a1.7 1.7 0 0 0-2.6 1c-.4 1.8-3 1.8-3.4 0a1.7 1.7 0 0 0-2.5-1c-1.6.9-3.4-.9-2.5-2.4a1.7 1.7 0 0 0-1-2.6c-1.7-.4-1.7-3 0-3.4a1.7 1.7 0 0 0 1-2.5c-.9-1.6.9-3.3 2.5-2.4 1 .6 2.3 0 2.5-1.1z"/><circle cx="12" cy="12" r="3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  pencil: '<path d="M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  truck: '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7z"/><circle cx="7" cy="17.5" r="1.5"/><circle cx="17" cy="17.5" r="1.5"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11.5v-7a1.5 1.5 0 0 1 3 0V12M14 6.5a1.5 1.5 0 0 1 3 0V12M17 8.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7l-3-4.6a1.5 1.5 0 0 1 2.4-1.8L8 13"/>',
  send: '<path d="M10 14L21 3M21 3l-6.5 18a.6.6 0 0 1-1 0L10 14l-7-3.5a.6.6 0 0 1 0-1z"/>',
  merge: '<path d="M7 18V6M7 6L4 9M7 6l3 3"/><path d="M17 6v4a4 4 0 0 1-4 4H7"/>',
  split: '<path d="M7 3v6a4 4 0 0 0 4 4h6M17 13l-3-3M17 13l-3 3M7 21v-6"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-1"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16"/><path d="M20 21v-5h-5"/>',
  calendar: '<path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM16 3v4M8 3v4M4 11h16"/>',
  home: '<path d="M5 12H3l9-9 9 9h-2M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/><path d="M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6"/>',
  map: '<path d="M12 21s-7-6.3-7-11a7 7 0 0 1 14 0c0 4.7-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  shirt: '<path d="M15 4l6 2v5h-3v8a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-8H3V6l6-2a3 3 0 0 0 6 0"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 18h4"/>',
  rss: '<path d="M5 19h.01M4 4a16 16 0 0 1 16 16M4 11a9 9 0 0 1 9 9"/>',
  sliders: '<path d="M4 6h8M16 6h4M4 12h2M10 12h10M4 18h12M20 18h0"/><circle cx="14" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M5 6h.01M5 12h.01M5 18h.01"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  key: '<circle cx="7.5" cy="15.5" r="3.5"/><path d="M10 13l9-9"/><path d="M16 7l2 2"/><path d="M14 9l2 2"/>',
  broom: '<path d="M14 3l7 7"/><path d="M18 7l-7.5 7.5"/><path d="M10.5 14.5c-2 0-4.5 1-6.5 6.5 5.5-2 6.5-4.5 6.5-6.5z"/><path d="M7 17.5l-1.5-1.5"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
  tasks: '<path d="M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17"/><path d="M12 6h8M12 12h8M12 18h8"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
};

export function icon(name, size = 18, label = '') {
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}>${PATHS[name] ?? ''}</svg>`;
}

// --- Statuts (couleur + icône + libellé, jamais la couleur seule) ------------------------

export const TONES = ['neutral', 'info', 'ok', 'warn', 'bad'];

/** Puce de statut ; `short` : libellé compact affiché sur téléphone (le libellé complet reste en info-bulle). */
/**
 * Bloc repliable : titre + résumé d'une ligne visibles, détail affiché à la demande.
 * Pour garder l'interface épurée sans retirer d'information.
 */
export function fold(title, summary, inner, { open = false, id = '', cls = '' } = {}) {
  return `<details class="fold${cls ? ` ${cls}` : ''}"${id ? ` id="${id}"` : ''}${open ? ' open' : ''}><summary><span class="fold-t"><b>${title}</b>${summary ? `<span class="fold-s">${summary}</span>` : ''}</span><svg class="fold-c" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary><div class="fold-b">${inner}</div></details>`;
}

export function chip(tone, iconName, label, title = '', short = '') {
  const tip = title || (short ? label : '');
  const text = short ? `<span class="lg">${esc(label)}</span><span class="sh">${esc(short)}</span>` : esc(label);
  return `<span class="chip t-${tone}"${tip ? ` title="${esc(tip)}"` : ''}${short ? ` aria-label="${esc(label)}"` : ''}>${iconName ? icon(iconName, 14) : ''}${text}</span>`;
}

/** Statut d'un ramassage, pour les listes et le panneau. */
export function pickupState(p, today, { pending = false } = {}) {
  if (!p.departures.length && p.announced) return { tone: 'bad', icon: 'x', label: 'Annulation à envoyer' };
  if (p.announced && pending) return { tone: 'warn', icon: 'pencil', label: 'Correctif en attente' };
  if (p.announced && p.unsent) return { tone: 'neutral', icon: 'pencil', label: 'Modifié, non signalé' };
  if (p.announced) return { tone: 'info', icon: 'check', label: 'Annoncé' };
  if (p.skipped) return { tone: 'neutral', icon: 'hand', label: 'Géré à la main' };
  if (p.notifyBy <= today) return { tone: 'warn', icon: 'clock', label: 'À annoncer' };
  return { tone: 'neutral', icon: 'calendar', label: `Prévu · annonce le ${formatDay(p.notifyBy)}` };
}

export function pickupChip(p, today, opts) {
  const st = pickupState(p, today, opts);
  return chip(st.tone, st.icon, st.label);
}

// --- Style -----------------------------------------------------------------------------

export const CSS = `
:root{color-scheme:light dark;
--ll-bg:#f4f5f7;--ll-card:#ffffff;--ll-raised:#ffffff;--ll-text:#1c1d1f;--ll-muted:#62656b;--ll-line:#e2e4e8;--ll-accent:#03a9f4;--ll-accent-text:#0b6aa2;
--ll-font:Roboto,"Segoe UI",system-ui,-apple-system,sans-serif;--ll-radius:12px;--ll-radius-s:8px;
--t-neutral-bg:#eef0f3;--t-neutral-fg:#4a4f57;--t-info-bg:#e1f1fd;--t-info-fg:#0b5f99;--t-ok-bg:#e3f4e5;--t-ok-fg:#23692c;
--t-warn-bg:#fff1dc;--t-warn-fg:#8a4b00;--t-bad-bg:#fde6e6;--t-bad-fg:#a12424;--ll-hatch:#e9e2d3;--ll-closed:#fff3df}
:root[data-theme=dark]{--ll-bg:#111214;--ll-card:#1c1d20;--ll-raised:#24262a;--ll-text:#e9eaec;--ll-muted:#a0a4ab;--ll-line:#2f3136;--ll-accent-text:#7cc8f8;
--t-neutral-bg:#2a2c31;--t-neutral-fg:#c3c7ce;--t-info-bg:#11324a;--t-info-fg:#8ccdf9;--t-ok-bg:#16351c;--t-ok-fg:#8fd69a;
--t-warn-bg:#3b2a10;--t-warn-fg:#f4c271;--t-bad-bg:#3e1a1a;--t-bad-fg:#f5a3a3;--ll-hatch:#3a3326;--ll-closed:#33280f}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--ll-bg:#111214;--ll-card:#1c1d20;--ll-raised:#24262a;--ll-text:#e9eaec;--ll-muted:#a0a4ab;--ll-line:#2f3136;--ll-accent-text:#7cc8f8;
--t-neutral-bg:#2a2c31;--t-neutral-fg:#c3c7ce;--t-info-bg:#11324a;--t-info-fg:#8ccdf9;--t-ok-bg:#16351c;--t-ok-fg:#8fd69a;
--t-warn-bg:#3b2a10;--t-warn-fg:#f4c271;--t-bad-bg:#3e1a1a;--t-bad-fg:#f5a3a3;--ll-hatch:#3a3326;--ll-closed:#33280f}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--ll-bg);color:var(--ll-text);font:14px/1.5 var(--ll-font)}
a{color:var(--ll-accent-text)}.ic{flex:none;vertical-align:middle}
.num,.n,td.n,.kpi b,.tab-nums{font-variant-numeric:tabular-nums}
/* En-tête et onglets */
.top{position:sticky;top:0;z-index:20;background:var(--ll-card);border-bottom:1px solid var(--ll-line)}
.top .in{max-width:1180px;margin:0 auto;padding:0 16px;display:flex;align-items:center;gap:4px;min-height:52px}
.brand{display:flex;align-items:center;gap:8px;font-weight:600;font-size:15px;margin-right:12px;color:var(--ll-text);text-decoration:none}
.brand .logo{width:28px;height:28px;border-radius:8px;background:var(--ll-accent);color:#fff;display:grid;place-items:center}
.tabs{display:flex;gap:2px;flex:1}.tabs a{display:flex;align-items:center;gap:7px;padding:0 14px;height:52px;color:var(--ll-muted);text-decoration:none;font-weight:500;border-bottom:2px solid transparent}
.tabs a:hover{color:var(--ll-text)}.tabs a.on{color:var(--ll-accent-text);border-bottom-color:var(--ll-accent)}
.tabs .count{background:var(--t-warn-bg);color:var(--t-warn-fg);border-radius:999px;font-size:11px;font-weight:700;padding:0 6px;line-height:18px}
.topact{display:flex;gap:4px}.iconbtn{display:inline-grid;place-items:center;width:36px;height:36px;border-radius:50%;border:0;background:none;color:var(--ll-muted);cursor:pointer;padding:0}
.iconbtn:hover{background:var(--t-neutral-bg);color:var(--ll-text)}
.subnav{max-width:1180px;margin:0 auto;padding:10px 16px 0;display:flex;gap:6px;flex-wrap:wrap}
.subnav a{padding:6px 12px;border-radius:999px;color:var(--ll-muted);text-decoration:none;font-weight:500;font-size:13px;border:1px solid var(--ll-line);background:var(--ll-card)}
.subnav a.on{background:var(--t-info-bg);color:var(--t-info-fg);border-color:transparent}
main{max-width:1180px;margin:0 auto;padding:18px 16px 64px}main>h1+.sub{margin-bottom:16px}main>h1{margin-bottom:2px}
h1{font-size:22px;font-weight:600;margin:0;letter-spacing:-.01em}h2{font-size:16px;font-weight:600;margin:26px 0 10px}h3{font-size:15px;font-weight:600;margin:0}
.head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px}.sub{color:var(--ll-muted);font-size:13px;margin:2px 0 0}
.mut{color:var(--ll-muted);font-size:13px}.small{font-size:12px}
.card{background:var(--ll-card);border:1px solid var(--ll-line);border-radius:var(--ll-radius);padding:16px;margin:0 0 12px}
.card.flat{padding:0;overflow:hidden}.card.flat:has(details.menu){overflow:visible}.card.flat:has(details.menu[open]){position:relative;z-index:36}.card.t-bad{background:var(--t-bad-bg);color:var(--t-bad-fg);border-color:transparent}
.card.t-warn{background:var(--t-warn-bg);color:var(--t-warn-fg);border-color:transparent}.card.t-ok{background:var(--t-ok-bg);color:var(--t-ok-fg);border-color:transparent}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.between{justify-content:space-between}.grow{flex:1;min-width:0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
/* Indicateurs */
.kpi{background:var(--ll-card);border:1px solid var(--ll-line);border-radius:var(--ll-radius);padding:14px 16px;display:flex;flex-direction:column;gap:2px;min-height:96px}
.kpi span{color:var(--ll-muted);font-size:12px;font-weight:500;text-transform:uppercase;letter-spacing:.03em}.kpi b{font-size:22px;font-weight:600}.kpi small{color:var(--ll-muted);font-size:12px}
.kpi svg.spark{width:100%;height:28px;margin-top:4px}
/* Puces de statut */
.chip{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;padding:3px 9px 3px 7px;border-radius:999px;white-space:nowrap;line-height:16px}
.t-neutral{background:var(--t-neutral-bg);color:var(--t-neutral-fg)}.t-info{background:var(--t-info-bg);color:var(--t-info-fg)}.t-ok{background:var(--t-ok-bg);color:var(--t-ok-fg)}
.t-warn{background:var(--t-warn-bg);color:var(--t-warn-fg)}.t-bad{background:var(--t-bad-bg);color:var(--t-bad-fg)}
/* Boîte « À faire » */
.inbox{display:flex;flex-direction:column}.inbox .item{display:flex;align-items:center;gap:12px;padding:12px 16px;border-top:1px solid var(--ll-line)}
.inbox .item:first-child{border-top:0}.inbox .ico{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;flex:none}
.inbox .txt{flex:1;min-width:0}.inbox .txt b{display:block;font-weight:600}.inbox .txt span{display:block;color:var(--ll-muted);font-size:13px}.inbox .txt>span:not(.help){display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.inbox .txt .help{margin-top:4px;color:var(--ll-text);font-size:13px}.inbox .item.acked .txt b{color:var(--ll-muted);font-weight:500}
.inbox .acts{flex:none;max-width:52%;justify-content:flex-end}
/* Listes de ramassages */
.plist{display:flex;flex-direction:column}.pk{display:grid;grid-template-columns:64px 1fr auto;gap:14px;align-items:center;padding:12px 16px;border-top:1px solid var(--ll-line);color:inherit;text-decoration:none}
.pk:first-child{border-top:0}.pk:hover{background:var(--t-neutral-bg)}
.date{display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:10px;background:var(--t-neutral-bg);height:56px;line-height:1.1}
.date small{font-size:11px;text-transform:uppercase;color:var(--ll-muted);font-weight:600}.date b{font-size:20px}.date i{font-style:normal;font-size:11px;color:var(--ll-muted)}
.pk .meta{color:var(--ll-muted);font-size:13px;margin-top:2px}.pk .warnline{color:var(--t-bad-fg);font-size:12px;margin-top:3px;display:flex;gap:4px;align-items:center}
/* Formulaires */
label{display:block;font-size:12px;font-weight:500;color:var(--ll-muted);margin:12px 0 4px}label.inline{display:inline-flex;gap:8px;align-items:center;color:var(--ll-text);font-size:14px;font-weight:400;margin:6px 14px 6px 0}
input,select,textarea{font:inherit;color:var(--ll-text);background:var(--ll-bg);border:1px solid var(--ll-line);border-radius:var(--ll-radius-s);padding:8px 10px;width:100%;min-height:38px}
input:focus,select:focus,textarea:focus{outline:2px solid var(--ll-accent);outline-offset:-1px}
input[type=checkbox],input[type=radio]{width:18px;height:18px;min-height:0;accent-color:var(--ll-accent)}input.num{width:84px;text-align:right}
.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:0 16px}
.btn,button{font:inherit;font-weight:600;font-size:14px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--ll-line);background:var(--ll-card);color:var(--ll-text);border-radius:999px;padding:0 16px;min-height:38px;cursor:pointer;text-decoration:none;white-space:nowrap}
.btn:hover,button:hover{background:var(--t-neutral-bg)}.btn.primary,button.primary{background:var(--ll-accent);border-color:var(--ll-accent);color:#fff}
.btn.primary:hover,button.primary:hover{filter:brightness(.95)}.btn.danger,button.danger{color:var(--t-bad-fg)}.btn.ghost,button.ghost{border-color:transparent;background:none}
.btn.small,button.small{min-height:32px;padding:0 12px;font-size:13px}
button:disabled{opacity:.5;cursor:not-allowed}.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}.actions form{display:inline}
.seg{display:inline-flex;border:1px solid var(--ll-line);border-radius:999px;overflow:hidden;background:var(--ll-card)}
.seg a{padding:6px 14px;color:var(--ll-muted);text-decoration:none;font-weight:500;font-size:13px;border-left:1px solid var(--ll-line)}.seg a:first-child{border-left:0}
.seg a.on{background:var(--t-info-bg);color:var(--t-info-fg)}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}
.chips label{display:inline-flex;flex-direction:column;align-items:flex-start;gap:0;margin:0;border:1px solid var(--ll-line);border-radius:12px;padding:8px 12px;color:var(--ll-text);font-size:14px;font-weight:500;cursor:pointer;background:var(--ll-card);min-height:44px;justify-content:center}
.chips label small{font-size:11px;font-weight:500;color:var(--ll-muted)}.chips label small.w{color:var(--t-bad-fg)}
.chips label:has(input:checked){background:var(--t-info-bg);border-color:var(--ll-accent);color:var(--t-info-fg)}.chips input{position:absolute;opacity:0;pointer-events:none}
.step{display:inline-flex;align-items:center;gap:4px}.step button{width:36px;min-height:36px;padding:0;border-radius:50%}.step input{width:64px;text-align:center}
/* Tableaux */
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--ll-line);vertical-align:middle}
th{color:var(--ll-muted);font-weight:500;font-size:12px;text-transform:uppercase;letter-spacing:.03em}.n{text-align:right}tr:last-child td{border-bottom:0}
.scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}tr.changed td{background:var(--t-warn-bg)}
td.lowc{color:var(--t-warn-fg);font-weight:600}td.negc{color:var(--t-bad-fg);font-weight:700;background:var(--t-bad-bg)}
details{margin-top:10px}summary{cursor:pointer;color:var(--ll-accent-text);font-weight:500}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--ll-bg);border:1px solid var(--ll-line);border-radius:var(--ll-radius-s);padding:12px;font:13px/1.55 ui-monospace,Menlo,monospace;margin:8px 0 0}
code{font:12px ui-monospace,Menlo,monospace;background:var(--t-neutral-bg);padding:1px 5px;border-radius:4px}
/* Planning */
.tl-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;border-radius:var(--ll-radius)}.tl-wrap svg{display:block}
.tl-wrap text{font:11px var(--ll-font);fill:var(--ll-text)}.tl-wrap .m{fill:var(--ll-muted)}.tl-wrap .h{font-weight:600;font-size:12px}
.tl-wrap a{cursor:pointer}.tl-wrap a:focus-visible rect,.tl-wrap a:focus-visible path{stroke:var(--ll-accent);stroke-width:3}
.legend{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12px;color:var(--ll-muted);margin:10px 0 0}.legend i{display:inline-block;width:14px;height:10px;border-radius:3px;margin-right:5px;vertical-align:middle}
.daylist .day{display:flex;gap:12px;padding:12px 16px;border-top:1px solid var(--ll-line)}.daylist .day:first-child{border-top:0}
.daylist .ev{display:flex;flex-wrap:wrap;gap:4px;min-width:0}.chip .sh{display:none}
.daylist .chip,.ev .chip{max-width:100%;overflow:hidden}.daylist .chip>span,.ev .chip>span{overflow:hidden;text-overflow:ellipsis}
/* Vue Lots */
.rots .rot{padding:12px 16px;border-top:1px solid var(--ll-line);display:grid;gap:6px}.rots .rot:first-child{border-top:0}.rots .rot.unc{background:var(--t-bad-bg)}
.rot-h{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}.rot-s{gap:6px;align-items:center;flex-wrap:wrap}.rot-s form{margin:0}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 16px}
.cal{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin:10px 0}.cal b{font-size:11px;color:var(--ll-muted);text-align:center;font-weight:500}
.cal-d{position:relative;text-align:center;padding:8px 0 12px;border-radius:8px;background:var(--t-neutral-bg);font-variant-numeric:tabular-nums;font-size:14px}.cal-d.off{background:var(--t-warn-bg);color:var(--t-warn-fg);font-weight:600}.cal-d.today{outline:2px solid var(--ll-accent)}
.cal-d i{position:absolute;left:50%;bottom:4px;width:6px;height:6px;margin-left:-3px;border-radius:50%;background:var(--ll-muted)}.cal-d i.me{background:var(--ll-accent)}
.cal-key{display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:middle;background:var(--t-warn-bg)}.cal-key.dot{border-radius:50%;width:8px;height:8px;background:var(--ll-muted)}.cal-key.dot.me{background:var(--ll-accent)}
.wz-steps{list-style:none;display:flex;gap:6px;padding:0;margin:4px 0 14px;flex-wrap:wrap}.wz-steps li{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--ll-muted)}.wz-steps li span{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;border:1.5px solid var(--ll-line);font-weight:700;font-size:12px}
.wz-steps li.on{color:var(--ll-text);font-weight:600}.wz-steps li.on span{border-color:var(--ll-accent);background:var(--ll-accent);color:#fff}.wz-steps li.done span{border-color:var(--t-ok-fg);color:var(--t-ok-fg)}.wz-steps li+li:before{content:'';width:14px;height:1.5px;background:var(--ll-line)}
.wz-list{display:flex;flex-direction:column}.wz-opt{display:flex;gap:12px;align-items:flex-start;padding:12px 16px;border-top:1px solid var(--ll-line);cursor:pointer;margin:0}.wz-opt:first-child{border-top:0}.wz-opt:has(input:checked){background:var(--t-info-bg)}.wz-opt input{width:auto;margin-top:3px}.wz-opt span{display:flex;flex-direction:column;gap:2px}.wz-opt small{color:var(--ll-muted)}
.wz-foot{justify-content:space-between;margin-top:14px}.wz-recap{display:grid;gap:12px}.wz-recap>div{display:flex;flex-direction:column;gap:2px}.wz-num{font-variant-numeric:tabular-nums;font-size:17px;font-weight:700}
.ag-day{margin:0 0 12px;scroll-margin-top:76px}.ag-h{position:sticky;top:0;z-index:5;background:var(--ll-bg);padding:8px 2px 6px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--ll-muted);display:flex;gap:8px;align-items:center}
.ag-h.today{color:var(--ll-accent-text)}.ag-h .cnt{font-weight:500;text-transform:none;letter-spacing:0}
.ag-list{background:var(--ll-card);border:1px solid var(--ll-line);border-radius:var(--ll-radius);overflow:visible}
.ag-row{display:grid;grid-template-columns:46px 30px minmax(0,1fr) auto;gap:8px;align-items:center;padding:10px 12px;border-top:1px solid var(--ll-line)}
.ag-list>.ag-row:first-child,.ag-list>.ag-now:first-child+.ag-row{border-top:0}
.ag-row.past>:not(.ag-acts),.ag-row.past .ag-acts>:not(details):not(.acts-m){opacity:.6}.ag-row.bad{box-shadow:inset 3px 0 0 var(--t-bad-fg)}
.ag-time{font-variant-numeric:tabular-nums;font-size:13px;color:var(--ll-muted);text-align:right}
.ag-ico{width:30px;height:30px;border-radius:8px;display:grid;place-items:center}
.ag-main{display:flex;flex-direction:row;flex-wrap:wrap;gap:2px 4px;align-items:center;min-width:0;color:inherit;text-decoration:none}.ag-main b{font-weight:600;overflow:hidden;text-overflow:ellipsis}
.ag-main small{color:var(--ll-muted);font-size:13px}.ag-main .chip{align-self:flex-start;margin-top:3px;margin-right:4px}.ag-main{flex-wrap:wrap}.ag-main>b,.ag-main>small{width:100%}
.ag-acts{display:flex;gap:4px;align-items:center}.ag-acts form{margin:0}.ag-acts .btn,.ag-acts button{min-height:40px}
.ag-more>summary{min-width:40px;justify-content:center;padding:0 8px}
.ag-now{display:flex;align-items:center;gap:8px;padding:0 12px;height:18px;color:var(--t-bad-fg);font-size:11px;font-weight:700}
.ag-now:after{content:'';flex:1;height:2px;background:var(--t-bad-fg);opacity:.7;border-radius:2px}
.ag-ann{display:flex;gap:8px;align-items:center;margin:0 0 8px;padding:2px 4px;border-radius:10px;font-size:14px;background:none!important}.ag-empty{margin:0 4px 8px;color:var(--ll-muted)}
.notice{display:flex;gap:10px;align-items:center;padding:8px 12px;margin:0 0 10px;border-radius:10px;background:var(--ll-soft,rgba(127,127,127,.08));color:inherit;text-decoration:none;font-size:14px}.notice b{font-weight:600}.notice svg{flex:none;color:var(--ll-muted)}
.hero{margin:4px 0 0}.hero-l{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--ll-muted);margin:0 2px 8px}.hero-l .mut{text-transform:none;letter-spacing:0;font-weight:500}
.hero-c{padding:16px}.hero-t{font-size:18px;display:block;margin-bottom:2px}.hero-a{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}.hero-a:empty{display:none}.hero-a .ag-more{margin-left:auto}.hero-a form{margin:0}.hero-c .ag-al{margin-top:10px}.hero .inbox .item{padding:16px}.hero .inbox .txt b{font-size:17px}.hero-more{margin-top:8px}
.feed{position:relative;margin-left:7px;padding-left:18px;border-left:2px solid var(--ll-line)}
.feed .ag-day{margin:0 0 6px}.feed .ag-h{position:sticky}.feed .ag-h:before{content:'';position:absolute;left:-25px;top:50%;margin-top:-6px;width:12px;height:12px;border-radius:50%;background:var(--ll-bg);border:2px solid var(--ll-muted);box-sizing:border-box}
.feed .ag-h.today:before{background:var(--ll-accent);border-color:var(--ll-accent);box-shadow:0 0 0 4px var(--ll-bg)}
.feed .ag-list{background:none;border:0;border-radius:0}.feed .ag-row{padding-left:0;padding-right:0}.feed .ag-row:first-child,.feed .ag-now:first-child+.ag-row{border-top:0}.feed .ag-ann{margin-left:-4px}
.feed>.ag-quiet{position:relative;margin:0 0 6px}.feed>.ag-quiet>summary{padding:8px 2px}.feed>.ag-quiet>summary:before{content:'';position:absolute;left:-23px;top:15px;width:8px;height:8px;border-radius:50%;background:var(--ll-line)}
.feed .ag-now{padding-left:0}.feed .ag-row.bad{background:none;box-shadow:none;border-left:0}.feed .ag-row.bad .ag-ico{background:var(--t-bad-bg)}
.brief{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}.brief .chip{text-decoration:none;padding:6px 10px;font-size:13px;white-space:normal;max-width:100%;height:auto;line-height:1.35}.head .sub .chip{text-decoration:none}.ag-ann>span{color:var(--ll-text)}.ag-ann.mut>span{color:var(--ll-muted)}.ag-day .ag-ann a,.rs .ag-ann a{text-decoration:none;color:var(--ll-accent-text);font-weight:500}.ind.card{gap:0}.ind .ind-row{padding:12px 0;border-top:1px solid var(--ll-line)}.ind .ind-row:first-child{border-top:0;padding-top:0}.ind .ind-row:last-child{padding-bottom:0}.ind .low{font-weight:400}.ind-row{color:inherit;text-decoration:none}.ind-spark{min-width:120px}.ag-ann.mut{padding:2px 4px;font-size:13px}.ag-ann svg{flex:none}.ag-ann a{color:inherit;text-decoration:underline}.ag-quiet{margin:0 0 12px}.ag-stock{margin:6px 0 0}.ag-stock>summary{list-style:none;cursor:pointer;display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:var(--ll-accent,#0b6bcb);padding:6px 2px}.ag-stock>summary::-webkit-details-marker{display:none}.ag-stock>.card{margin-top:4px;font-size:14px}.ag-stock p{margin:0 0 10px}.ag-stock h4{margin:4px 0 8px}.dstk{margin:0;padding-left:18px;columns:2 240px;column-gap:24px}.dstk li{margin:2px 0;break-inside:avoid}.dstk .lowc{color:var(--t-warn-fg)}.dstk .negc{color:var(--t-bad-fg);font-weight:600}.ag-quiet>.ag-stock{margin:0 0 4px 20px}.ag-quiet>summary{list-style:none;cursor:pointer;color:var(--ll-muted);font-size:13px;padding:6px 2px}.ag-quiet>summary::-webkit-details-marker{display:none}
.ag-banner{display:flex;gap:10px;align-items:center;padding:12px 14px;border-radius:var(--ll-radius);font-weight:600;margin:0 0 14px}
.ag-banner small{font-weight:400;display:block;opacity:.85}
.wkstrip{position:sticky;top:0;z-index:6;background:var(--ll-bg);display:grid;grid-template-columns:repeat(7,1fr);gap:4px;padding:6px 0 8px;margin-bottom:4px;height:72px;box-sizing:border-box;align-items:center}
.wkstrip span.past{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 0;font-size:11px;color:var(--ll-muted);opacity:.45}.wkstrip span.past b{font-size:16px}.ag-quiet>.anchor{display:block;scroll-margin-top:120px}.wkstrip a{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 0;border-radius:10px;color:inherit;text-decoration:none;font-size:11px;color:var(--ll-muted)}
.wkstrip a b{font-size:16px;color:var(--ll-text)}.wkstrip a.today{background:var(--t-info-bg)}.wkstrip a.today b{color:var(--ll-accent-text)}
.wkstrip i{width:6px;height:6px;border-radius:50%;background:transparent}.wkstrip i.on{background:var(--ll-muted)}.wkstrip i.warn{background:var(--t-warn-fg)}.wkstrip i.bad{background:var(--t-bad-fg)}
.wkstrip ~ .ag-day .ag-h{top:72px}
.ind{display:grid;gap:10px}.ind-row{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.stockbars{display:grid;gap:2px}.sb{display:grid;grid-template-columns:minmax(120px,200px) minmax(80px,1fr) minmax(0,330px);gap:10px;align-items:center;padding:8px 12px;border-top:1px solid var(--ll-line)}.sb:first-child{border-top:0}
.sb .bar{height:10px;border-radius:5px;background:var(--ll-line);position:relative;overflow:hidden}.sb .bar b{position:absolute;inset:0 auto 0 0;border-radius:5px;background:var(--ll-accent)}.sb .bar b.warn{background:var(--t-warn-fg)}.sb .bar b.bad{background:var(--t-bad-fg)}
.sb .bar i{position:absolute;top:-2px;bottom:-2px;width:2px;background:var(--ll-text);opacity:.5}
@media (max-width:720px){.sb{grid-template-columns:1fr 1fr}.sb>span.small{grid-column:1/-1}.ag-row{grid-template-columns:38px 28px minmax(0,1fr) auto;row-gap:6px}.ag-acts{grid-column:4;grid-row:1;justify-content:flex-end}.ag-row:has(.ag-acts .primary) .ag-acts{grid-column:3/5;grid-row:2;justify-content:flex-start}.ag-acts:empty{display:none}.wkstrip ~ .ag-day .ag-h{top:72px}}
.dl-tl{list-style:none;margin:6px 0;padding:0 0 0 18px;border-left:2px solid var(--ll-line)}.dl-tl li{position:relative;padding:6px 0 6px 8px;display:flex;flex-direction:column;gap:1px}.dl-tl li:before{content:'';position:absolute;left:-25px;top:10px;width:12px;height:12px;border-radius:50%;background:var(--t-neutral-fg);border:2px solid var(--ll-card)}.dl-tl li.t-ok:before{background:var(--t-ok-fg)}.dl-tl li.t-warn:before{background:var(--t-warn-fg)}.dl-tl li.t-bad:before{background:var(--t-bad-fg)}.dl-tl li.t-info:before{background:var(--t-info-fg)}
.sms-prev{margin:10px 0 6px;display:grid;gap:4px}.sms-bubble{background:var(--t-ok-bg);color:var(--ll-text);border-radius:14px 14px 14px 4px;padding:8px 12px;max-width:360px;white-space:pre-wrap;font-size:14px;margin-top:6px}.sms-count.over{color:var(--t-warn-fg)}
.stk-list{list-style:none;margin:10px 0 0;padding:0}.stk-l{display:flex;gap:10px;align-items:flex-start;padding:7px 0;border-top:1px solid var(--ll-line)}.stk-l:first-child{border-top:0}.stk-more{border-top:1px solid var(--ll-line);padding-top:8px}.stk-more summary{cursor:pointer;color:var(--ll-accent-text,var(--ll-accent));font-size:14px}.stk-l .dot{flex:none;width:10px;height:10px;border-radius:50%;margin-top:6px;background:currentColor}.stk-l .dot.t-ok{color:#2e9d5b}.stk-l .dot.t-warn{color:#d08a00}.stk-l .dot.t-bad{color:#c0392b}.stepv{min-width:44px;min-height:36px;padding:4px 10px;border-radius:10px;border:1px dashed var(--ll-border,rgba(127,127,127,.4));background:transparent;color:inherit;font:inherit;font-variant-numeric:tabular-nums;cursor:pointer}.stepv:disabled{border-color:transparent;cursor:default;opacity:.8}.sheet-bg{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}.sheet-bg[hidden]{display:none}.sheet{width:100%;max-width:520px;background:var(--ll-card,#fff);color:var(--ll-fg,inherit);border-radius:18px 18px 0 0;padding:18px 18px calc(18px + var(--sb));box-shadow:0 -8px 30px rgba(0,0,0,.25)}@media (min-width:721px){.sheet-bg{align-items:center}.sheet{border-radius:18px}}.stepper{display:flex;align-items:center;justify-content:center;gap:14px;margin:8px 0 14px}.stepper button{width:56px;height:56px;border-radius:50%;font-size:28px;line-height:1;padding:0;display:inline-flex;align-items:center;justify-content:center}.stepper input{width:96px;text-align:center;font-size:28px;font-weight:600;padding:8px;font-variant-numeric:tabular-nums}.stepper input::-webkit-inner-spin-button{appearance:none;margin:0}.wz-steps{display:flex;gap:4px;margin:8px 0 12px}.wz-steps span{flex:1;height:4px;border-radius:2px;background:var(--ll-border,rgba(127,127,127,.3))}.wz-steps span.done{background:var(--ll-accent,#0b6bcb);opacity:.5}.wz-steps span.on{background:var(--ll-accent,#0b6bcb)}.fold{margin-top:12px;border:1px solid var(--ll-border,rgba(127,127,127,.25));border-radius:var(--ll-radius,12px);background:var(--ll-card,transparent)}.fold>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;padding:12px 14px;min-height:44px;box-sizing:border-box}.fold>summary::-webkit-details-marker{display:none}.fold-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.fold-t b{font-size:15px}.fold-s{font-size:13px;color:var(--ll-muted,#777);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fold[open]>summary .fold-s{white-space:normal}.fold-c{flex:none;color:var(--ll-muted,#777);transition:transform .15s}.fold[open]>summary .fold-c{transform:rotate(180deg)}.fold-b{padding:0 14px 14px}.fold-b>ul{margin:0;padding-left:18px}.fold-b>ul li{margin:3px 0}.fold.t-bad{border-color:transparent}.why{margin-top:6px;font-size:13px}.why summary{cursor:pointer;color:var(--ll-accent-text,var(--ll-accent));display:inline-flex;gap:4px;align-items:center;list-style:none}.why summary::-webkit-details-marker{display:none}.why ul,.why-card ul{margin:6px 0 0;padding-left:18px;color:var(--ll-text)}.why li,.why-card li{margin:2px 0}.why-card{font-size:14px}
.lots .lot{display:block;padding:12px 16px;border-top:1px solid var(--ll-line);color:inherit}.lots .lot:first-child{border-top:0}.lots .lot .lh a{color:inherit;text-decoration:none;min-width:0}.lots .lot .lh a:hover b{text-decoration:underline}
.lots-h{font-size:16px;margin:18px 0 8px}.lots-h .mut{font-weight:400}.lot-stays{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:3px;font-size:13px}.lot-stays li{padding-left:12px;position:relative}.lot-stays li:before{content:'';position:absolute;left:0;top:7px;width:5px;height:5px;border-radius:50%;background:var(--ll-muted)}
.lot-note{display:flex;gap:6px;align-items:flex-start;margin:6px 0 0;padding:6px 8px;border-radius:8px;background:var(--ll-soft,rgba(127,127,127,.08));font-size:13px;white-space:pre-wrap}.lot-note svg{flex:none;margin-top:2px}.lot-nr textarea{width:100%;margin-top:6px}.lot-ret{font-size:13px;margin-top:8px;display:flex;gap:6px;align-items:baseline;flex-wrap:wrap}.lot-acts{margin-top:10px;gap:6px;flex-wrap:wrap;align-items:flex-start}.lot-nr summary{list-style:none}.lot-nr summary::-webkit-details-marker{display:none}.lot-nr[open]{flex-basis:100%}.lot-nr form{margin-top:8px;gap:6px;flex-wrap:wrap;align-items:center}
.lh{display:flex;justify-content:space-between;align-items:center;gap:8px}.lh b{font-weight:600;min-width:0}
.track{position:relative;display:grid;grid-template-columns:repeat(3,1fr);margin:12px 0 2px}
.track:before{content:'';position:absolute;left:16.6%;right:16.6%;top:10px;height:2px;background:var(--ll-line)}
.st{position:relative;text-align:center;font-size:12px;color:var(--ll-muted);line-height:1.3}
.st i{display:block;width:22px;height:22px;border-radius:50%;margin:0 auto 4px;background:var(--ll-card);border:2px solid var(--ll-line)}
.st.done i{background:var(--t-ok-fg);border-color:var(--t-ok-fg)}.st.now i{background:var(--t-warn-bg);border-color:var(--t-warn-fg)}.st.next i{border-color:var(--t-warn-fg)}
.st b{display:block;color:var(--ll-text);font-weight:500;font-size:12px}
.wash-l{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid var(--ll-line)}.wash-l:first-child{border-top:0}.stepper.sm{margin:0;gap:8px}.stepper.sm button{width:40px;height:40px;font-size:22px}.stepper.sm input{width:56px;font-size:20px;padding:6px}
.rs{margin-top:12px;display:flex;flex-direction:column;gap:10px}.fact{display:flex;gap:12px;align-items:baseline}.fact-l{flex:none;width:112px;display:inline-flex;align-items:center;gap:6px;color:var(--ll-muted);font-size:14px}.fact-l svg{flex:none}.fact-v{min-width:0}.rs .ag-al{margin:0}.rs-acts{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.rs-acts:empty{display:none}.rs-acts .ag-more{margin-left:auto}.rs-acts .ag-al[open]{flex-basis:100%;order:-1}.rs-acts form{margin:0}
.grp{font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:var(--ll-muted);margin:22px 4px 8px}.fgroup{border:1px solid var(--ll-border,rgba(127,127,127,.25));border-radius:var(--ll-radius,12px);background:var(--ll-card,transparent);overflow:visible}.fgroup .fold{margin:0;border:0;border-radius:0;background:transparent;border-top:1px solid var(--ll-line)}.fgroup>.fold:first-child{border-top:0}.fgroup form.adj{margin:0}.adj-acts{display:none;gap:8px;padding:12px 14px;border-top:1px solid var(--ll-line);flex-wrap:wrap}.adj.dirty .adj-acts,.adj.has-ov .adj-acts{display:flex}.adj.has-ov:not(.dirty) .adj-acts .primary{display:none}
.ag-al{grid-column:3/-1;margin-top:-2px;font-size:13px;color:var(--t-bad-fg)}.ag-al>summary{list-style:none;cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--t-bad-bg);min-height:30px;box-sizing:border-box;color:var(--t-bad-fg);font-weight:500}.ag-al>summary::-webkit-details-marker{display:none}.ag-al>summary em{font-style:normal;text-decoration:underline;opacity:.85}.ag-al .fold-c{color:inherit;transform-box:fill-box;transform-origin:center}.ag-al[open]>summary .fold-c{transform:rotate(180deg)}.ag-al[open]>summary em{display:none}.ag-al ul{margin:8px 0 2px;padding:10px 12px 10px 28px;border-radius:10px;background:var(--t-bad-bg)}.ag-al li{margin:3px 0}
.lm{font-size:12px;color:var(--ll-muted);margin-top:8px;display:flex;gap:4px;align-items:flex-start}.lm.bad-t{color:var(--t-bad-fg)}
.lm span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.lm .ic{margin-top:1px}
.fbox{margin:0 0 12px}.fbox summary{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:500;color:var(--ll-muted);list-style:none;padding:6px 12px;border:1px solid var(--ll-line);border-radius:999px;background:var(--ll-card)}
.fbox summary::-webkit-details-marker{display:none}.fbox[open] summary{color:var(--t-info-fg);background:var(--t-info-bg);border-color:transparent}.fbox .filters{margin-top:8px}
/* Vue Semaine */
.wk{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;padding:10px;border-bottom:1px solid var(--ll-line);touch-action:pan-y}
.dd{display:flex;flex-direction:column;align-items:center;font-size:12px;color:var(--ll-muted);padding:6px 0 8px;border-radius:12px;text-decoration:none;min-height:64px}
.dd b{font-size:17px;font-weight:600;color:var(--ll-text);margin:2px 0 4px}.dd.sel{background:var(--t-info-bg)}.dd.sel b,.dd.sel{color:var(--t-info-fg)}.dd.off{opacity:.55}
.dd.today b{text-decoration:underline;text-underline-offset:3px}
.dots{display:flex;justify-content:center;gap:3px;min-height:7px;flex-wrap:wrap;max-width:34px}.dots span,.legend i[class^=k-]{width:7px;height:7px;border-radius:50%;display:inline-block}
.k-w{background:var(--t-warn-fg)}.k-o{background:var(--t-ok-fg)}.k-i{background:var(--t-info-fg)}.k-a{background:transparent;box-shadow:inset 0 0 0 2px var(--t-warn-fg)}.k-r{background:var(--t-bad-fg)}.k-n{background:var(--ll-muted)}.k-m{background:var(--ll-accent)}.k-c{background:var(--ll-hatch);box-shadow:inset 0 0 0 1px var(--t-warn-fg)}
.wdet{padding:12px 16px}.wdet h3{margin-bottom:6px}.wdet h3::first-letter{text-transform:uppercase}
.wrow{display:flex;gap:12px;align-items:center;padding:9px 0;border-top:1px solid var(--ll-line);color:inherit;text-decoration:none}.wrow:first-of-type{border-top:0}
.wrow b{display:block;font-weight:500}.wrow small{display:block;color:var(--ll-muted);font-size:12px}
.tile{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;flex:none}
a.chiplink{text-decoration:none;max-width:100%}a.chiplink .chip{cursor:pointer}a.chiplink:hover .chip{filter:brightness(.96)}
.filters{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}.filter{display:inline-flex;align-items:center;gap:6px;padding:5px 12px 5px 9px;border-radius:999px;border:1px solid var(--ll-line);background:var(--ll-card);color:var(--ll-muted);font-size:13px;font-weight:500;text-decoration:none;min-height:34px}
.filter.on{background:var(--t-info-bg);color:var(--t-info-fg);border-color:transparent}
/* Panneau latéral */
.scrim{position:fixed;inset:0;background:rgba(0,0,0,.35);opacity:0;pointer-events:none;transition:opacity .2s;z-index:40}
.drawer{position:fixed;top:0;right:0;bottom:0;width:min(560px,100%);background:var(--ll-card);border-left:1px solid var(--ll-line);transform:translateX(100%);transition:transform .22s ease;z-index:41;display:flex;flex-direction:column}
body.drawer-open .scrim{opacity:1;pointer-events:auto}body.drawer-open .drawer{transform:none}
.drawer .dh{display:flex;align-items:center;gap:8px;padding:10px 12px 10px 18px;border-bottom:1px solid var(--ll-line)}.drawer .db{overflow:auto;padding:18px;flex:1}
.drawer .db h1{font-size:19px}.section{border-top:1px solid var(--ll-line);padding-top:14px;margin-top:16px}
/* Palette, aide, toasts */
.overlay{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:60;display:none;align-items:flex-start;justify-content:center;padding-top:12vh}.overlay.on{display:flex}
.palette{width:min(560px,92vw);background:var(--ll-raised);border:1px solid var(--ll-line);border-radius:14px;box-shadow:0 20px 50px rgba(0,0,0,.25);overflow:hidden}
.palette input{border:0;border-bottom:1px solid var(--ll-line);border-radius:0;font-size:16px;padding:14px 16px;background:transparent;outline:none}
.palette ul{list-style:none;margin:0;padding:6px;max-height:50vh;overflow:auto}.palette li a,.palette li button{display:flex;width:100%;gap:10px;align-items:center;padding:10px 12px;border-radius:10px;color:var(--ll-text);text-decoration:none;border:0;background:none;justify-content:flex-start;font-weight:500;min-height:0}
.palette li.sel a,.palette li.sel button{background:var(--t-info-bg);color:var(--t-info-fg)}.palette kbd,.keys kbd{margin-left:auto;font:11px ui-monospace,monospace;border:1px solid var(--ll-line);border-radius:5px;padding:1px 6px;color:var(--ll-muted)}
.keys{width:min(420px,92vw);background:var(--ll-raised);border-radius:14px;padding:18px 20px}.keys div{display:flex;padding:6px 0;border-bottom:1px solid var(--ll-line)}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--ll-text);color:var(--ll-card);padding:10px 16px;border-radius:999px;font-weight:500;z-index:70;box-shadow:0 8px 24px rgba(0,0,0,.25);display:flex;gap:8px;align-items:center;max-width:92vw}
.toast.t-bad{background:var(--t-bad-fg);color:#fff}
footer{max-width:1180px;margin:0 auto;padding:0 16px 30px;color:var(--ll-muted);font-size:12px}footer a{color:var(--ll-muted)}
.only-mobile{display:none}
/* Menu « Actions » */
.menu{position:relative;margin:0}.menu summary{list-style:none}.menu summary::-webkit-details-marker{display:none}
.menu.up .menu-pop{top:auto;bottom:calc(100% + 6px)}
.menu-pop{position:absolute;right:0;top:calc(100% + 6px);z-index:35;min-width:260px;max-width:340px;background:var(--ll-raised);border:1px solid var(--ll-line);border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.18);padding:6px}
.menu-head{padding:10px 12px 8px;border-bottom:1px solid var(--ll-line);margin-bottom:4px}.menu-head b{display:block;font-size:14px;font-weight:600}.menu-head span{display:block;color:var(--ll-muted);font-size:13px;margin-top:4px}
.menu-pop a,.menu-pop button{display:flex;align-items:center;gap:12px;width:100%;min-height:46px;padding:8px 12px;border:0;border-radius:10px;background:none;color:var(--ll-text);font:inherit;font-weight:500;text-decoration:none;justify-content:flex-start;text-align:left;white-space:normal}
.menu-pop a:hover,.menu-pop button:hover{background:var(--t-neutral-bg)}.menu-pop form{margin:0;display:block}.menu-pop button small{display:block;color:var(--ll-muted);font-weight:400;font-size:12px}
.menu-pop button{flex-wrap:wrap}.menu-pop button small{flex-basis:100%;margin:-6px 0 0 30px}
.acts-m{flex:none;gap:6px;align-items:center}
/* Mobile : onglets en bas, cibles de 44 px */
@media (max-width:720px){
 .top .in{min-height:48px}.tabs{position:fixed;left:0;right:0;bottom:0;background:var(--ll-card);border-top:1px solid var(--ll-line);z-index:30;padding-bottom:var(--sb)}
 .tabs a{flex:1;flex-direction:column;gap:2px;height:56px;justify-content:center;font-size:11px;padding:0;border-bottom:0;border-top:2px solid transparent}.tabs a.on{border-top-color:var(--ll-accent)}
 .tabs .count{position:absolute;margin:-30px 0 0 22px}.brand span{display:none}main{padding-bottom:96px}
 .pk{grid-template-columns:56px 1fr}.pk .go{display:none}.btn,button{min-height:44px}.step button{width:44px;min-height:44px}
 .inbox .item{align-items:flex-start}.inbox .txt{min-width:0}
 .inbox .item:has(.acts-m form button.primary){flex-wrap:wrap}.inbox .item:has(.acts-m form button.primary) .acts-m{width:100%;justify-content:flex-end}
 .chip .lg{display:none}.chip .sh{display:inline}.fbox.only-mobile{display:block}
 .seg a{padding:6px 11px}
 .daylist .chip,.ev .chip{font-size:12px;padding:3px 8px 3px 6px;gap:4px}.daylist .day{gap:10px;padding:10px 12px}.daylist .date{height:50px}
 .inbox .txt .only-desktop{display:none}.acts-m.only-mobile{display:flex}
 .menu summary span{display:none}.menu summary{width:40px;padding:0;border-radius:50%}
 .menu[open] summary::before{content:'';position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:34}
 .menu-pop{position:fixed;left:8px;right:8px;bottom:calc(8px + var(--sb));top:auto;max-width:none;border-radius:18px;padding:8px 8px 10px;max-height:70vh;overflow:auto}
 /* En-tête : Home Assistant affiche déjà le titre du panneau */
 .top{position:static;border:0;background:none}.top .in{min-height:0;padding:0}.brand,.topact{display:none}
 .only-desktop{display:none}.only-mobile{display:block}.drawer{width:100%}.kpi b{font-size:19px}
 footer{padding-bottom:90px}
}
/* Compatibilité avec les classes historiques */
.badge{display:inline-flex;align-items:center;font-size:12px;font-weight:600;padding:3px 9px;border-radius:999px}
.ok{background:var(--t-ok-bg);color:var(--t-ok-fg)}.warn{background:var(--t-warn-bg);color:var(--t-warn-fg)}.bad{background:var(--t-bad-bg);color:var(--t-bad-fg)}.info{background:var(--t-info-bg);color:var(--t-info-fg)}
.card.ok,.card.warn,.card.bad,.card.info{border-color:transparent}.low{color:var(--t-bad-fg);font-weight:600}ul{margin:6px 0;padding-left:20px}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

// --- Scripts (amélioration progressive : tout fonctionne aussi sans) ----------------------

const BRIDGE = `(function(){
function lum(c){var m=c.match(/\\d+(\\.\\d+)?/g);if(!m||m.length<3)return null;return (0.299*m[0]+0.587*m[1]+0.114*m[2])/255;}
// Dans Home Assistant, c'est lui qui laisse la marge de l'iPhone sous le module : ne pas en ajouter
// une autre. Sans mesure ni accès à la page de Home Assistant, qui peuvent échouer dans son application.
if(window.parent!==window)document.documentElement.classList.add('in-ha');
// La barre du bas prend la couleur de fond de Home Assistant pour se prolonger jusqu'au bord
function dock(){try{var p=window.parent;if(p===window)return;var h=p.document.querySelector('home-assistant')||p.document.documentElement,b=p.getComputedStyle(h).getPropertyValue('--primary-background-color').trim();
if(b)document.documentElement.style.setProperty('--ll-dock',b);}catch(e){}}
function sync(){dock();try{var p=window.parent;if(!p||p===window)return;var src=p.document.querySelector('home-assistant')||p.document.documentElement;
var root=document.documentElement,bg=p.getComputedStyle(src).getPropertyValue('--primary-background-color').trim();if(!bg)return;var probe=document.createElement('i');probe.style.color=bg;document.body.appendChild(probe);
var l=lum(getComputedStyle(probe).color);probe.remove();if(l!==null)root.setAttribute('data-theme',l<0.45?'dark':'light');}catch(e){}}
document.addEventListener('DOMContentLoaded',sync);document.addEventListener('visibilitychange',function(){if(!document.hidden)sync();});setInterval(sync,30000);
})();`;

const APP = `(function(){
var d=document,body=d.body,drawer=d.getElementById('drawer'),db=d.getElementById('drawer-body'),last=null;
function openDrawer(url){var u=new URL(url,location.href);u.searchParams.set('partial','1');
 db.innerHTML='<p class="mut">Chargement…</p>';body.classList.add('drawer-open');drawer.setAttribute('aria-hidden','false');
 fetch(u,{credentials:'same-origin'}).then(function(r){return r.text();}).then(function(h){db.innerHTML=h;var f=db.querySelector('h1');if(f){f.setAttribute('tabindex','-1');f.focus();}if(u.hash)reveal(db.querySelector(u.hash.replace(/[^#\\w-]/g,'')));})
 .catch(function(){location.href=url;});}
function reveal(el){if(!el)return;if(el.tagName==='DETAILS')el.open=true;var p=el.closest('details');if(p)p.open=true;el.scrollIntoView({block:'start'});}
if(location.hash){try{reveal(d.querySelector(location.hash.replace(/[^#\\w-]/g,'')));}catch(e){}}
function dirty(e){var f=e.target.closest&&e.target.closest('[data-dirty-watch]');if(f&&(e.type!=='click'||e.target.closest('[data-step]')))f.classList.add('dirty');}
d.addEventListener('input',dirty);d.addEventListener('change',dirty);d.addEventListener('click',dirty);
d.addEventListener('click',function(e){
  var b=e.target.closest('.stepv');
  if(b&&!b.disabled){var c=JSON.parse(b.getAttribute('data-st'));var sh=d.getElementById('stepsheet');if(!sh)return;var f=sh.querySelector('form'),el=f.elements;
    el.site.value=c.site;el.key.value=c.key;el.field.value=c.field;el.value.value=c.value;
    sh.querySelector('.st-t').textContent=c.title;sh.querySelector('.st-h').textContent=c.hint||'';
    var au=f.querySelector('[name=auto]');au.hidden=c.auto==null;if(c.auto!=null)au.textContent='Revenir à l\u2019automatique ('+c.auto+')';
    sh.querySelector('.st-r').hidden=!(c.field==='total'||c.field==='propre');el.reason.value='';
    sh.hidden=false;return;}
  var st=e.target.closest('.stepper [data-d]');
  if(st){var inp=st.parentNode.querySelector('input');var v=(parseInt(inp.value,10)||0)+Number(st.getAttribute('data-d'));inp.value=Math.max(Number(inp.min||0),v);return;}
  if(e.target.closest('[data-sheet-close]')||(e.target.classList&&e.target.classList.contains('sheet-bg'))){var sb=e.target.closest('.sheet-bg');if(sb)sb.hidden=true;}
});
d.addEventListener('keydown',function(e){if(e.key==='Escape'){var sb=d.querySelector('.sheet-bg:not([hidden])');if(sb)sb.hidden=true;}});
d.addEventListener('toggle',function(e){if(e.target.tagName==='DETAILS'&&e.target.open)window.dispatchEvent(new Event('resize'));},true);
function closeDrawer(){body.classList.remove('drawer-open');drawer.setAttribute('aria-hidden','true');if(last)last.focus();}
d.addEventListener('click',function(e){var a=e.target.closest('a[data-drawer]');
 if(a&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey){e.preventDefault();last=a;openDrawer(a.getAttribute('href')||a.getAttribute('xlink:href'));return;}
 if(e.target.closest('[data-close]'))closeDrawer();
 var b=e.target.closest('[data-step]');if(b){var i=b.parentElement.querySelector('input');i.value=Math.max(0,(parseInt(i.value,10)||0)+Number(b.dataset.step));
  var tr=i.closest('tr');if(tr)tr.classList.toggle('changed',i.value!==tr.getAttribute('data-calc'));}});
d.addEventListener('submit',function(e){var f=e.target;if(f.dataset.confirm&&!confirm(f.dataset.confirm))e.preventDefault();});
// Palette de commandes et raccourcis
var ov=d.getElementById('palette'),inp=ov&&ov.querySelector('input'),items=ov?[].slice.call(ov.querySelectorAll('li')):[],sel=0,help=d.getElementById('keys');
function show(list){items.forEach(function(li){li.hidden=list.indexOf(li)<0;li.classList.remove('sel');});var v=list[sel]||list[0];if(v)v.classList.add('sel');}
function filter(){var q=inp.value.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'');var l=items.filter(function(li){return li.dataset.k.indexOf(q)>=0;});sel=0;show(l);return l;}
function openPal(){ov.classList.add('on');inp.value='';filter();inp.focus();}
function closeAll(){ov&&ov.classList.remove('on');help&&help.classList.remove('on');}
if(ov){ov.addEventListener('click',function(e){if(e.target===ov)closeAll();});inp.addEventListener('input',filter);
 inp.addEventListener('keydown',function(e){var l=items.filter(function(li){return !li.hidden;});
  if(e.key==='ArrowDown'){sel=Math.min(sel+1,l.length-1);show(l);e.preventDefault();}if(e.key==='ArrowUp'){sel=Math.max(sel-1,0);show(l);e.preventDefault();}
  if(e.key==='Enter'){var t=l[sel]&&l[sel].querySelector('a,button');if(t)t.click();e.preventDefault();}});}
if(help)help.addEventListener('click',function(){help.classList.remove('on');});
d.addEventListener('keydown',function(e){var typing=/INPUT|TEXTAREA|SELECT/.test((e.target.tagName||''));
 if(e.key==='Escape'){if(body.classList.contains('drawer-open'))closeDrawer();closeAll();return;}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openPal();return;}
 if(typing||e.metaKey||e.ctrlKey||e.altKey)return;
 if(e.key==='/'){e.preventDefault();openPal();}
 else if(e.key==='?'){help&&help.classList.add('on');}
 else{var k=d.querySelector('[data-key="'+e.key+'"]');if(k){e.preventDefault();k.click();}}});
// Menus « Actions » : un seul ouvert à la fois, fermeture par Échap ou après une action
d.addEventListener('toggle',function(e){var m=e.target;if(m.classList&&m.classList.contains('menu')&&m.open){m.classList.remove('up');var p=m.querySelector('.menu-pop');if(p&&innerWidth>720){var r=p.getBoundingClientRect();if(r.bottom>innerHeight&&r.height<m.getBoundingClientRect().top)m.classList.add('up');}d.querySelectorAll('details.menu[open]').forEach(function(o){if(o!==m)o.open=false;});}},true);
d.addEventListener('click',function(e){if(e.target.closest('.menu-pop a[data-drawer]')){var m=e.target.closest('details.menu');if(m)m.open=false;}});
d.addEventListener('keydown',function(e){if(e.key==='Escape')d.querySelectorAll('details.menu[open]').forEach(function(o){o.open=false;});});
// Toasts
var t=d.querySelector('.toast');if(t)setTimeout(function(){t.remove();},6000);
d.querySelectorAll('[data-open-drawer]').forEach(function(a){openDrawer(a.getAttribute('href'));});
// Modèle des SMS : aperçu et compteur
document.querySelectorAll('.sms-tpl').forEach(function(box){
  var sample=JSON.parse(box.querySelector('.sms-sample').textContent);
  var GSM='@£$¥èéùìòÇ\\nØø\\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',EXT='^{}\\\\[~]|€';
  function fill(t,v){return t.replace(/\{([a-z_]+)\}/g,function(m,k){return k in v?String(v[k]):m;});}
  function len(t){var u=0,uni=false;for(var c of t){if(GSM.indexOf(c)>=0)u++;else if(EXT.indexOf(c)>=0)u+=2;else{uni=true;break;}}
    var n=[...t].length;return uni?{c:n,u:true,p:n<=70?1:Math.ceil(n/67)}:{c:u,u:false,p:u<=160?1:Math.ceil(u/153)};}
  function val(k){var el=box.querySelector('[data-sms='+k+']');return el.value.trim()||el.defaultValue;}
  function upd(){
    var line=fill(val('block'),sample),out={main:fill(val('main'),Object.assign({},sample,{ramassages:line})),cancel:fill(val('cancel'),sample)};
    ['main','cancel'].forEach(function(k){box.querySelector('[data-sms-out='+k+']').textContent=out[k];var l=len(out[k]),c=box.querySelector('[data-sms-count='+k+']');
      c.textContent=l.c+' caractères'+(l.u?' (Unicode)':'')+' · '+l.p+' SMS';c.classList.toggle('over',l.p>1);});
  }
  box.addEventListener('input',upd);upd();
});
})();`;

// --- Gabarit --------------------------------------------------------------------------

export const NAV = [
  { href: '/', label: 'Aujourd’hui', icon: 'today', key: '1' },
  { href: '/planning', label: 'Planning', icon: 'planning', key: '2' },
  { href: '/taches', label: 'Tâches', icon: 'tasks', key: '3' },
  { href: '/stock', label: 'Stock', icon: 'stock', key: '4' },
  { href: '/logement', label: 'Logement', icon: 'home', key: '5' },
];

export const CONFIG_NAV = [
  { href: '/apparence', label: 'Apparence', icon: 'sun', desc: 'Couleur dominante de l’interface.' },
  { href: '/lieux', label: 'Lieux et blanchisseries', icon: 'map', desc: 'Adresses, blanchisserie, jours ouvrés, délais, indisponibilités, modèle de mail.' },
  { href: '/logements', label: 'Logements', icon: 'home', desc: 'Logements Lodgify, rattachement à un lieu, lits, linge par séjour.' },
  { href: '/articles', label: 'Articles', icon: 'shirt', desc: 'Catalogue du linge suivi et règles de calcul.' },
  { href: '/calculs', label: 'Règles de calcul', icon: 'calc', desc: 'Répartition des voyageurs dans les lits, avec simulation.' },
  { href: '/configuration/menage', label: 'Ménage', icon: 'broom', desc: 'SMS de rappel (rodage, en service), heure d’envoi, horaires, libellés et modèles des SMS.' },
  { href: '/configuration/suivi-sms', label: 'Suivi des SMS en direct', icon: 'send', desc: 'État des SMS en quelques secondes grâce au webhook Brevo relayé par Home Assistant (Nabu Casa).' },
  { href: '/calendrier', label: 'Calendriers', icon: 'rss', desc: 'Abonnements iCal pour Home Assistant ou un agenda.' },
  { href: '/reglages', label: 'Réglages', icon: 'sliders', desc: 'Expéditeur, alertes, plage d’envoi, correctifs.' },
  { href: '/journal', label: 'Journal', icon: 'list', desc: 'Mails envoyés et modifications de configuration.' },
];

const PALETTE_ACTIONS = [
  { href: '/noter', label: 'Noter un message', icon: 'pencil', kbd: 'n' },
  { href: '/tache/nouvelle', label: 'Ajouter une tâche', icon: 'plus' },
  { href: '/menage', label: 'Ménage : rotations', icon: 'broom' },
  { href: '/configuration', label: 'Configuration', icon: 'settings' },
  { href: '/actions/actualiser', label: 'Actualiser les données Lodgify', icon: 'refresh', post: true, kbd: 'r' },
  { href: '/actions/run', label: 'Lancer un passage maintenant', icon: 'play', post: true },
  { href: '/sms', label: 'Envoyer un SMS (ménage, blanchisserie, libre)', icon: 'send' },
  { href: '/reglages/brevo/verifier', label: 'Vérifier la connexion à Brevo', icon: 'check', post: true },
  { href: '/reglages#brevo', label: 'Envoyer un mail de test', icon: 'send' },
];

function palette() {
  const entries = [
    ...NAV.map((n) => ({ ...n, kbd: n.key })),
    ...CONFIG_NAV,
    ...PALETTE_ACTIONS,
  ];
  const key = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return `<div class="overlay" id="palette" role="dialog" aria-label="Palette de commandes"><div class="palette">
    <input placeholder="Aller à… ou action (Échap pour fermer)" aria-label="Rechercher">
    <ul>${entries.map((e) => `<li data-k="${esc(key(e.label))}">${e.post
    ? `<form method="post" action="${e.href}" style="margin:0"><button type="submit">${icon(e.icon)}${esc(e.label)}</button></form>`
    : `<a href="${e.href}">${icon(e.icon)}${esc(e.label)}${e.kbd ? `<kbd>${e.kbd}</kbd>` : ''}</a>`}</li>`).join('')}</ul></div></div>
  <div class="overlay" id="keys" role="dialog" aria-label="Raccourcis clavier"><div class="keys"><h3 style="margin-bottom:8px">Raccourcis</h3>
    <div>Palette de commandes<kbd>/</kbd></div><div>Aujourd’hui, Planning, Tâches, Stock, Logement<kbd>1 – 5</kbd></div><div>Noter un message<kbd>n</kbd></div>
    <div>Planning : période précédente / suivante<kbd>← →</kbd></div><div>Planning : revenir à aujourd’hui<kbd>t</kbd></div><div>Actualiser les données Lodgify<kbd>r</kbd></div>
    <div>Fermer le panneau<kbd>Échap</kbd></div><div>Cette aide<kbd>?</kbd></div></div></div>`;
}

/**
 * Page complète, ou fragment seul quand le panneau latéral la demande (?partial=1).
 * @param opts { counts: { '/': n }, section }
 */
export function layout(ctx, title, body, { counts = {}, bar = true } = {}) {
  const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' };
  if (ctx.partial) return new Response(body, { headers });
  const path = ctx.url.pathname;
  const inConfig = CONFIG_NAV.some((c) => path.startsWith(c.href)) || path === '/configuration';
  const active = (n) => (n.href === '/' ? path === '/'
    : n.href === '/logement' ? inConfig || /^\/(logement|menage|messages|sms|todoist)(\/|$)/.test(path)
      : n.href === '/taches' ? /^\/taches?(\/|$)/.test(path) : path.startsWith(n.href));
  const tabs = NAV.map((n) => `<a href="${n.href}" class="${active(n) ? 'on' : ''}" data-key="${n.key}"${active(n) ? ' aria-current="page"' : ''}>${icon(n.icon, 20)}<span>${esc(n.label)}</span>${counts[n.href] ? `<b class="count">${counts[n.href]}</b>` : ''}</a>`).join('');
  const MENAGE = [['/menage', 'Rotations'], ['/menage/intervenants', 'Intervenants'], ['/menage/absences', 'Indisponibilités']];
  const sub = inConfig && path !== '/configuration'
    ? `<nav class="subnav" aria-label="Configuration">${CONFIG_NAV.map((c) => `<a href="${c.href}" class="${path.startsWith(c.href) ? 'on' : ''}">${esc(c.label)}</a>`).join('')}</nav>`
    : path.startsWith('/menage') ? `<nav class="subnav" aria-label="Ménage">${MENAGE.map(([h, l]) => `<a href="${h}" class="${(h === '/menage' ? path === h : path.startsWith(h)) ? 'on' : ''}">${l}</a>`).join('')}</nav>` : '';
  const flash = ctx.url.searchParams.get('ok');
  const err = ctx.url.searchParams.get('err');
  const toast = flash ? `<div class="toast" role="status">${icon('check')}${esc(flash)}</div>` : err ? `<div class="toast t-bad" role="alert">${icon('alert')}${esc(err)}</div>` : '';
  return new Response(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex">
<title>${esc(title)} – Intendance</title><style>${CSS}${CSS4}${accentCss(ctx.accent)}</style><script>${BRIDGE}</script></head><body${bar ? '' : ' class="nobar"'}>
<header class="top"><div class="in"><a class="brand" href="/">${'<span class="logo">'}${icon('home', 18)}</span><span>Intendance</span></a>
<nav class="tabs" aria-label="Navigation principale">${tabs}</nav>
<div class="topact">${bar ? `<a class="capture" href="/noter" data-key="n">Noter un message<i>${icon('plus', 16)}</i></a>` : ''}<button class="iconbtn only-desktop" type="button" onclick="document.getElementById('palette').classList.add('on');document.querySelector('#palette input').focus()" title="Palette de commandes (/)" aria-label="Palette de commandes">${icon('search', 20)}</button>
<a class="iconbtn" href="${esc(ctx.docsUrl)}" target="_blank" rel="noopener noreferrer" title="Aide" aria-label="Aide">${icon('help', 20)}</a></div></div></header>
${sub}<main id="main">${body}</main>${bar ? `<div class="capbar"><a class="capture" href="/noter">Colle ou dicte un message<i>${icon('plus', 20)}</i></a></div>` : ''}
<footer>Connecté : ${esc(ctx.user)} · <a href="${esc(ctx.docsUrl)}" target="_blank" rel="noopener noreferrer">Documentation</a> · <a href="#" onclick="document.getElementById('keys').classList.add('on');return false">Raccourcis</a></footer>
<div class="scrim" data-close></div><aside class="drawer" id="drawer" aria-hidden="true" aria-label="Détail"><div class="dh"><b class="grow">Détail</b><button class="iconbtn" type="button" data-close aria-label="Fermer">${icon('close', 20)}</button></div><div class="db" id="drawer-body"></div></aside>
${palette()}${toast}<script>${APP}</script><script>${JS4}</script></body></html>`, { headers });
}

export function sparkSvg(values, { reserve = null, cls = 'spark', w = 120, h = 28 } = {}) {
  if (!values.length) return '';
  const max = Math.max(...values, reserve ?? 0, 1);
  const min = Math.min(0, ...values);
  const y = (v) => (h - 3 - ((v - min) / (max - min || 1)) * (h - 6)).toFixed(1);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${y(v)}`).join(' ');
  const low = values.findIndex((v) => reserve !== null && v < reserve);
  return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    ${reserve !== null ? `<line x1="0" x2="${w}" y1="${y(reserve)}" y2="${y(reserve)}" stroke="var(--t-warn-fg)" stroke-dasharray="3 3" stroke-width="1"/>` : ''}
    <polyline points="${pts}" fill="none" stroke="${low >= 0 ? 'var(--t-warn-fg)' : 'var(--ll-accent)'}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
