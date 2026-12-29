// Style de la version 4 : fil du jour, couleurs par personne (ménage en vert, blanchisserie
// en bleu, gérant en orange), barre de saisie. Ajouté après la feuille de base, qu'il complète.

const LIGHT = `--ll-bg:#fff;--ll-card:#fff;--ll-raised:#fff;--ll-text:#17211e;--ll-muted:#46534f;--ll-line:#dfe7e4;--ll-accent:#0b5d4e;--ll-accent-text:#0b5d4e;--ll-on:#fff;--ll-soft:#eef2f0;--ll-field:#83948e;--ll-hero:#0b5d4e;--ll-hero-m:#d3e9e3;--ll-tint:#e3f1ed;
--w-menage:#0b5d4e;--w-menage-bg:#e3f1ed;--w-laverie:#2b4c8c;--w-laverie-bg:#e6ecf7;--w-moi:#8f4410;--w-moi-bg:#f8eadf;--ll-mark:#a9dccd;
--t-neutral-bg:#eef2f0;--t-neutral-fg:#3d4945;--t-info-bg:#e6ecf7;--t-info-fg:#2b4c8c;--t-ok-bg:#e3f1ed;--t-ok-fg:#0b5d4e;--t-warn-bg:#f8eadf;--t-warn-fg:#8a4210;--t-bad-bg:#fbe4e4;--t-bad-fg:#8f1d1d`;
const DARK = `--ll-bg:#111715;--ll-card:#161e1b;--ll-raised:#1d2723;--ll-text:#e8efec;--ll-muted:#a3b2ad;--ll-line:#2a3531;--ll-accent:#7fd3bf;--ll-accent-text:#7fd3bf;--ll-on:#0c1412;--ll-soft:#1f2a26;--ll-field:#6f827b;--ll-hero:#17493f;--ll-hero-m:#c4e2da;--ll-tint:#17332c;
--w-menage:#7fd3bf;--w-menage-bg:#17332c;--w-laverie:#a6bff0;--w-laverie-bg:#1c2943;--w-moi:#f0ad7c;--w-moi-bg:#3a2616;--ll-mark:#2f6e60;
--t-neutral-bg:#222d29;--t-neutral-fg:#c3cfca;--t-info-bg:#1c2943;--t-info-fg:#a6bff0;--t-ok-bg:#17332c;--t-ok-fg:#7fd3bf;--t-warn-bg:#3a2616;--t-warn-fg:#f0b98f;--t-bad-bg:#441c1c;--t-bad-fg:#f5a9a9`;

