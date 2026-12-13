// SMS exceptionnel : assistant pas à pas (contexte → destinataire → message → confirmation),
// pour le ménage, la blanchisserie ou un message libre. L'envoi est tracé dans le Journal
// (historique 12 mois) et apparaît dans le Planning, Aujourd'hui et l'onglet Ménage.

import { smsHookParams } from './brevoHook.js';
import { brevo, brevoErrorText, loadState, logSent } from './app.js';
import { displayPhone, maskPhone, normPhone, smsFor, toSmsAscii } from './cleaning.js';
import { cleaningView } from './cleaningRun.js';
import { addDays, esc, formatDay } from './linen.js';
import { renderPickups, smsLength } from './planning.js';
import { chip, icon, layout } from './uikit.js';

export const MANUAL_PREFIX = 'smsmanual:';
const TTL = 365 * 86400;
const STEPS = ['Sujet', 'Destinataire', 'Message', 'Confirmation'];

const redirect = (path, msg, kind = 'ok') => new Response(null, {
  status: 303,
  headers: { location: `${path}${msg ? `${path.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(msg)}` : ''}` },
});
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** SMS exceptionnels enregistrés (pour le Planning et Aujourd'hui), à partir d'une date. */
export async function loadManualSms(env, from = '') {
  const page = await env.STATE.list({ prefix: MANUAL_PREFIX });
  const out = [];
  for (const { name } of page.keys) {
    if (from && name.slice(MANUAL_PREFIX.length, MANUAL_PREFIX.length + 10) < from) continue;
    const r = await env.STATE.get(name, 'json');
    if (r) out.push(r);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
}

/** Sujets possibles : rotations de ménage, ramassages, retours attendus, message libre. */
async function subjects(env, state) {
  const out = [];
  const end = addDays(state.today, 30);
  let rots = [];
  try {
    rots = (await cleaningView(env, state)).rotations;
  } catch { /* module ménage non configuré */ }
  for (const r of rots.filter((x) => x.date <= end)) {
    out.push({ id: `m:${r.key}`, type: 'menage', date: r.date, siteId: r.siteId, label: `Ménage · ${formatDay(r.date)} · ${r.label}`, sub: r.staffName ? `intervenant : ${r.staffName}` : 'personne d’affecté', rotation: r });
  }
  for (const plan of state.plans) {
    for (const p of plan.pickups.filter((x) => x.anchor && x.departures.length && x.date >= state.today && x.date <= end)) {
      out.push({ id: `p:${plan.site.id}:${p.anchor}`, type: 'blanchisserie', date: p.date, siteId: plan.site.id, label: `Ramassage · ${formatDay(p.date)}`, sub: `${plan.site.name}${p.announced ? ' · annoncé' : ' · pas encore annoncé'}`, pickup: p, plan });
    }
    for (const r of plan.awaiting ?? []) {
      out.push({ id: `r:${plan.site.id}:${r.date}`, type: 'blanchisserie', date: r.expectedReturn, siteId: plan.site.id, label: `Retour attendu · ${formatDay(r.expectedReturn)}`, sub: `${plan.site.name} · lot du ${formatDay(r.date)}`, ret: r, plan });
    }
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  out.push({ id: 'libre', type: 'libre', date: state.today, siteId: state.config.sites[0]?.id ?? '', label: 'Message libre', sub: 'sans lien avec un ménage ou un ramassage' });
  return out;
}

/** Destinataires proposés pour un sujet (numéro modifiable pour cet envoi seulement). */
function recipients(subject, { staff, config }) {
  const list = [];
  const site = config.sites.find((s) => s.id === subject.siteId);
  if (subject.type === 'menage') {
    const r = subject.rotation;
    const assigned = staff.find((s) => s.id === r.staffId);
    if (assigned) list.push({ id: `s:${assigned.id}`, name: assigned.name, phone: assigned.phone, note: 'intervenant affecté' });
  }
  if (subject.type === 'blanchisserie' && site?.laundry.smsTo) list.push({ id: `l:${site.id}`, name: site.laundry.name || 'Blanchisserie', phone: site.laundry.smsTo, note: 'numéro SMS de la blanchisserie' });
  for (const s of staff) if (!list.some((x) => x.id === `s:${s.id}`)) list.push({ id: `s:${s.id}`, name: s.name, phone: s.phone, note: s.sites[subject.siteId] ? 'intervenant du lieu' : 'intervenant' });
  for (const s of config.sites) if (s.laundry.smsTo && !list.some((x) => x.id === `l:${s.id}`)) list.push({ id: `l:${s.id}`, name: s.laundry.name || `Blanchisserie (${s.name})`, phone: s.laundry.smsTo, note: 'blanchisserie' });
  if (config.cleaning.managerPhone) list.push({ id: 'g', name: 'Moi (gérant)', phone: config.cleaning.managerPhone, note: 'numéro du gérant' });
  list.push({ id: 'autre', name: 'Autre personne', phone: '', note: 'saisis le numéro' });
  return list;
}

/** Texte proposé selon le sujet (modifiable à l'étape suivante). */
function draftText(subject, { state }) {
  const c = state.config.cleaning;
  const manager = displayPhone(c.managerPhone);
  if (subject.type === 'menage') return smsFor([subject.rotation], { cleaning: c, today: state.today });
  if (subject.pickup) {
    const site = subject.plan.site;
    return renderPickups([subject.pickup], { site, items: state.config.items, multi: subject.plan.multi }).sms;
  }
  if (subject.ret) {
    const r = subject.ret;
    return `${subject.plan.site.name} : linge du ramassage du ${ddmm(r.date)} attendu le ${ddmm(r.expectedReturn)}. Merci de confirmer.${manager ? ` ${manager}` : ''}`;
  }
  return manager ? `Questions : ${manager}` : '';
}

function stepper(n) {
  return `<ol class="wz-steps">${STEPS.map((s, i) => `<li class="${i + 1 < n ? 'done' : i + 1 === n ? 'on' : ''}"><span>${i + 1 < n ? icon('check', 14) : i + 1}</span>${esc(s)}</li>`).join('')}</ol>`;
}
const hidden = (fields) => Object.entries(fields).filter(([, v]) => v != null && v !== '').map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('');
const keep = (q, names) => Object.fromEntries(names.map((n) => [n, q.get(n) ?? '']));

async function pageWizard(env, ctx) {
  const q = ctx.url.searchParams;
  const step = Math.min(4, Math.max(1, Number(q.get('etape')) || 1));
  let state;
  try {
    state = await loadState(env, new Date());
  } catch (err) {
    return layout(ctx, 'Envoyer un SMS', `<h1>Envoyer un SMS</h1><div class="card t-bad">${esc(err.message)}</div>`);
  }
  let staff = [];
  try {
    staff = (await cleaningView(env, state)).staff;
  } catch { /* pas d'intervenants */ }
  const subs = await subjects(env, state);
  const subject = subs.find((s) => s.id === q.get('sujet'));
  const head = (title, sub) => `<div class="head"><div><h1>Envoyer un SMS</h1><p class="sub">${esc(sub)}</p></div><a class="btn ghost" href="${esc(q.get('retour') || '/')}">Annuler</a></div>${stepper(step)}<h2>${esc(title)}</h2>`;
  const back = (n, extra = {}) => `<a class="btn ghost" href="/sms?${new URLSearchParams({ ...keep(q, ['sujet', 'dest', 'tel', 'texte', 'retour']), ...extra, etape: String(n) })}">${icon('arrow', 16).replace('<svg', '<svg style="transform:rotate(180deg)"')}Retour</a>`;

  if (step === 1 || !subject) {
    const groups = [['menage', 'Ménage'], ['blanchisserie', 'Blanchisserie'], ['libre', 'Autre']];
    const body = groups.map(([t, l]) => {
      const list = subs.filter((s) => s.type === t);
      if (!list.length) return '';
      return `<h3>${l}</h3><div class="card flat wz-list">${list.map((s) => `<label class="wz-opt"><input type="radio" name="sujet" value="${esc(s.id)}" ${q.get('sujet') === s.id ? 'checked' : ''} required><span><b>${esc(s.label)}</b><small>${esc(s.sub)}</small></span></label>`).join('')}</div>`;
    }).join('');
    return layout(ctx, 'Envoyer un SMS', `${head('À quel sujet ?', 'Un SMS exceptionnel, en dehors des envois automatiques. Il est noté au Journal et dans le Planning.')}
      <form method="get" action="/sms">${hidden({ etape: 2, retour: q.get('retour') })}${body}
      <div class="actions wz-foot"><button class="primary">Suivant ${icon('arrow', 16)}</button></div></form>`);
  }

  const recs = recipients(subject, { staff, config: state.config });
  const dest = recs.find((r) => r.id === q.get('dest')) ?? null;
  if (step === 2 || !dest) {
    const preset = q.get('dest') || recs[0].id;
    return layout(ctx, 'Envoyer un SMS', `${head('À qui ?', subject.label)}
      <form method="get" action="/sms">${hidden({ etape: 3, sujet: subject.id, texte: q.get('texte'), retour: q.get('retour') })}
      <div class="card flat wz-list">${recs.map((r) => `<label class="wz-opt"><input type="radio" name="dest" value="${esc(r.id)}" ${r.id === preset ? 'checked' : ''} data-tel="${esc(displayPhone(r.phone))}"><span><b>${esc(r.name)}</b><small>${esc(r.note)}${r.phone ? ` · ${esc(displayPhone(r.phone))}` : r.id === 'autre' ? '' : ' · pas de numéro enregistré'}</small></span></label>`).join('')}</div>
      <label>Numéro pour cet envoi</label><input name="tel" inputmode="tel" class="wz-tel" value="${esc(q.get('tel') || displayPhone(recs.find((r) => r.id === preset)?.phone))}" placeholder="06 … ou +33 …">
      <p class="mut small">Modifie-le si besoin : le changement ne vaut que pour cet envoi, la fiche n’est pas modifiée.</p>
      <div class="actions wz-foot">${back(1)}<button class="primary">Suivant ${icon('arrow', 16)}</button></div></form>
      <script>(function(){var t=document.querySelector('.wz-tel');document.querySelectorAll('input[name=dest]').forEach(function(r){r.addEventListener('change',function(){t.value=r.dataset.tel||'';if(!t.value)t.focus();});});})();</script>`);
  }

  const phone = normPhone(q.get('tel'));
  if (!phone) {
    return layout(ctx, 'Envoyer un SMS', `${head('À qui ?', subject.label)}<div class="card t-bad">Numéro non reconnu (« ${esc(q.get('tel') ?? '')} ») : saisis-le comme 06 12 34 56 78 ou +33 6 12 34 56 78.</div><div class="actions">${back(2)}</div>`);
  }
  const text = q.has('texte') ? String(q.get('texte')).slice(0, 640) : draftText(subject, { state });
  if (step === 3) {
    const l = smsLength(text);
    return layout(ctx, 'Envoyer un SMS', `${head('Quel message ?', `${subject.label} → ${dest.name} (${maskPhone(phone)})`)}
      <form method="get" action="/sms">${hidden({ etape: 4, sujet: subject.id, dest: dest.id, tel: phone, retour: q.get('retour') })}
      <textarea name="texte" rows="6" maxlength="640" class="wz-text" required>${esc(text)}</textarea>
      <div class="row" style="justify-content:space-between;align-items:center"><span class="mut small wz-count">${l.chars} caractères${l.unicode ? ' (Unicode)' : ''} · ${l.parts} SMS</span>
      <button type="button" class="small ghost wz-ascii" title="Remplace â, ê, î, ç… pour rester à 160 caractères par SMS">Retirer les accents</button></div>
      <p class="mut small">Texte proposé à partir de ${subject.type === 'libre' ? 'rien : écris ton message' : 'la situation actuelle'} ; modifie-le librement.</p>
      <div class="actions wz-foot">${back(2, { texte: '' })}<button class="primary">Suivant ${icon('arrow', 16)}</button></div></form>
      <script>(function(){var t=document.querySelector('.wz-text'),c=document.querySelector('.wz-count');
        var G='@£$¥èéùìòÇ\\nØø\\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',X='^{}\\\\[~]|€';
        function n(){var u=0,uni=false;for(var ch of t.value){if(G.indexOf(ch)>=0)u++;else if(X.indexOf(ch)>=0)u+=2;else{uni=true;break;}}var k=[...t.value].length;
          c.textContent=uni?(k+' caractères (Unicode) · '+(k<=70?1:Math.ceil(k/67))+' SMS'):(u+' caractères · '+(u<=160?1:Math.ceil(u/153))+' SMS');}
        t.addEventListener('input',n);document.querySelector('.wz-ascii').addEventListener('click',function(){t.value=t.value.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').replace(/[’‘]/g,"'").replace(/[«»“”]/g,'"');n();});})();</script>`);
  }

  const l = smsLength(text);
  const site = state.config.sites.find((s) => s.id === subject.siteId);
  const sender = (subject.type === 'blanchisserie' ? site?.laundry.smsSender : '') || state.config.cleaning.sender || site?.laundry.smsSender || '';
  return layout(ctx, 'Envoyer un SMS', `${head('Tout est bon ?', subject.label)}
    <div class="card wz-recap">
      <div><span class="mut small">Sujet</span><b>${esc(subject.label)}</b></div>
      <div><span class="mut small">Destinataire</span><b>${esc(dest.name)}</b> <span class="wz-num">${esc(displayPhone(phone))}</span>${dest.phone && dest.phone !== phone ? ` ${chip('warn', 'alert', 'numéro modifié pour cet envoi', `Enregistré : ${displayPhone(dest.phone)}`, 'modifié')}` : ''}</div>
      <div><span class="mut small">Expéditeur</span><b>${esc(sender || '— à renseigner dans Configuration')}</b></div>
      <div><span class="mut small">Message · ${l.chars} caractères${l.unicode ? ' (Unicode)' : ''} · ${l.parts} SMS</span><div class="sms-bubble">${esc(text)}</div></div>
    </div>
    <form method="post" action="/sms">${hidden({ sujet: subject.id, dest: dest.id, tel: phone, texte: text, retour: q.get('retour') })}
      <div class="actions wz-foot">${back(3, { texte: text })}<button class="primary"${sender ? '' : ' disabled'}>${icon('send', 16)}Envoyer le SMS</button></div></form>
    <p class="mut small">Envoi via Brevo, noté au Journal (avec le suivi de remise) et dans le Planning.</p>`);
}

async function postSend(env, ctx, form) {
  const state = await loadState(env, new Date());
  let staff = [];
  try {
    staff = (await cleaningView(env, state)).staff;
  } catch { /* pas d'intervenants */ }
  const subject = (await subjects(env, state)).find((s) => s.id === form.get('sujet'));
  const back = String(form.get('retour') || '/');
  const safeBack = /^\/[a-z/?=&%.\-0-9_:]*$/i.test(back) && !back.startsWith('//') ? back : '/';
  if (!subject) return redirect('/sms', 'Sujet introuvable : recommence', 'err');
  const dest = recipients(subject, { staff, config: state.config }).find((r) => r.id === form.get('dest'));
  const phone = normPhone(form.get('tel'));
  const text = String(form.get('texte') ?? '').trim().slice(0, 640);
  if (!dest || !phone || !text) return redirect('/sms', 'Destinataire, numéro ou message manquant', 'err');
  const site = state.config.sites.find((s) => s.id === subject.siteId);
  const sender = (subject.type === 'blanchisserie' ? site?.laundry.smsSender : '') || state.config.cleaning.sender || site?.laundry.smsSender || '';
  try {
    const hookP = await smsHookParams(env);
    const res = await brevo(env, '/transactionalSMS/sms', { sender, recipient: phone, content: text, type: 'transactional', tag: 'manuel', ...hookP.body });
    const messageId = res?.messageId != null ? String(res.messageId) : null;
    const at = new Date().toISOString();
    const overridden = Boolean(dest.phone && dest.phone !== phone);
    const logKey = await logSent(env, {
      kind: 'sms-manuel', channel: 'sms', toName: dest.name, to: [`${dest.name} · ${maskPhone(phone)}${overridden ? ' (numéro modifié pour cet envoi)' : ''}`], trackPhone: phone,
      staffId: dest.id.startsWith('s:') ? dest.id.slice(2) : null, siteId: subject.siteId, siteName: site?.name ?? '',
      subject: `SMS manuel · ${subject.label}`, text, messageId, reference: res?.reference ?? null, ...hookP.log, smsCount: res?.smsCount ?? null, remainingCredits: res?.remainingCredits ?? null, by: ctx.user, ttl: TTL,
    });
    await env.STATE.put(`${MANUAL_PREFIX}${subject.date}:${Date.now().toString(36)}`, JSON.stringify({
      at, date: subject.date, type: subject.type, siteId: subject.siteId, subject: subject.label, ref: subject.id,
      rotationKey: subject.rotation?.key ?? null, toName: dest.name, staffId: dest.id.startsWith('s:') ? dest.id.slice(2) : null, logKey, by: ctx.user,
    }), { expirationTtl: TTL });
    return redirect(safeBack, `SMS envoyé à ${dest.name} (${maskPhone(phone)}) · suivi dans le Journal`);
  } catch (err) {
    return redirect(`/sms?${new URLSearchParams({ etape: '4', sujet: subject.id, dest: dest.id, tel: phone, texte: text, retour: safeBack })}`, `SMS non envoyé : ${brevoErrorText(err.message)}`, 'err');
  }
}

/** Lien vers l'assistant, prérempli (sujet) et qui revient sur la page d'origine. */
export const smsLink = (sujet, retour) => `/sms?${new URLSearchParams({ etape: '2', ...(sujet ? { sujet } : {}), ...(retour ? { retour } : {}) })}`;

export function smsRoute(env, ctx, route, form) {
  if (route === 'GET /sms') return pageWizard(env, ctx);
  if (route === 'POST /sms') return postSend(env, ctx, form);
  return null;
}

export { toSmsAscii };
