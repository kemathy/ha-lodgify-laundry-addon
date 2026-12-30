// Navigation : flèche retour en haut des pages, qui ramène à la page précédente dans l'application.
//
// L'historique du navigateur ne convient pas : chaque enregistrement y ajoute une étape. Le chemin
// suivi est donc tenu dans l'onglet (sessionStorage). Sans lui, la flèche mène à la page parente.

import { esc } from './linen.js';

/** Pages des onglets du bas : pas de flèche quand on y arrive par l'onglet. */
const ROOTS = ['/', '/planning', '/chronologie', '/stock', '/taches', '/logement'];

/** Page parente, pour une page ouverte directement (notification, favori). */
function parentOf(path) {
  if (/^\/tache(\/|$)/.test(path)) return ['/taches', 'Tâches'];
  if (/^\/(stock\/|lot$)/.test(path)) return ['/stock', 'Stock'];
  if (/^\/(ramassage|retour)/.test(path)) return ['/planning', 'Planning'];
  if (path === '/noter' || path.startsWith('/noter/')) return ['/', 'Aujourd’hui'];
  if (path.startsWith('/journal/')) return ['/journal', 'Journal'];
  if (path === '/menage/date') return ['/menage', 'Ménage'];
  return ['/logement', 'Logement'];
}

const LEFT = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';

export function backBar(ctx, title) {
  const path = ctx.url.pathname;
  const root = ROOTS.includes(path);
  const [href, label] = parentOf(path);
  return `<div class="backbar${root ? ' root' : ''}" data-path="${esc(path)}" data-title="${esc(title)}"${ctx.method === 'POST' ? ' data-posted' : ''}${root ? ' data-root hidden' : ''}><a class="back" href="${href}" aria-label="Retour : ${esc(label)}">${LEFT}<span>${esc(label)}</span></a></div>`;
}

export const CSS_NAV = `
.backbar{max-width:1180px;margin:0 auto;padding:6px 8px 0;background:var(--ll-bg)}.backbar[hidden]{display:none}
.back{display:inline-flex;align-items:center;gap:2px;min-height:44px;max-width:100%;padding:0 12px 0 4px;color:var(--ll-accent-text);font-weight:600;font-size:16px;text-decoration:none;border-radius:14px}.back svg{flex:none}.back span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.backbar+main{padding-top:4px}
@media (max-width:720px){.backbar:not(.root){position:sticky;top:0;z-index:15}}`;

/**
 * Todoist : à l'ouverture (ou au retour dans l'application), demande une relecture, puis recharge
 * la page si quelque chose a changé et que l'utilisateur n'est pas en train d'y faire quelque chose.
 */
export const JS_FRESH = `(function(){var d=document,bar=d.querySelector('.backbar');if(!bar||!/^\\/(planning|taches)?$/.test(bar.getAttribute('data-path')))return;
var path=bar.getAttribute('data-path'),base=location.pathname.slice(0,-path.length),last=0,touched=false;
['pointerdown','keydown'].forEach(function(n){d.addEventListener(n,function(){touched=Date.now();},true);});
function busy(){var a=d.activeElement;return Date.now()-touched<1500||(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName))||d.querySelector('.drawer.on,.palette.on,#palette.on,details.menu[open],.sheet-bg:not([hidden])');}
function go(n){if(d.hidden)return;if(busy()){if(n<20)setTimeout(function(){go(n+1);},1500);return;}
 var q=new URLSearchParams(location.search);q.delete('ok');q.delete('err');q=q.toString();var u=location.pathname+(q?'?'+q:'');
 if(u!==location.pathname+location.search)history.replaceState(history.state,'',u+location.hash);location.reload();}
function ask(){if(d.hidden||Date.now()-last<30000)return;last=Date.now();
 fetch(base+'/todoist/relire',{cache:'no-store'}).then(function(r){return r.ok?r.json():{};}).then(function(j){if(j.changed)go(0);}).catch(function(){});}
ask();d.addEventListener('visibilitychange',ask);window.addEventListener('pageshow',function(e){if(e.persisted)ask();});
})();`;

export const JS_NAV = `(function(){var bar=document.querySelector('.backbar');if(!bar)return;
var K='intendance:nav',F='intendance:nav-flag',path=bar.getAttribute('data-path'),full=location.pathname;
var base=full.slice(-path.length)===path?full.slice(0,-path.length):'';
function get(k){try{return sessionStorage.getItem(k);}catch(e){return null;}}
function set(k,v){try{sessionStorage.setItem(k,v);}catch(e){}}
function read(){try{var s=JSON.parse(get(K));return Array.isArray(s)?s:[];}catch(e){return [];}}
// Les onglets internes du ménage sont une seule et même étape
function key(p){p=p.split('?')[0];return /^\\/menage(\\/(intervenants|absences))?$/.test(p)?'/menage':p;}
function clean(){var q=new URLSearchParams(location.search);['ok','err','partial'].forEach(function(k){q.delete(k);});q=q.toString();return path+(q?'?'+q:'');}
function find(s,k){for(var i=s.length-1;i>=0;i--)if(key(s[i].u)===k)return i;return -1;}
function visit(shown){var s=read(),flag=shown?'':get(F)||'',me={u:clean(),t:bar.getAttribute('data-title'),y:0},root=bar.hasAttribute('data-root'),back;set(F,'');
 var top=s[s.length-1],i=find(s,key(path));
 if(bar.hasAttribute('data-posted')){// Page affichée en réponse à un formulaire : pas une étape
  var kt=top?key(top.u):'';back=top&&(path===kt||path.indexOf(kt+'/')===0)?s[s.length-2]:top;show(back);return;}
 if(flag==='tab'||!top){s=[me];}
 else if(i>=0){var y=i<s.length-1?s[i].y:0;s=s.slice(0,i);s.push(me);if(y&&!location.hash&&!shown)requestAnimationFrame(function(){window.scrollTo(0,y);});}
 else if(flag==='post'&&root){s=[me];}
 else if(flag==='post'&&s.length>1){s[s.length-1]=me;}
 else{s.push(me);}
 if(s.length>30)s=s.slice(-30);set(K,JSON.stringify(s));show(s[s.length-2]);}
function show(b){if(!b)return;var a=bar.querySelector('.back');a.setAttribute('href',base+b.u);a.setAttribute('aria-label','Retour : '+b.t);a.querySelector('span').textContent=b.t;bar.hidden=false;}
visit(false);
window.addEventListener('pageshow',function(e){if(e.persisted)visit(true);});
window.addEventListener('pagehide',function(){var s=read(),t=s[s.length-1];if(t&&key(t.u)===key(path)){t.y=Math.round(window.scrollY);set(K,JSON.stringify(s));}});
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('.tabs a,.brand');if(a&&!e.defaultPrevented)set(F,'tab');},false);
document.addEventListener('submit',function(e){if(!e.defaultPrevented&&(e.target.getAttribute('method')||'').toLowerCase()==='post')set(F,'post');});
})();`;
