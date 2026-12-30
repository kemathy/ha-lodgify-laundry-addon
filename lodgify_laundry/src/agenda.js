// Agenda unifié (Aujourd'hui et Planning) : tous les événements d'un jour — départs et
// arrivées, ménages, ramassages, retours de linge, fermetures, SMS manuels, alertes de
// stock — triés par heure, avec un statut seulement quand il sort de l'ordinaire et
// une action principale visible par ligne (le reste dans « ⋯ »).

import { addDays, closureOn, esc, formatDay } from './linen.js';
import { TYPES, dueText, isLate, tasksOn } from './tasks.js';
import { chip, icon, pickupState } from './uikit.js';

const minutes = (t) => { const m = String(t ?? '').match(/^(\d{1,2})h(\d{2})?$/); return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null; };
const first = (n) => String(n ?? '').split(/\s+/)[0];
const enc = encodeURIComponent;

// Icônes de flux, toujours les mêmes
export const FLOW = { key: 'key', broom: 'broom', pickup: 'truck', ret: 'undo', closed: 'pause', sms: 'send', stock: 'stock', alert: 'alert' };

export function menu(title, items) {
  if (!items.length) return '';
  const entry = (a) => (a.post
    ? `<form method="post" action="${a.post}"${a.confirm ? ` data-confirm="${esc(a.confirm)}"` : ''}>${(a.fields ?? []).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('')}<button type="submit">${icon(a.icon, 18)}${esc(a.label)}</button></form>`
    : `<a href="${a.href}"${a.drawer ? ' data-drawer' : ''}>${icon(a.icon, 18)}${esc(a.label)}</a>`);
  return `<details class="menu ag-more"><summary class="btn small ghost" aria-label="Plus d’actions">${icon('dots', 18)}</summary>
    <div class="menu-pop" role="menu"><div class="menu-head"><b>${esc(title)}</b></div>${items.map(entry).join('')}</div></details>`;
}

export function primary(a) {
  if (!a) return '';
  if (a.post) return `<form method="post" action="${a.post}"${a.confirm ? ` data-confirm="${esc(a.confirm)}"` : ''}>${(a.fields ?? []).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('')}<button class="small primary">${icon(a.icon, 16)}${esc(a.label)}</button></form>`;
  return `<a class="btn small primary" href="${a.href}"${a.drawer ? ' data-drawer' : ''}>${icon(a.icon, 16)}${esc(a.label)}</a>`;
}

const encq = encodeURIComponent;

/** Bulle d'état d'un ramassage annoncé dont le jour est venu : enlevé (confirmé) ou enlevé (auto). */
export function pickupDoneChip(reg, date, today) {
  if (!reg || (date > today && !reg.pickedUpOn)) return '';
  return reg.pickedUpOn
    ? chip('ok', 'check', 'Enlevé', `Enlèvement confirmé le ${formatDay(reg.pickedUpOn)}`, 'enlevé')
    : chip('ok', 'truck', 'Enlevé · auto', 'Considéré comme enlevé à la date prévue (non confirmé)', 'enlevé (auto)');
}

/**
 * Menu ⋯ d'un lot, identique partout (Aujourd'hui, Planning, Linge → Lots) :
 * enlèvement, retour, détail, SMS, commentaire.
 * @param reg entrée du registre (ramassage annoncé) ou null
 * @param hist lot déjà enlevé (historique) ou null
 */
