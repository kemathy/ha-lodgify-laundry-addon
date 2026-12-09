// Explorateur du stock dans le temps (page Stock) : graphique interactif du linge
// propre d'un article sur 60 jours, et état de tous les articles au jour choisi.
// Rendu côté navigateur à partir d'un JSON embarqué ; sans JavaScript, le
// tableau classique de la page reste disponible.

const pieces = (items) => Object.values(items ?? {}).reduce((s, n) => s + n, 0);

/** Données compactes d'un lieu pour l'explorateur. */
export function explorerData(plan, days, items) {
  const keys = items.map((i) => i.key).filter((k) => plan.keys.includes(k));
  const reserve = plan.stockNow.reserve;
  const stays = (list) => list.map((s) => s.propertyName).filter(Boolean);
  return {
    keys,
    labels: Object.fromEntries(items.map((i) => [i.key, i.label])),
    total: Object.fromEntries(keys.map((k) => [k, plan.site.stock?.[k] ?? 0])),
    reserve: Object.fromEntries(keys.map((k) => [k, reserve[k] ?? 0])),
    days: days.map((d) => ({
      d: d.date,
      c: keys.map((k) => d.clean[k] ?? 0),
      prep: keys.map((k) => d.prepItems[k] ?? 0),
      ret: keys.map((k) => d.returnItems[k] ?? 0),
      ev: [
        ...d.pickups.filter((p) => p.departures.length).map((p) => ({ t: 'pickup', x: `Ramassage · ${pieces(p.items)} pièces${p.announced ? '' : ' (pas encore annoncé)'}` })),
        ...(pieces(d.returnItems) ? [{ t: 'return', x: `Retour du linge propre · ${pieces(d.returnItems)} pièces` }] : []),
        ...(d.preps.length ? [{ t: 'prep', x: `Lits faits · ${stays(d.preps).join(', ') || `${d.preps.length} séjour(s)`}` }] : []),
        ...d.deadlines.map(() => ({ t: 'deadline', x: 'Date limite de retour d’un lot' })),
        ...d.alerts.map((a) => ({ t: a.level, x: a.text })),
      ],
    })),
  };
}

/** Bloc HTML de l'explorateur pour un lieu. */
export function explorerHtml(id, data, { day = null } = {}) {
  if (!data.days.length) return '';
  const json = JSON.stringify({ ...data, day }).replace(/</g, '\\u003c');
  return `<section class="card sx" id="sx-${id}" aria-label="Explorer le stock dans le temps">
  <div class="sx-head"><h3>Explorer dans le temps</h3><span class="mut small">Touche ou glisse sur le graphique pour choisir un jour.</span></div>
  <div class="sx-arts" role="tablist" aria-label="Article"></div>
  <div class="sx-chart"><svg role="img" aria-label="Linge propre en fin de journée" preserveAspectRatio="none"></svg><div class="sx-tip" hidden></div></div>
  <div class="sx-legend mut small"><span><i class="lg-line"></i>propre (fin de journée)</span><span><i class="lg-res"></i>réserve</span><span><i class="lg-p">▲</i>ramassage</span><span><i class="lg-r">▼</i>retour</span></div>
  <div class="sx-nav"><button type="button" class="ghost" data-sx="prev" aria-label="Jour précédent">‹</button><input type="date" class="sx-date" aria-label="Date"><button type="button" class="ghost" data-sx="next" aria-label="Jour suivant">›</button><button type="button" class="ghost" data-sx="today">Aujourd’hui</button></div>
  <div class="sx-day"></div>
  <script type="application/json" class="sx-data">${json}</script>
</section>`;
}

