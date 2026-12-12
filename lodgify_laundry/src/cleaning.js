// Module ménage : intervenants, indisponibilités, rotations (départs) calculées
// à partir des réservations, affectation automatique et contenu des SMS de rappel.
// Fonctions pures : l'envoi et le stockage sont dans cleaningRun.js.

import { addDays } from './linen.js';

// --- Réglages -----------------------------------------------------------------------

export const CLEANING_MODES = {
  off: 'Désactivé : rotations et alertes seulement, aucun SMS',
  test: 'Rodage : tous les SMS partent vers le numéro du gérant',
  live: 'En service : les SMS partent aux intervenants',
};

export const DEFAULT_CLEANING = {
  mode: 'off',
  sendHour: 18,
  sendMinute: 0,
  alertDays: 90,
  horizonDays: 365,
  managerPhone: '',
  sender: '',
  ascii: true,
  rotation: '{logement} - depart {depart}.{arrivee}',
  message: 'Rappel menage {quand} {date} : {rotations} Questions : {gerant}',
  change: 'Changement menage {quand} {date} : {rotations} Questions : {gerant}',
  cancel: 'Annulation : menage du {date} annule ({logements}). Questions : {gerant}',
};

export const CLEANING_VARS = {
  quand: '« demain » ou « aujourd’hui »',
  date: 'date de la rotation (12/01)',
  logement: 'libellé court du logement',
  depart: 'heure de départ des voyageurs',
  arrivee: 'phrase sur l’arrivée suivante (heure, voyageurs, lits) ou « Pas d’arrivée prévue »',
  rotations: 'la ou les rotations du jour (modèle « rotation »)',
  logements: 'libellés des logements (annulation)',
  gerant: 'numéro du gérant',
  intervenant: 'prénom de l’intervenant',
};

const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const int = (v, d, min, max) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const TIME = /^([01]?\d|2[0-3])h([0-5]\d)?$/;

/** Heure au format court « 10h » ou « 10h30 » (vide si invalide). */
export function normTime(v) {
  const t = String(v ?? '').trim().toLowerCase().replace(/[:.]/, 'h').replace(/\s/g, '');
  const m = t.match(TIME);
  return m ? `${Number(m[1])}h${m[2] && m[2] !== '00' ? m[2] : ''}` : '';
}

/** Numéro au format international (+33…), ou vide. Accepte 06 12 34 56 78. */
export function normPhone(v) {
  // Ne garder que les chiffres et le « + » initial : espaces insécables, tirets,
  // parenthèses et marques invisibles ajoutées par le copier-coller d'iOS disparaissent.
  const raw = String(v ?? '').normalize('NFKC').trim();
  let p = (/^[^\d]*\+/.test(raw) ? '+' : '') + raw.replace(/\D/g, '');
  if (/^\+\d{2}0\d{9}$/.test(p) && p.startsWith('+33')) p = `+33${p.slice(4)}`; // +33 (0)6…
  if (/^0[1-9]\d{8}$/.test(p)) p = `+33${p.slice(1)}`;
  if (/^00\d+$/.test(p)) p = `+${p.slice(2)}`;
  return /^\+\d{8,15}$/.test(p) ? p : '';
}

/** Numéro masqué pour les journaux : +33 6 •• •• •• 78. */
export function maskPhone(p) {
  const s = String(p ?? '');
  if (!s) return '';
  if (s.startsWith('+33') && s.length === 12) return `+33 ${s[3]} •• •• •• ${s.slice(-2)}`;
  return `${s.slice(0, 4)}…${s.slice(-2)}`;
}

/** Numéro lisible pour un SMS : 06 12 34 56 78. */
export function displayPhone(p) {
  const s = String(p ?? '');
  if (s.startsWith('+33') && s.length === 12) return `0${s.slice(3)}`.replace(/(\d{2})(?=\d)/g, '$1 ');
  return s;
}