export function lotMenuItems({ sid, date, today, reg = null, hist = null, anchor = null, back = '/stock?vue=lots', note = null }) {
  const qs = `site=${encq(sid)}&date=${encq(date)}&back=${encq(back)}`;
  const lotHref = (a = '') => `/lot?${qs}${a ? `#${a}` : ''}`;
  const items = [];
  if (reg) {
    if (date > today && !reg.pickedUpOn) items.push({ label: 'Déjà enlevé (en avance)…', icon: 'calendar', href: lotHref('enlevement'), drawer: true });
    else if (reg.pickedUpOn) items.push({ label: 'Annuler la confirmation d’enlèvement', icon: 'undo', post: `/lot/enleve?${qs}`, fields: [['mode', 'annuler']] });
    else items.push({ label: 'Enlèvement réalisé', icon: 'truck', post: `/lot/enleve?${qs}`, fields: [['mode', 'ok'], ['date', date]] },
      { label: 'Enlevé un autre jour…', icon: 'calendar', href: lotHref('enlevement'), drawer: true });
  }
  if (hist) {
    if (hist.returnedAt) items.push({ label: 'Reçu un autre jour…', icon: 'calendar', href: lotHref('retour'), drawer: true },
      { label: 'Revenir à la date prévue', icon: 'undo', post: `/retour?${qs}`, fields: [['mode', 'annuler']] });
    else {
      items.push({ label: 'Reçu aujourd’hui', icon: 'check', post: `/retour?${qs}`, fields: [['mode', 'revenu'], ['date', today]] },
        { label: 'Reçu un autre jour…', icon: 'calendar', href: lotHref('retour'), drawer: true },
        { label: 'Pas reçu…', icon: 'clock', href: lotHref('retour'), drawer: true });
      if (hist.returnDelayTo) items.push({ label: 'Revenir à la date prévue', icon: 'undo', post: `/retour?${qs}`, fields: [['mode', 'annuler']] });
    }
  }
  if (anchor) items.push({ label: 'Détail, date, linge…', icon: 'pencil', href: `/ramassage?site=${encq(sid)}&anchor=${encq(anchor)}&back=${encq(back)}`, drawer: true });
  const subject = anchor ? `p:${sid}:${anchor}` : `r:${sid}:${date}`;
  if (hist) items.push({ label: 'Lessives du ticket…', icon: 'calc', href: lotHref('lessives'), drawer: true });
  items.push({ label: 'SMS…', icon: 'send', href: `/sms?${new URLSearchParams({ etape: '2', sujet: subject, retour: back })}` },
    { label: note ? 'Modifier le commentaire…' : 'Commentaire…', icon: 'pencil', href: lotHref('note'), drawer: true });
  return items;
}

/** Alertes d'un événement, repliées sous la ligne (dépliables). */
export function alertsFold(list) {
  if (!list?.length) return '';
  const n = list.length;
  return `<details class="ag-al"><summary>${icon('alert', 14)}<span>${n} alerte${n > 1 ? 's' : ''}</span><em>Voir</em><svg class="fold-c" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary><ul>${list.map((w) => `<li>${esc(w.charAt(0).toUpperCase() + w.slice(1))}</li>`).join('')}</ul></details>`;
}

/** Couleur de la personne concernée, sauf quand la ligne signale un problème. */
const WHO_OF = { broom: 'menage', truck: 'laverie', undo: 'laverie' };
export const who = (ev) => (ev.tone === 'bad' || ev.tone === 'warn' ? '' : ev.who ? ` w-${ev.who}` : WHO_OF[ev.icon] ? ` w-${WHO_OF[ev.icon]}` : '');

/** Une ligne d'agenda. */
function row(ev) {
  const main = ev.href ? `<a class="ag-main" href="${ev.href}"${ev.drawer ? ' data-drawer' : ev.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>` : '<div class="ag-main">';
  return `<div class="ag-row${ev.past ? ' past' : ''}${ev.tone === 'bad' ? ' bad' : ''}">
    <span class="ag-time">${esc(ev.time ?? '')}</span>
    <span class="ag-ico t-${ev.tone ?? 'neutral'}${who(ev)}">${icon(ev.icon, 18)}</span>
    ${main}<b>${esc(ev.title)}</b>${ev.sub ? `<small>${esc(ev.sub)}</small>` : ''}${ev.status ?? ''}${ev.href ? '</a>' : '</div>'}
    <div class="ag-acts">${primary(ev.primary)}${menu(ev.title, ev.more ?? [])}</div>${alertsFold(ev.alerts)}</div>`;
}

/**
 * Événements d'un jour, triés (heure, puis événements sans heure).
 * @param flux 'tout' | 'linge' | 'menage' | 'taches'
 * @param closures false : fermetures déjà montrées ailleurs (bandeau d'Aujourd'hui)
 */