export const EXPLORER_CSS = `
.sx{padding:14px 16px 16px}.sx-head{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;justify-content:space-between}.sx-head h3{margin:0}
.sx-arts{display:flex;gap:6px;overflow-x:auto;margin:12px 0 8px;padding-bottom:4px;scrollbar-width:none}.sx-arts::-webkit-scrollbar{display:none}
.sx-arts button{flex:none;white-space:nowrap;border:1px solid var(--ll-line);background:var(--ll-card);color:var(--ll-text);border-radius:999px;padding:6px 12px;font:inherit;font-size:13px;cursor:pointer}
.sx-arts button[aria-selected=true]{background:var(--t-info-bg);color:var(--t-info-fg);border-color:transparent;font-weight:600}
.sx-arts button .dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-left:6px;vertical-align:middle}
.sx-chart{position:relative;height:220px;touch-action:pan-y;user-select:none;-webkit-user-select:none}.sx-chart svg{width:100%;height:100%;display:block;cursor:crosshair;outline:none}.sx-chart svg:focus-visible{outline:2px solid var(--ll-accent);outline-offset:2px;border-radius:6px}
.sx-tip{position:absolute;top:0;transform:translateX(-50%);background:var(--ll-raised);border:1px solid var(--ll-line);border-radius:8px;padding:4px 8px;font-size:12px;white-space:nowrap;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.12)}
.sx-legend{display:flex;flex-wrap:wrap;gap:4px 14px;margin:6px 0 10px}.sx-legend i{display:inline-block;margin-right:5px;font-style:normal;vertical-align:middle}
.lg-line{width:16px;height:3px;background:var(--ll-accent);border-radius:2px}.lg-res{width:16px;border-top:2px dashed var(--ll-muted)}.lg-p{color:var(--t-warn-fg);font-size:10px}.lg-r{color:var(--t-ok-fg);font-size:10px}
.sx-nav{display:flex;gap:4px;align-items:center;border-top:1px solid var(--ll-line);padding-top:12px}.sx-nav input{width:auto;flex:1 1 140px;min-width:0;max-width:200px}.sx-nav button{min-width:36px;justify-content:center;padding-left:8px;padding-right:8px;flex:none}
.sx-day h4{margin:12px 0 6px;font-size:15px}.sx-ev{list-style:none;margin:0 0 10px;padding:0;display:grid;gap:4px}.sx-ev li{font-size:13px;padding:6px 10px;border-radius:8px;background:var(--t-neutral-bg);color:var(--t-neutral-fg)}
.sx-ev .pickup{background:var(--t-warn-bg);color:var(--t-warn-fg)}.sx-ev .return{background:var(--t-ok-bg);color:var(--t-ok-fg)}.sx-ev .bad{background:var(--t-bad-bg);color:var(--t-bad-fg)}.sx-ev .warn{background:var(--t-warn-bg);color:var(--t-warn-fg)}.sx-ev .deadline{background:var(--t-info-bg);color:var(--t-info-fg)}
.sx-rows{display:grid;gap:2px}.sx-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;align-items:center;padding:8px 6px;border-radius:8px;cursor:pointer}.sx-row:hover,.sx-row.on{background:var(--t-neutral-bg)}
.sx-row .nm{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sx-row .v{font-variant-numeric:tabular-nums;text-align:right;font-weight:700;font-size:17px}.sx-row .v.bad{color:var(--t-bad-fg)}.sx-row .v.warn{color:var(--t-warn-fg)}
.sx-row .meta{grid-column:1/-1;display:flex;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--ll-muted)}.sx-row .bar{grid-column:1/-1;height:6px;border-radius:3px;background:var(--ll-line);position:relative;overflow:hidden}
.sx-row .bar b{position:absolute;inset:0 auto 0 0;background:var(--ll-accent);border-radius:3px}.sx-row .bar b.warn{background:var(--t-warn-fg)}.sx-row .bar b.bad{background:var(--t-bad-fg)}.sx-row .bar i{position:absolute;top:-2px;bottom:-2px;width:2px;background:var(--ll-text);opacity:.55}
.stock-t th:first-child,.stock-t td:first-child{position:sticky;left:0;background:var(--ll-card);z-index:1}
.stock-t .spk{cursor:pointer}
`;