export const CSS4 = `
:root{${LIGHT};--sb:env(safe-area-inset-bottom,0px);--ll-dock:var(--ll-card);--ll-font:Figtree,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--ll-radius:18px;--ll-radius-s:14px}
:root[data-theme=dark]{${DARK}}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){${DARK}}}
/* Dans Home Assistant : fonds par défaut de ses thèmes clair et sombre, si le sien n'est pas lisible */
:root.in-ha{--sb:0px;--ll-dock:#fafafa}:root.in-ha[data-theme=dark]{--ll-dock:#111}@media (prefers-color-scheme:dark){:root.in-ha:not([data-theme=light]){--ll-dock:#111}}
body{font-size:15px}h1{font-size:26px;line-height:32px;font-weight:700}h2{font-size:17px;line-height:23px}h1,h2{overflow-wrap:anywhere}
.btn.primary,button.primary,.brand .logo,.wz-steps li.on span{color:var(--ll-on)}.btn.primary:hover,button.primary:hover{background:var(--ll-accent);filter:brightness(1.08)}
.btn,button{border-color:var(--ll-line)}.btn.soft,button.soft{background:var(--ll-tint);color:var(--ll-accent-text);border-color:transparent}.btn.big,button.big{min-height:52px;width:100%;font-size:16px}
button.link{border:0;background:none;padding:0;min-height:44px;color:var(--ll-accent-text)}
input,select,textarea{border-color:var(--ll-field);background:var(--ll-card);font-size:16px}input[type=checkbox],input[type=radio]{width:22px;height:22px;flex:none}
.filter.on,.seg a.on,.subnav a.on,.wkstrip a.today{background:var(--ll-tint);color:var(--ll-accent-text)}.seg a{display:inline-flex;align-items:center;gap:6px}.actions{align-items:center}.actions label{margin:0}
.vh{position:absolute;width:1px;height:1px;min-height:0;padding:0;opacity:0;overflow:hidden}
:focus-visible{outline:2px solid var(--ll-accent);outline-offset:2px}.photo-l:focus-within{outline:2px solid var(--ll-accent);outline-offset:2px}
/* Fil : couleur de la personne concernée, sauf alerte */
.ag-ico{border-radius:50%}.ag-ico.w-menage{background:var(--w-menage-bg);color:var(--w-menage)}.ag-ico.w-laverie{background:var(--w-laverie-bg);color:var(--w-laverie)}.ag-ico.w-moi{background:var(--w-moi-bg);color:var(--w-moi)}
.feed .ag-row{border-top:0}.ag-h{text-transform:none;letter-spacing:0;font-size:15px;color:var(--ll-text)}.hero-l{text-transform:none;letter-spacing:0;font-size:15px;color:var(--ll-text)}
.kpi span,th,.grp{text-transform:none;letter-spacing:0}
/* Avant l'arrivée */
.before{background:var(--ll-hero);color:#fff;border-radius:22px;padding:16px;margin:0 0 16px;display:grid;gap:10px}.before h2{margin:0;font-size:18px;color:#fff}.before .bf{display:flex;align-items:center;gap:10px}
.before a{flex:1;min-width:0;color:#fff;text-decoration:none}.before a b{display:block;font-weight:600}.before a small{color:var(--ll-hero-m);font-size:14px}.before form{margin:0}.before button{background:transparent;color:#fff;border-color:#fff;min-height:44px}.before .more{color:#fff;font-weight:600}
/* Saisie */
.capture{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:48px;padding:0 6px 0 18px;border:1px solid var(--ll-field);border-radius:24px;background:var(--ll-card);color:var(--ll-muted);text-decoration:none;font-size:16px}
.capture i{width:36px;height:36px;border-radius:50%;background:var(--ll-accent);color:var(--ll-on);display:grid;place-items:center;flex:none}.capbar{padding:10px 16px 8px}
.top .capture{min-height:40px;font-size:14px}.top .capture i{width:30px;height:30px}
.note{display:grid;gap:14px;max-width:640px}.note h2{margin:4px 0 0}.note label{margin:0}.note textarea{border-radius:20px;padding:14px 16px;font-size:17px;line-height:25px}.head+.bubble{margin-top:0}
.who{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.who label{margin:0;position:relative}.who input{position:absolute;opacity:0}.who span{display:flex;align-items:center;justify-content:center;min-height:46px;border:2px solid var(--ll-line);border-radius:23px;color:var(--ll-text);font-size:15px;font-weight:600;cursor:pointer}
.who .w-menage input:checked+span{border-color:var(--w-menage);background:var(--w-menage-bg);color:var(--w-menage)}.who .w-laverie input:checked+span{border-color:var(--w-laverie);background:var(--w-laverie-bg);color:var(--w-laverie)}.who .w-moi input:checked+span{border-color:var(--w-moi);background:var(--w-moi-bg);color:var(--w-moi)}.who input:focus-visible+span{outline:2px solid var(--ll-accent);outline-offset:2px}
.bubble{border-radius:20px 20px 20px 6px;padding:12px 16px;margin:0 0 14px;max-width:640px;overflow-wrap:anywhere;background:var(--w-menage-bg)}.bubble.w-laverie{background:var(--w-laverie-bg)}.bubble.w-moi{background:var(--w-moi-bg)}.bubble>b{color:var(--w-menage)}.bubble.w-laverie>b{color:var(--w-laverie)}.bubble.w-moi>b{color:var(--w-moi)}.bubble form{margin:0}.bubble mark{background:var(--ll-mark);color:inherit;border-radius:4px}
.act{display:flex;align-items:center;gap:12px;border:1px solid var(--ll-line);border-radius:18px;padding:12px 14px;margin:0;color:var(--ll-text);font-size:15px;font-weight:400}.note .act{margin:0}.act:has(>input:checked){border-color:var(--ll-accent)}.act b{display:block;font-weight:600}.act small{display:block;color:var(--ll-muted);font-size:14px}.act-s{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px}.act-s select{font-size:14px;padding:6px 8px}
.more-act summary{min-height:44px;display:flex;align-items:center}.photo-l{color:var(--ll-accent-text);cursor:pointer;position:relative;justify-self:start}
/* Tâches */
.tk{display:flex;align-items:center;gap:12px;min-height:60px;border-bottom:1px solid var(--ll-line)}.tk form{margin:0}.tk-c{width:44px;min-height:44px;padding:0;border:0;background:none!important;color:transparent}.tk-c .ic{width:26px;height:26px;padding:4px;box-sizing:border-box;border:2px solid var(--ll-field);border-radius:50%}.tk-c:hover .ic,.tk-c.on .ic{color:var(--ll-on);background:var(--ll-accent);border-color:var(--ll-accent)}
.tk-m{flex:1;min-width:0;padding:8px 0;color:inherit;text-decoration:none}.tk-m b{display:block;font-weight:600;overflow-wrap:anywhere}.tk-m small{color:var(--ll-muted);font-size:14px}.tk-m small.late,.tk-g.late h2{color:var(--t-bad-fg)}.tk.closed b{text-decoration:line-through;font-weight:400}.tk-g h2{margin:22px 0 0}
.backl{display:inline-flex;align-items:center;min-height:44px;font-weight:600;text-decoration:none}.facts3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:14px 0}.fact3{background:var(--w-moi-bg);border-radius:18px;padding:12px}.fact3 span{display:block;font-size:13px;color:var(--ll-muted)}.fact3 b{font-weight:600;overflow-wrap:anywhere}.fact3.late{background:var(--t-bad-bg);color:var(--t-bad-fg)}
.tk-acts{display:flex;gap:8px;margin:0 0 16px}.tk-acts form{margin:0}.tk-acts form:first-child{flex:1}.tk-acts form:first-child button{width:100%}.tk-acts button{min-height:48px}.chipsrow{display:flex;flex-wrap:wrap;gap:6px}.chipsrow form{margin:0}
.photos{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:10px}.photos img{width:132px;height:132px;object-fit:cover;border-radius:16px;display:block}.photos form{margin:0}
/* Couleur dominante */
.sw{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin:0 0 14px}.sw label{margin:0;position:relative}.sw input[type=radio]{position:absolute;opacity:0}.sw span{display:flex;align-items:center;gap:8px;min-height:48px;padding:0 10px;border:2px solid var(--ll-line);border-radius:16px;color:var(--ll-text);font-size:14px;font-weight:600;cursor:pointer}.sw i{width:24px;height:24px;border-radius:50%;flex:none}.sw input:checked+span{border-color:var(--ll-accent);background:var(--ll-tint)}.sw input:focus-visible+span{outline:2px solid var(--ll-accent);outline-offset:2px}
input[type=color]{width:64px;height:48px;padding:4px;border-radius:14px}
/* Logement, rupture */
.links{border-top:1px solid var(--ll-line)}.lk{display:flex;align-items:center;gap:12px;min-height:50px;border-bottom:1px solid var(--ll-line);color:inherit;text-decoration:none}.lk b{font-weight:600;flex:1}.lk span{color:var(--ll-muted);text-align:right}.lk .ic{color:var(--ll-accent-text)}
.alertbox{background:var(--t-bad-bg);border-radius:22px;padding:16px 18px}.alertbox h1{font-size:23px;line-height:29px;color:var(--t-bad-fg)}.alertbox p{margin:4px 0 0}
.steps5{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px;text-align:center}.steps5 div{background:var(--ll-soft);border-radius:16px;padding:10px 2px}.steps5 b{display:block;font-size:22px;line-height:27px}.steps5 span{font-size:13px;line-height:17px}.steps5 .low{background:var(--t-warn-bg)}.steps5 .bad{background:#a12424;color:#fff}
.stk-l{position:relative}.stk-l a.cover{position:absolute;inset:0}.two{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 14px}
@media (max-width:720px){main{padding-top:14px;padding-bottom:24px}footer{padding-bottom:calc(150px + var(--sb))}.capbar{position:fixed;left:0;right:0;bottom:calc(56px + var(--sb));background:var(--ll-dock);border-top:1px solid var(--ll-line);z-index:29}.tabs{border-top:0;background:var(--ll-dock)}.tabs a{font-size:12px;font-weight:500;border-top:0}.tabs a.on{font-weight:700}.nobar footer{padding-bottom:calc(84px + var(--sb))}.head{flex-wrap:nowrap;align-items:flex-start}.head>.row{flex-wrap:nowrap;gap:0}.head .lbl{display:none}.head form button.ghost,.head .menu summary{width:44px;padding:0}.toast{bottom:calc(136px + var(--sb));border-radius:18px;width:max-content}.fields{grid-template-columns:1fr}.top .capture{display:none}.tabs .count{margin:-30px 0 0 26px}}
@media (min-width:721px){.capbar{display:none}main{max-width:900px}main:has(table),main:has(.grid){max-width:1180px}}
`;