export function normalizeCleaning(raw = {}, sites = [], properties = {}) {
  const c = { ...DEFAULT_CLEANING, ...(raw ?? {}) };
  const long = (v, d) => String(v ?? '').replace(/\r\n/g, '\n').slice(0, 480).trim() || d;
  const siteSettings = {};
  for (const s of sites) {
    const x = raw?.sites?.[s.id] ?? {};
    siteSettings[s.id] = { departTime: normTime(x.departTime) || '11h', arriveTime: normTime(x.arriveTime) || '16h' };
  }
  const labels = {};
  for (const id of Object.keys(properties)) {
    const l = str(raw?.labels?.[id], 30);
    if (l) labels[id] = l;
  }
  return {
    mode: CLEANING_MODES[c.mode] ? c.mode : 'off',
    sendHour: int(c.sendHour, 18, 0, 23),
    sendMinute: int(c.sendMinute, 0, 0, 59),
    alertDays: int(c.alertDays, 90, 1, 365),
    horizonDays: int(c.horizonDays, 365, 30, 400),
    managerPhone: normPhone(c.managerPhone),
    sender: str(c.sender, 11).replace(/[^A-Za-z0-9]/g, ''),
    ascii: c.ascii !== false,
    rotation: long(c.rotation, DEFAULT_CLEANING.rotation),
    message: long(c.message, DEFAULT_CLEANING.message),
    change: long(c.change, DEFAULT_CLEANING.change),
    cancel: long(c.cancel, DEFAULT_CLEANING.cancel),
    sites: siteSettings,
    labels,
  };
}

// --- Intervenants et indisponibilités ------------------------------------------------

export const ROLES = { holder: 'titulaire', backup: 'remplaçant' };
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Intervenants : nom, téléphone, lieux couverts (rôle et ordre des remplaçants), actif. */
export function normalizeStaff(list, siteIds = null) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map((s) => {
    const sites = {};
    for (const [sid, r] of Object.entries(s?.sites ?? {})) {
      if (siteIds && !siteIds.has(sid)) continue;
      if (!ROLES[r?.role]) continue;
      sites[sid] = { role: r.role, order: int(r.order, 1, 1, 99) };
    }
    return {
      id: str(s?.id, 20).replace(/[^a-z0-9]/gi, '') || Math.random().toString(36).slice(2, 10),
      name: str(s?.name, 60),
      phone: normPhone(s?.phone),
      active: s?.active !== false,
      lang: 'fr',
      sites,
    };
  }).filter((s) => s.name && !seen.has(s.id) && seen.add(s.id));
}

/** Indisponibilités : période incluse, motif libre facultatif. */
export function normalizeUnavail(list, staffIds = null) {
  return (Array.isArray(list) ? list : [])
    .map((u) => ({
      id: str(u?.id, 20).replace(/[^a-z0-9]/gi, '') || Math.random().toString(36).slice(2, 10),
      staffId: str(u?.staffId, 20),
      from: String(u?.from ?? ''),
      to: String(u?.to ?? u?.from ?? ''),
      reason: str(u?.reason, 80),
    }))
    .filter((u) => ISO.test(u.from) && ISO.test(u.to) && (!staffIds || staffIds.has(u.staffId)))
    .map((u) => (u.to < u.from ? { ...u, from: u.to, to: u.from } : u))
    .sort((a, b) => a.from.localeCompare(b.from));
}

export const isAvailable = (staff, date, unavail) => staff.active
  && !unavail.some((u) => u.staffId === staff.id && u.from <= date && date <= u.to);

/** Intervenants d'un lieu dans l'ordre d'appel : titulaire(s), puis remplaçants par priorité. */
export function siteCrew(staff, siteId) {
  return staff
    .filter((s) => s.sites[siteId])
    .sort((a, b) => {
      const ra = a.sites[siteId];
      const rb = b.sites[siteId];
      if (ra.role !== rb.role) return ra.role === 'holder' ? -1 : 1;
      return ra.order - rb.order || a.name.localeCompare(b.name);
    });
}