/** Script de l'explorateur (un par page ; gère tous les lieux). */
export const EXPLORER_JS = `(function(){
var DOW=['dim.','lun.','mar.','mer.','jeu.','ven.','sam.'],MON=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'],
DOWL=['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'],MONL=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
function dd(s){return new Date(s+'T12:00:00Z');}
function fmt(s){var x=dd(s);return DOW[x.getUTCDay()]+' '+x.getUTCDate()+' '+MON[x.getUTCMonth()];}
function fmtL(s){var x=dd(s);return DOWL[x.getUTCDay()]+' '+x.getUTCDate()+' '+MONL[x.getUTCMonth()];}
function h(t){return String(t).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
var NS='http://www.w3.org/2000/svg';
document.querySelectorAll('.sx').forEach(function(root){
  var D=JSON.parse(root.querySelector('.sx-data').textContent),days=D.days,N=days.length;
  var svg=root.querySelector('svg'),tip=root.querySelector('.sx-tip'),arts=root.querySelector('.sx-arts'),dayEl=root.querySelector('.sx-day'),inp=root.querySelector('.sx-date');
  var store={};try{store=JSON.parse(localStorage.getItem('ll_sx_'+root.id)||'{}');}catch(e){}
  function margin(i){var r=D.reserve[D.keys[i]],m=Infinity;days.forEach(function(d){m=Math.min(m,d.c[i]-r);});return m;}
  var art=D.keys.indexOf(store.k);if(art<0){var best=0,bm=Infinity;D.keys.forEach(function(k,i){var m=margin(i);if(m<bm){bm=m;best=i;}});art=best;}
  var sel=0;if(D.day){days.forEach(function(d,i){if(d.d===D.day)sel=i;});}
  inp.min=days[0].d;inp.max=days[N-1].d;
  arts.innerHTML=D.keys.map(function(k,i){var m=margin(i),c=m<-D.reserve[k]?'var(--t-bad-fg)':m<0?'var(--t-warn-fg)':'';
    return '<button type="button" role="tab" data-i="'+i+'">'+h(D.labels[k]||k)+(c?'<span class="dot" style="background:'+c+'"></span>':'')+'</button>';}).join('');
  arts.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;art=+b.dataset.i;save();draw();day();});
  function save(){try{localStorage.setItem('ll_sx_'+root.id,JSON.stringify({k:D.keys[art]}));}catch(e){}}
  var W=600,H=220,L=34,R=8,T=26,B=26,x0,x1,ymax,ymin;
  function X(i){return L+(W-L-R)*(N>1?i/(N-1):0);}
  function Y(v){return T+(H-T-B)*(1-(v-ymin)/((ymax-ymin)||1));}
  function el(n,a,p){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);(p||svg).appendChild(e);return e;}
  function draw(){
    arts.querySelectorAll('button').forEach(function(b){b.setAttribute('aria-selected',+b.dataset.i===art);});
    var sb=arts.children[art];if(sb){var l=sb.offsetLeft-arts.offsetLeft;if(l<arts.scrollLeft||l+sb.offsetWidth>arts.scrollLeft+arts.clientWidth)arts.scrollLeft=l-16;}
    var r=svg.getBoundingClientRect();W=Math.max(300,r.width||600);H=r.height||220;svg.setAttribute('viewBox','0 0 '+W+' '+H);
    while(svg.firstChild)svg.removeChild(svg.firstChild);
    var k=D.keys[art],res=D.reserve[k],vals=days.map(function(d){return d.c[art];});
    ymax=Math.max(res,D.total[k]||0,Math.max.apply(null,vals),1);ymin=Math.min(0,Math.min.apply(null,vals));
    var step=ymax-ymin>20?Math.ceil((ymax-ymin)/4/5)*5:Math.max(1,Math.ceil((ymax-ymin)/4));
    for(var v=Math.ceil(ymin/step)*step;v<=ymax;v+=step){el('line',{x1:L,x2:W-R,y1:Y(v),y2:Y(v),stroke:'var(--ll-line)','stroke-width':1});var t=el('text',{x:L-6,y:Y(v)+4,'text-anchor':'end','font-size':11,fill:'var(--ll-muted)'});t.textContent=v;}
    if(ymin<0)el('rect',{x:L,y:Y(0),width:W-L-R,height:Y(ymin)-Y(0),fill:'var(--t-bad-bg)'});
    el('rect',{x:L,y:Y(res),width:W-L-R,height:Math.max(0,Y(Math.max(0,ymin))-Y(res)),fill:'var(--t-warn-bg)',opacity:.55});
    el('line',{x1:L,x2:W-R,y1:Y(res),y2:Y(res),stroke:'var(--ll-muted)','stroke-dasharray':'4 4','stroke-width':1.5});
    var lab=Math.max(1,Math.round(N/(W/70)));
    days.forEach(function(d,i){var x=dd(d.d);if(x.getUTCDay()===1)el('line',{x1:X(i),x2:X(i),y1:T,y2:H-B,stroke:'var(--ll-line)','stroke-dasharray':'2 3'});
      if(i%lab===0){var t=el('text',{x:X(i),y:H-8,'text-anchor':'middle','font-size':11,fill:'var(--ll-muted)'});t.textContent=x.getUTCDate()+(x.getUTCDate()<=lab||i===0?' '+MON[x.getUTCMonth()]:'');}});
    var p='';vals.forEach(function(v,i){p+=(i?'L':'M')+X(i).toFixed(1)+','+Y(v).toFixed(1)+(i<N-1?'H'+X(i+1).toFixed(1):'');});
    el('path',{d:p,fill:'none',stroke:'var(--ll-accent)','stroke-width':2.5,'stroke-linejoin':'round'});
    days.forEach(function(d,i){if(d.ev.some(function(e){return e.t==='pickup';})){var t=el('text',{x:X(i),y:T-8,'text-anchor':'middle','font-size':10,fill:'var(--t-warn-fg)'});t.textContent='▲';}
      if(d.ret[art]>0){var t2=el('text',{x:X(i),y:T-8,'text-anchor':'middle','font-size':10,fill:'var(--t-ok-fg)'});t2.textContent='▼';}
      if(d.c[art]<0||d.ev.some(function(e){return e.t==='bad';}))el('circle',{cx:X(i),cy:Y(d.c[art]),r:3,fill:'var(--t-bad-fg)'});});
    var g=el('g',{});el('line',{x1:X(sel),x2:X(sel),y1:T-4,y2:H-B,stroke:'var(--ll-text)','stroke-width':1.5,opacity:.6},g);
    el('circle',{cx:X(sel),cy:Y(vals[sel]),r:5,fill:'var(--ll-card)',stroke:'var(--ll-accent)','stroke-width':2.5},g);
    tip.hidden=false;tip.innerHTML='<b>'+vals[sel]+'</b> '+h(D.labels[k]||k)+' · '+fmt(days[sel].d);
    var tw=tip.offsetWidth/2,py=Y(vals[sel]);tip.style.left=Math.min(Math.max(X(sel),tw),W-tw)+'px';tip.style.top=(py-T>40?py-36:py+12)+'px';
  }
  function day(){
    var d=days[sel];inp.value=d.d;
    var html='<h4>'+(sel===0?'Aujourd’hui · ':'')+h(fmtL(d.d))+'</h4>';
    html+=d.ev.length?'<ul class="sx-ev">'+d.ev.map(function(e){return '<li class="'+e.t+'">'+h(e.x)+'</li>';}).join('')+'</ul>':'<p class="mut small" style="margin:0 0 10px">Aucun mouvement ce jour-là.</p>';
    html+='<div class="sx-rows">'+D.keys.map(function(k,i){var c=d.c[i],r=D.reserve[k],tot=Math.max(D.total[k]||0,c,r,1),cls=c<0?'bad':c<r?'warn':'';
      var prev=sel>0?days[sel-1].c[i]:null,dl=prev===null?'':c-prev;
      var meta=['réserve '+r,'dispo '+(c-r)];if(d.prep[i])meta.push('−'+d.prep[i]+' (lits faits)');if(d.ret[i])meta.push('+'+d.ret[i]+' (retour)');if(dl!==''&&dl!==0&&!d.prep[i]&&!d.ret[i])meta.push((dl>0?'+':'')+dl);
      return '<div class="sx-row'+(i===art?' on':'')+'" data-i="'+i+'"><span class="nm">'+h(D.labels[k]||k)+'</span><span class="v '+cls+'">'+c+'<span class="mut small" style="font-weight:400"> / '+(D.total[k]||0)+'</span></span>'
        +'<span class="bar"><b class="'+cls+'" style="width:'+Math.max(0,c/tot*100)+'%"></b><i style="left:'+(r/tot*100)+'%"></i></span><span class="meta">'+meta.map(h).join('<span>·</span>')+'</span></div>';}).join('')+'</div>';
    html+='<p class="mut small" style="margin:8px 0 0">Pièces propres au placard en fin de journée, sur le total possédé. Le trait sur la barre marque la réserve.</p>';
    dayEl.innerHTML=html;
  }
  dayEl.addEventListener('click',function(e){var r=e.target.closest('.sx-row');if(!r)return;art=+r.dataset.i;save();draw();day();});
  function go(i){sel=Math.max(0,Math.min(N-1,i));draw();day();}
  root.addEventListener('click',function(e){var b=e.target.closest('[data-sx]');if(!b)return;var a=b.dataset.sx;go(a==='prev'?sel-1:a==='next'?sel+1:0);});
  inp.addEventListener('change',function(){days.forEach(function(d,i){if(d.d===inp.value)go(i);});});
  function pick(ev){var r=svg.getBoundingClientRect(),cx=ev.clientX-r.left,w=r.width;var i=Math.round(((cx/w*W)-L)/((W-L-R)/(N-1)));if(i!==sel)go(i);}
  var down=false;svg.addEventListener('pointerdown',function(e){down=true;try{svg.setPointerCapture(e.pointerId);}catch(x){}pick(e);});
  svg.addEventListener('pointerup',function(){down=false;});svg.addEventListener('pointercancel',function(){down=false;});
  svg.addEventListener('pointermove',function(e){if(down||e.pointerType==='mouse')pick(e);});
  svg.setAttribute('tabindex','0');svg.addEventListener('keydown',function(e){if(e.key==='ArrowLeft'){go(sel-1);e.preventDefault();e.stopPropagation();}if(e.key==='ArrowRight'){go(sel+1);e.preventDefault();e.stopPropagation();}});
  document.querySelectorAll('.spk[data-sx-k]').forEach(function(s){s.addEventListener('click',function(){var i=D.keys.indexOf(s.dataset.sxK);if(i<0||s.dataset.sxSite!==root.id)return;art=i;save();draw();day();root.scrollIntoView({behavior:'smooth',block:'start'});});});
  var rt;window.addEventListener('resize',function(){clearTimeout(rt);rt=setTimeout(draw,120);});
  draw();day();
});})();`;