export const JS4 = `(function(){var d=document;
d.addEventListener('change',function(e){var t=e.target;
 if(t.matches&&t.matches('[data-due]')){var i=t.parentNode.querySelector('input[type=date]');i.hidden=t.value!=='date';i.required=t.value==='date';}
 if(t.matches&&t.matches('[data-photo]')&&t.files&&t.files[0])shrink(t);});
// Photo réduite dans le navigateur : 1600 px au plus, JPEG, sans métadonnées
function shrink(inp){var f=inp.files[0],lab=inp.closest('label').querySelector('span'),form=inp.form,btn=form.querySelector('button.primary'),url=URL.createObjectURL(f),im=new Image();
 lab.textContent='Préparation\\u2026';if(btn)btn.disabled=true;
 function end(txt){lab.textContent=txt;if(btn)btn.disabled=false;URL.revokeObjectURL(url);}
 im.onerror=function(){inp.value='';end('Photo illisible, choisis-en une autre');};
 im.onload=function(){var k=Math.min(1,1600/Math.max(im.width,im.height)),c=d.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);
  (function go(q){c.toBlob(function(b){if(!b){inp.value='';end('Photo illisible');return;}if(b.size>700000&&q>0.35){go(q-0.15);return;}
   var dt=new DataTransfer();dt.items.add(new File([b],'photo.jpg',{type:'image/jpeg'}));inp.files=dt.files;end('Photo prête');if(form.hasAttribute('data-autosubmit'))form.submit();},'image/jpeg',q);})(0.8);};
 im.src=url;}
var p=d.querySelector('[data-paste]');
if(p&&navigator.clipboard&&navigator.clipboard.readText){p.hidden=false;p.addEventListener('click',function(){var t=d.getElementById('n-text');navigator.clipboard.readText().then(function(x){if(x)t.value=t.value?t.value+'\\n'+x:x;t.focus();}).catch(function(){t.focus();});});}
d.addEventListener('submit',function(e){if(e.defaultPrevented||!e.target.hasAttribute('data-once'))return;var b=e.target.querySelector('button.primary');setTimeout(function(){b.disabled=true;},0);});
})();`;