// --- Rotations ------------------------------------------------------------------------

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

/** Lits à préparer, en abrégé pour un SMS : « 2 lits doubles + 1 simple ». */
export function bedsShort(setup) {
  if (!setup) return '';
  const parts = [];
  if (setup.doubles) parts.push(plural(setup.doubles, 'lit double', 'lits doubles'));
  if (setup.singles) parts.push(parts.length ? `${setup.singles} simple${setup.singles > 1 ? 's' : ''}` : plural(setup.singles, 'lit simple', 'lits simples'));
  if (setup.sofa) parts.push(`${setup.sofa} canape-lit`);
  return parts.join(' + ');
}

/**
 * Rotations à venir : un départ voyageur par logement, avec l'arrivée suivante
 * (même jour ou plus tard) et les lits à préparer issus du calcul du linge.
 * Clé : identifiant de réservation Lodgify et date de départ.
 */
export function computeRotations(plans, { today, horizonDays = 365, cleaning }) {
  const end = addDays(today, horizonDays);
  const out = [];
  for (const plan of plans) {
    const siteId = plan.site.id;
    const times = cleaning?.sites?.[siteId] ?? { departTime: '11h', arriveTime: '16h' };
    const byProp = new Map();
    for (const s of plan.stays ?? []) (byProp.get(s.propertyId) ?? byProp.set(s.propertyId, []).get(s.propertyId)).push(s);
    for (const [propertyId, list] of byProp) {
      list.sort((a, b) => a.arrival.localeCompare(b.arrival));
      list.forEach((s, i) => {
        if (s.departure < today || s.departure > end) return;
        const next = list.slice(i + 1).find((n) => n.arrival >= s.departure) ?? null;
        out.push({
          key: `${s.id}:${s.departure}`,
          bookingId: s.id,
          siteId,
          siteName: plan.site.name,
          propertyId,
          propertyName: s.propertyName,
          label: cleaning?.labels?.[propertyId] || s.propertyName,
          date: s.departure,
          departTime: times.departTime,
          guestName: s.guestName ?? '',
          next: next ? {
            arrival: next.arrival,
            sameDay: next.arrival === s.departure,
            arriveTime: times.arriveTime,
            guests: next.setup?.guests ?? next.guests ?? 0,
            setup: next.setup ?? null,
            guestName: next.guestName ?? '',
          } : null,
          priority: Boolean(next && next.arrival === s.departure),
        });
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
}

/**
 * Affectation : une affectation manuelle n'est jamais écrasée ; sinon le titulaire
 * actif et disponible, puis le premier remplaçant disponible ; sinon « non couverte ».
 * @param manual { [rotationKey]: { staffId?, date?, time? } }
 */
export function assignRotations(rotations, { staff, unavail, manual = {} }) {
  const byId = new Map(staff.map((s) => [s.id, s]));
  return rotations.map((r0) => {
    const m = manual[r0.key];
    // Date ou heure changée à la main : la date calculée (départ) est gardée
    let r = r0;
    if (m?.date && m.date !== r0.date) {
      const next = r0.next ? { ...r0.next, sameDay: r0.next.arrival === m.date } : null;
      r = { ...r0, date: m.date, originalDate: r0.date, dateForced: true, next, priority: Boolean(next?.sameDay) };
    }
    if (m?.time) r = { ...r, departTime: m.time, originalTime: r0.departTime, timeForced: true };
    if (m && (m.staffId === '' || byId.has(m.staffId))) {
      const s = byId.get(m.staffId) ?? null;
      return { ...r, staffId: s?.id ?? null, staffName: s?.name ?? '', origin: 'manual', covered: Boolean(s),
        warning: s && !isAvailable(s, r.date, unavail) ? `${s.name} est indisponible ce jour-là` : '' };
    }
    const pick = siteCrew(staff, r.siteId).find((s) => isAvailable(s, r.date, unavail));
    return { ...r, staffId: pick?.id ?? null, staffName: pick?.name ?? '', origin: 'auto', covered: Boolean(pick),
      backup: pick ? pick.sites[r.siteId].role === 'backup' : false, warning: '' };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
}

// --- SMS ------------------------------------------------------------------------------

/** Retire les accents et caractères hors alphabet SMS courant (évite la bascule en Unicode). */
export function toSmsAscii(text) {
  return String(text)
    .replace(/[’‘]/g, "'").replace(/«\s*/g, '"').replace(/\s*»/g, '"').replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/ /g, ' ')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7E\n€£]/g, '');
}

const fill = (t, vars) => t.replace(/\{([a-z_]+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Phrase sur l'arrivée suivante pour le SMS. */
export function arrivalPhrase(r) {
  if (!r.next) return ' Pas d\'arrivee prevue.';
  const who = r.next.guests ? `${r.next.guests} pers.` : '';
  const beds = bedsShort(r.next.setup);
  const detail = [who, beds].filter(Boolean).join(', ');
  return r.next.sameDay
    ? ` Arrivee ${r.next.arriveTime}${detail ? ` (${detail})` : ''}.`
    : ` Prochaine arrivee le ${ddmm(r.next.arrival)}${detail ? ` (${detail})` : ''}.`;
}

/**
 * Texte du SMS d'un intervenant pour un jour : ses rotations regroupées.
 * @param kind 'reminder' | 'change' | 'cancel'
 */
export function smsFor(rotations, { cleaning, today, kind = 'reminder', staffName = '', labels = [] }) {
  const date = rotations[0]?.date ?? labels.date;
  const base = {
    quand: date === today ? 'aujourd\'hui' : date === addDays(today, 1) ? 'demain' : 'le',
    date: ddmm(date),
    gerant: displayPhone(cleaning.managerPhone) || 'le gerant',
    intervenant: String(staffName).split(/\s+/)[0] ?? '',
  };
  let text;
  if (kind === 'cancel') {
    text = fill(cleaning.cancel, { ...base, logements: (labels.logements ?? []).join(', ') });
  } else {
    const parts = rotations.map((r) => fill(cleaning.rotation, { ...base, logement: r.label, depart: r.departTime, arrivee: arrivalPhrase(r) }).trim());
    text = fill(kind === 'change' ? cleaning.change : cleaning.message, { ...base, rotations: parts.join(' / ') });
  }
  text = text.replace(/\s+/g, ' ').trim();
  return cleaning.ascii ? toSmsAscii(text) : text;
}

/** Version de l'empreinte : une empreinte d'une autre version est mise à jour sans SMS. */
export const HASH_VERSION = 2;

/**
 * Empreinte de ce qui compte pour l'intervenant : les réservations concernées, l'arrivée
 * suivante (date, même jour ou non), le nombre de voyageurs et les lits. Les libellés,
 * horaires et modèles de SMS (réglages) n'en font pas partie : les modifier, ou mettre à
 * jour le module, ne renvoie jamais de SMS.
 */
export function reminderHash(rotations) {
  const s = rotations.map((r) => [r.key, r.next?.arrival ?? '', r.next?.sameDay ? 1 : 0, r.next?.guests ?? '', bedsShort(r.next?.setup)].join('|')).sort().join('#');
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Rotations d'un jour, regroupées par intervenant. */
export function groupByStaff(assigned, date) {
  const map = new Map();
  for (const r of assigned) {
    if (r.date !== date || !r.staffId) continue;
    (map.get(r.staffId) ?? map.set(r.staffId, []).get(r.staffId)).push(r);
  }
  return map;
}

/** Moment d'envoi du rappel de la veille, en minutes depuis minuit. */
export const sendMinutes = (c) => c.sendHour * 60 + c.sendMinute;