export function dayEvents(state, date, { flux = 'tout', stays = true, sms = true, closures = true, back = '/' } = {}) {
  const { today, plans, config } = state;
  const multi = plans.length > 1;
  const times = (sid) => config.cleaning?.sites?.[sid] ?? { departTime: '11h', arriveTime: '16h' };
  const out = [];
  const linge = flux === 'tout' || flux === 'linge';
  const menage = flux === 'tout' || flux === 'menage';
  const nowMin = date === today ? (() => { const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: state.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':').map(Number); return h * 60 + m; })() : null;
  for (const plan of plans) {
    const sid = plan.site.id;
    const tag = multi ? ` · ${plan.site.name}` : '';
    const t = times(sid);
    // Fermeture de la blanchisserie (le premier jour, et aujourd'hui)
    const closed = closureOn(date, plan.rules);
    if (closures && linge && closed && (date === closed.from || date === today)) {
      out.push({ sort: -1, icon: FLOW.closed, tone: 'warn', title: `Blanchisserie fermée jusqu’au ${formatDay(closed.to)}`, sub: `${closed.label || 'ramassages et retours décalés'}${tag}` });
    }
    // Départs et arrivées (contexte : ils déclenchent ménage et linge)
    if (stays) {
      for (const s of plan.stays.filter((x) => x.departure === date)) {
        out.push({ sort: minutes(t.departTime), time: t.departTime, icon: FLOW.key, tone: 'neutral', title: `Départ · ${s.propertyName}`, sub: [s.guestName, `${s.setup.guests} pers.`].filter(Boolean).join(' · ') + tag });
      }
      for (const s of plan.stays.filter((x) => x.arrival === date)) {
        out.push({ sort: minutes(t.arriveTime), time: t.arriveTime, icon: FLOW.key, tone: 'info', title: `Arrivée · ${s.propertyName}`, sub: [s.guestName, `${s.setup.guests} pers.${s.setup.assumed ? ' (nombre inconnu)' : ''}`].filter(Boolean).join(' · ') + tag });
      }
    }
    // Ménages
    if (menage) {
      for (const r of (state.cleaningRots ?? []).filter((x) => x.siteId === sid && x.date === date)) {
        const sms = r.sms ?? {};
        const smsBad = sms.tone === 'bad';
        const done = state.cleanDone?.[r.key];
        const status = done ? chip('ok', 'check', 'Terminé', '', 'terminé') : !r.covered ? chip('bad', 'alert', 'Sans intervenant', '', 'personne')
          : smsBad ? chip('bad', 'alert', `SMS ${sms.label}`, '', sms.short)
            : r.warning ? chip('warn', 'alert', r.warning, '', 'indispo')
              : sms.short === 'délivré' ? chip('ok', 'check', 'SMS délivré', '', 'SMS ✓')
                : sms.short === 'prévu' ? chip('info', 'clock', `SMS ${sms.label}`, '', 'SMS prévu') : '';
        const more = [
          { label: 'Changer d’intervenant', icon: 'broom', href: '/menage' },
          { label: 'Changer la date…', icon: 'clock', href: `/menage/date?key=${enc(r.key)}&back=${enc(back)}` },
          { label: 'SMS exceptionnel…', icon: 'send', href: `/sms?${new URLSearchParams({ etape: '2', sujet: `m:${r.key}`, retour: back })}` },
        ];
        let prim = null;
        const doneForm = { post: '/noter/menage', fields: [['key', r.key], ['back', back.startsWith('/planning') ? '/planning' : '/']] };
        if (done) more.unshift({ label: 'Annuler « terminé »', icon: 'undo', ...doneForm, fields: [...doneForm.fields, ['undo', '1']] });
        else if (date <= today && r.covered) more.unshift({ label: 'Ménage terminé', icon: 'check', ...doneForm });
        if (done) prim = null;
        else if (!r.covered) prim = { label: 'Assigner', icon: 'broom', href: '/menage' };
        else if (config.cleaning.mode !== 'off' && (smsBad || (date === today && sms.short !== 'envoyé' && sms.short !== 'délivré'))) {
          prim = { label: smsBad ? 'Renvoyer le SMS' : 'Envoyer le SMS', icon: 'send', post: `/menage/renvoyer?date=${date}&staff=${enc(r.staffId)}&back=${enc(back)}` };
        } else if (r.staffId && config.cleaning.mode !== 'off' && sms.short === 'prévu') more.unshift({ label: 'Envoyer le rappel maintenant', icon: 'send', post: `/menage/renvoyer?date=${date}&staff=${enc(r.staffId)}&back=${enc(back)}` });
        else if (r.staffId && config.cleaning.mode !== 'off') more.unshift({ label: 'Renvoyer le rappel', icon: 'send', post: `/menage/renvoyer?date=${date}&staff=${enc(r.staffId)}&back=${enc(back)}` });
        out.push({
          sort: minutes(r.departTime), time: r.departTime, icon: FLOW.broom, tone: !done && (!r.covered || smsBad) ? 'bad' : 'ok',
          title: `Ménage · ${r.label}${r.covered ? ` · ${first(r.staffName)}` : ''}`,
          sub: `${r.dateForced || r.timeForced ? `prévu initialement le ${formatDay(r.originalDate ?? r.date)}${r.timeForced ? ` à ${r.originalTime}` : ''} · ` : ''}${r.next ? (r.next.sameDay ? `arrivée ${r.next.arriveTime} · ${r.next.guests} pers.` : `arrivée suivante ${formatDay(r.next.arrival)}`) : 'pas d’arrivée prévue'}${multi && r.siteName !== r.label ? ` · ${r.siteName}` : ''}`,
          status, href: '/menage', primary: prim, more,
        });
      }
    }
    if (linge) {
      // Ramassages
      for (const p of plan.pickups.filter((x) => x.date === date && x.anchor && x.departures.length)) {
        const st = pickupState(p, today, { pending: state.pendingSet?.has(`${sid}:${p.date}`) });
        const href = `/ramassage?site=${enc(sid)}&anchor=${enc(p.anchor)}&back=${enc(back)}`;
        const canAnnounce = !p.announced && !p.skipped && site(plan).laundry.to.length;
        out.push({
          sort: 9000, icon: FLOW.pickup, tone: st.tone === 'warn' ? 'warn' : st.tone === 'bad' ? 'bad' : 'neutral',
          title: `Ramassage · linge de ${p.departures.length} départ${p.departures.length > 1 ? 's' : ''}`, sub: `${p.dateForced ? `prévu initialement le ${formatDay(p.originalDate)} · ` : ''}${p.returnBy ? `retour avant le ${formatDay(p.returnBy)}` : 'retour sans urgence'}${tag}`,
          status: [pickupDoneChip(state.registry?.get(`${sid}:${p.date}`), p.date, today) || (st.label === 'Annoncé' ? chip('info', 'check', 'Annoncé', '', 'annoncé') : chip(st.tone, st.icon, st.label.replace(/^Prévu · /, ''), '', st.label === 'À annoncer' ? 'à annoncer' : '')),
            p.mergeId ? chip('neutral', 'merge', 'Fusionné') : '',
            p.dateForced ? chip('neutral', 'clock', 'Date modifiée') : '',
            p.override && ((p.override.items && Object.keys(p.override.items).length) || (p.override.returnMode && p.override.returnMode !== 'auto') || p.override.mailNote || p.override.mailText) ? chip('neutral', 'pencil', 'Ajusté') : '',
            p.skipped && p.announced ? chip('neutral', 'hand', 'Manuel') : '',
          ].join(''),
          alerts: p.warnings, href, drawer: true,
          primary: canAnnounce && p.notifyBy <= addDays(today, 1) ? { label: 'Annoncer', icon: 'send', post: `/actions/envoyer?site=${enc(sid)}&anchor=${enc(p.anchor)}&back=${enc(back)}`, confirm: 'Envoyer l’annonce à la blanchisserie maintenant ?' } : null,
          more: [
            ...lotMenuItems({ sid, date: p.date, today, reg: state.registry?.get(`${sid}:${p.date}`) ?? null, hist: p.date <= today ? state.registry?.get(`${sid}:${p.date}`) ?? null : null, anchor: p.anchor, back, note: state.lotNotes?.[`${sid}:${p.date}`] }),
            ...(canAnnounce && p.notifyBy > addDays(today, 1) ? [{ label: 'Annoncer maintenant', icon: 'send', post: `/actions/envoyer?site=${enc(sid)}&anchor=${enc(p.anchor)}&back=${enc(back)}`, confirm: 'Envoyer l’annonce à la blanchisserie maintenant ?' }] : []),
            { label: p.skipped ? 'Reprendre l’envoi automatique' : 'Gérer à la main', icon: 'hand', post: `/ramassage/manuel?site=${enc(sid)}&anchor=${enc(p.anchor)}&back=${enc(back)}` },
          ],
        });
      }
      // Retours de linge propre attendus
      for (const r of (plan.awaiting ?? []).filter((x) => x.expectedReturn === date)) {
        const retHref = `/lot?site=${enc(sid)}&date=${enc(r.date)}&back=${enc(back)}`;
        const qs = `site=${enc(sid)}&date=${enc(r.date)}&back=${enc(back)}`;
        out.push({
          sort: 9001, icon: FLOW.ret, tone: r.returnDelayTo ? 'warn' : 'info',
          title: 'Retour du linge', sub: `lot du ${formatDay(r.date)}${tag}`,
          status: r.returnDelayTo ? chip('warn', 'clock', 'Reporté', '', 'reporté') : '', href: retHref, drawer: true,
          primary: date <= today ? { label: 'Reçu', icon: 'check', post: `/retour?${qs}`, fields: [['mode', 'revenu'], ['date', today]] } : null,
          more: lotMenuItems({ sid, date: r.date, today, reg: state.registry?.get(`${sid}:${r.date}`) ?? r, hist: r, back, note: state.lotNotes?.[`${sid}:${r.date}`] }),
        });
      }
      // Enlèvements passés (lots déjà partis)
      for (const r of (plan.history ?? []).filter((x) => (x.pickedUpOn ?? x.date) === date)) {
        out.push({
          sort: 9000, icon: FLOW.pickup, tone: 'neutral',
          title: `Ramassage · linge de ${(r.stays ?? []).length || 1} départ${(r.stays ?? []).length > 1 ? 's' : ''}`, sub: `${r.pickedUpOn && r.pickedUpOn !== r.date ? `prévu le ${formatDay(r.date)} · ` : ''}${r.expectedReturn ? `retour ${r.receivedOn ? 'le' : 'attendu le'} ${formatDay(r.receivedOn ?? r.expectedReturn)}` : ''}${tag}`,
          status: pickupDoneChip({ ...r }, r.date, today),
          href: `/lot?site=${enc(sid)}&date=${enc(r.date)}&back=${enc(back)}`, drawer: true,
          more: lotMenuItems({ sid, date: r.date, today, reg: r, hist: r, back, note: state.lotNotes?.[`${sid}:${r.date}`] }),
        });
      }
      // Retours effectifs (confirmés, ou comptés d'office à la date prévue)
      const awaitingDates = new Set((plan.awaiting ?? []).map((x) => x.date));
      for (const r of (plan.history ?? []).filter((x) => x.receivedOn === date && !awaitingDates.has(x.date) && (x.status === 'received' || x.status === 'auto'))) {
        const confirmed = Boolean(r.returnedAt);
        out.push({
          sort: 9001, icon: FLOW.ret, tone: 'ok',
          title: 'Linge revenu', sub: `lot du ${formatDay(r.date)}${tag}`,
          status: confirmed ? chip('ok', 'check', 'Reçu', '', 'reçu') : chip('neutral', 'check', 'Reçu · auto', 'Compté comme reçu à la date prévue (non confirmé)', 'reçu (auto)'),
          href: `/lot?site=${enc(sid)}&date=${enc(r.date)}&back=${enc(back)}`, drawer: true,
          more: lotMenuItems({ sid, date: r.date, today, reg: state.registry?.get(`${sid}:${r.date}`) ?? r, hist: r, back, note: state.lotNotes?.[`${sid}:${r.date}`] }),
        });
      }
      // Lots pas encore à la blanchisserie (ou enlevés aujourd'hui) : retour prévu, ou déjà confirmé
      for (const p of plan.pickups.filter((x) => x.anchor && x.departures.length)) {
        const reg = state.registry?.get(`${sid}:${p.date}`) ?? null;
        const gone = Boolean(reg) && p.date <= today;
        const when = gone && reg.returnedAt ? reg.returnedAt : (p.expectedReturn ?? p.returnBy);
        if (!when || when !== date || when < p.date) continue;
        const done = gone && reg.returnedAt;
        out.push({
          sort: 9001, icon: FLOW.ret, tone: done ? 'ok' : 'neutral',
          title: done ? 'Linge revenu' : 'Retour prévu', sub: `lot du ${formatDay(p.date)}${gone ? '' : ' (pas encore enlevé)'}${p.returnBy && !done ? ` · au plus tard le ${formatDay(p.returnBy)}` : ''}${tag}`,
          status: done ? chip('ok', 'check', 'Reçu', '', 'reçu') : '',
          href: gone ? `/lot?site=${enc(sid)}&date=${enc(p.date)}&back=${enc(back)}` : `/ramassage?site=${enc(sid)}&anchor=${enc(p.anchor)}&back=${enc(back)}`, drawer: true,
          more: lotMenuItems({ sid, date: p.date, today, reg, hist: gone ? reg : null, anchor: p.anchor, back, note: state.lotNotes?.[`${sid}:${p.date}`] }),
        });
      }
    }
    // SMS manuels
    if (sms) {
      for (const m of (state.manualSms ?? []).filter((x) => x.siteId === sid && x.date === date)) {
        out.push({ sort: 9002, icon: FLOW.sms, tone: 'info', title: `SMS manuel → ${m.toName}`, sub: m.subject, href: `/journal/suivi?k=${enc(m.logKey)}`, drawer: true });
      }
    }
  }
  // Tâches : au jour prévu, sinon à l'échéance ; en retard, aujourd'hui
  if (flux === 'tout' || flux === 'taches') {
    const shown = new Set(plans.map((pl) => pl.site.id));
    for (const t of tasksOn(state.tasks ?? [], date, today).filter((x) => !x.siteId || shown.has(x.siteId))) {
      const late = isLate(t, today);
      out.push({ sort: 9004, icon: TYPES[t.type].icon, who: 'moi', tone: late ? 'bad' : 'neutral', title: t.title,
        sub: [TYPES[t.type].label, dueText(t)].filter(Boolean).join(' · '), status: late ? chip('bad', 'clock', 'En retard', '', 'en retard') : t.status === 'blocked' ? chip('warn', 'pause', 'Bloquée') : '',
        href: `/tache?id=${t.id}`, primary: date <= today ? { label: 'Terminer', icon: 'check', post: '/tache/statut', fields: [['id', t.id], ['status', 'done'], ['back', back.startsWith('/planning') ? '/planning' : '/']] } : null });
    }
  }
  // Tâches planifiées dans Todoist, à leur jour (les retards restent dans l'onglet Tâches)
  if (flux === 'tout' || flux === 'taches') {
    for (const t of (state.todoist ?? []).filter((x) => x.day === date)) {
      out.push({ sort: 9005, time: t.time ? t.time.replace(':', 'h') : undefined, icon: 'check', who: 'moi', tone: 'neutral', title: t.title, sub: ['Todoist', t.where, t.date ? '' : 'échéance'].filter(Boolean).join(' · '),
        href: t.url, external: true, primary: date <= today ? { label: 'Terminer', icon: 'check', post: '/todoist/terminer', fields: [['id', t.id], ['back', back.startsWith('/planning') ? '/planning' : '/']] } : null });
    }
  }
  // Alertes de stock (jours de franchissement du seuil seulement)
  if (linge && state.stockAlerts) {
    // Les alertes propres à un ramassage sont déjà repliées sur sa ligne
    const onPickup = new Set(out.flatMap((e) => e.alerts ?? []));
    for (const a of state.stockAlerts.filter((x) => x.date === date && !(x.pickup && onPickup.has(x.text)))) out.push({ sort: 9003, icon: FLOW.stock, tone: a.level, title: a.text.charAt(0).toUpperCase() + a.text.slice(1), sub: a.site, href: '/stock' });
  }
  out.sort((a, b) => (a.sort ?? 9999) - (b.sort ?? 9999));
  if (nowMin !== null) for (const e of out) if (e.sort != null && e.sort >= 0 && e.sort < 9000 && e.sort < nowMin) e.past = true;
  return { events: out, nowMin };
}
const site = (plan) => plan.site;

/** Liste d'un jour, avec la ligne « maintenant » placée entre passé et à venir. */
export function dayHtml(state, date, opts = {}) {
  const { events, nowMin } = dayEvents(state, date, opts);
  if (!events.length) return '';
  const parts = [];
  let marked = nowMin === null;
  for (const ev of events) {
    if (!marked && (ev.sort == null || ev.sort >= nowMin || ev.sort >= 9000) && ev.sort !== -1) {
      const hh = `${String(Math.floor(nowMin / 60)).padStart(2, '0')}:${String(nowMin % 60).padStart(2, '0')}`;
      parts.push(`<div class="ag-now" aria-label="Maintenant"><span>${hh}</span></div>`);
      marked = true;
    }
    parts.push(row(ev));
  }
  if (!marked) parts.push(`<div class="ag-now"><span>maintenant</span></div>`);
  return parts.join('');
}

/** Compte des événements d'un jour (points de la bande-semaine). */
export function dayKinds(state, date, opts = {}) {
  const { events } = dayEvents(state, date, opts);
  return {
    count: events.filter((e) => e.icon !== FLOW.key).length,
    bad: events.some((e) => e.tone === 'bad' || e.alerts?.length),
    warn: events.some((e) => e.tone === 'warn'),
  };
}

