// Configuration stockée dans le magasin du module (/data) et modifiée depuis
// l'interface web. Aucune donnée personnelle dans le dépôt.
//
// Modèle :
//   general    réglages communs (alertes, expéditeur, plage d'envoi)
//   calc       règles de répartition des voyageurs dans les lits
//   items      articles de linge suivis, avec leur règle de calcul
//   sites      lieux : une adresse = un stock, une blanchisserie, des ramassages communs
//   properties logements Lodgify : rattachement à un lieu, lits, quantités par séjour

import { normalizeCleaning, normPhone } from './cleaning.js';
import { DEFAULT_CALC } from './linen.js';

export const CONFIG_KEY = 'config';
export const CONFIG_LOG_PREFIX = 'configlog:';
const LOG_TTL = 365 * 86400;

/** Règles de calcul d'un article. */
export const BASES = {
  double: 'par lit double',
  single: 'par lit simple',
  bed: 'par lit',
  guest: 'par voyageur',
  stay: 'par séjour',
  sofa: 'par canapé-lit utilisé',
};

export const FILL_ORDERS = { singles: 'lits simples, puis lits doubles libres', doubles: 'lits doubles libres, puis lits simples' };
export const INFANT_MODES = { ignore: 'ne comptent pas (lit parapluie, pas de linge)', towels: 'serviettes seulement', bed: 'comptés comme des enfants (lit et serviettes)' };

export const DEFAULT_ITEMS = [
  { key: 'parure160', label: 'Parure lit double', basis: 'double', qty: 1 },
  { key: 'drap160', label: 'Drap housse lit double', basis: 'double', qty: 1 },
  { key: 'taie', label: 'Taie de traversin', basis: 'double', qty: 1 },
  { key: 'parure90', label: 'Parure lit simple', basis: 'single', qty: 1 },
  { key: 'drap90', label: 'Drap housse lit simple', basis: 'single', qty: 1 },
  { key: 'grande', label: 'Grande serviette', basis: 'guest', qty: 1 },
  { key: 'petite', label: 'Petite serviette', basis: 'guest', qty: 1 },
  { key: 'main', label: 'Serviette à mains', basis: 'stay', qty: 2 },
  { key: 'tapis', label: 'Tapis de bain', basis: 'stay', qty: 1 },
  { key: 'torchon', label: 'Torchon', basis: 'stay', qty: 3 },
];

export const WEEKDAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

export function defaultSite(id, name = 'Nouveau lieu') {
  return {
    id,
    name,
    laundry: { to: [], cc: [], greeting: 'Bonjour,', signature: '', smsTo: '', smsSender: '' },
    workdays: [1, 2, 3, 4, 5],
    publicHolidays: true,
    noticeDays: 2,
    dirtyMaxDays: 3,
    reserveSets: 1,
    returnDays: 0,
    closures: [],
    mail: { ...DEFAULT_MAIL },
    stock: {},
  };
}

/** Modèle des mails d'annonce : format complet ou court, textes modifiables. */
export const MAIL_FORMATS = { full: 'complet (détail du linge)', short: 'court (une ligne par ramassage)' };
export const DEFAULT_BLOCKS = {
  full: 'RAMASSAGE le {date} : linge des départs du {departs}.\n{retour}',
  short: 'Ramassage le {date} (départs du {departs}), retour {retour_court}.',
};
export const DEFAULT_MAIL = {
  format: 'full',
  subject: '{lieu} – linge : ramassage du {date}',
  intro: '',
  block: '',
  outro: 'Merci et bonne journée,',
  // SMS (si un numéro est renseigné) : message, ligne par ramassage, annulation
  sms: '{lieu} : {ramassages} Détail par mail.',
  smsBlock: 'Ramassage {date}, retour {retour_court}.',
  smsCancel: 'ANNULATION {lieu} : le ramassage du {date} est annulé (réservation annulée).',
};

export function defaultProperty() {
  return { siteId: '', enabled: false, bedsDouble: 2, bedsSingle: 4, qty: {} };
}

/** Plage d'envoi des messages automatiques (blanchisserie et ménage), minutes depuis minuit. */
export const inSendWindow = (general, minutes) => minutes >= general.sendFrom * 60 && minutes < general.sendUntil * 60;
export const windowText = (g) => `entre ${g.sendFrom} h et ${g.sendUntil} h`;

/** Que faire quand un ramassage déjà annoncé change. */
export const CORRECTION_MODES = { auto: 'correctifs automatiques', review: 'correctifs à valider', off: 'correctifs désactivés' };

export function defaultConfig() {
  return {
    version: 1,
    general: {
      alertTo: [],
      mailFrom: '',
      mailFromName: '',
      sendFrom: 9,
      sendUntil: 19,
      includeTentative: false,
      correctionMode: 'auto',
      ha: { ...DEFAULT_HA, notify: { ...DEFAULT_HA.notify } },
    },
    calc: { ...DEFAULT_CALC },
    items: DEFAULT_ITEMS.map((i) => ({ ...i })),
    sites: [],
    properties: {},
  };
}

// --- Normalisation (toute valeur lue ou saisie passe par ici) ----------------------

const int = (v, d, min = 0, max = 999) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : d;
};
const str = (v, max = 300) => String(v ?? '').trim().slice(0, max);

/** Intégration Home Assistant : notifications, boutons d'action, événements, capteurs. */
export const HA_NOTIFY = {
  alert: 'Nouvelle alerte',
  correction: 'Correctif à valider ou envoyé',
  announce: 'Annonce envoyée à la blanchisserie',
  cancel: 'Annulation envoyée',
  smsSent: 'SMS envoyé (blanchisserie, ménage ou manuel), ou non envoyé',
  returnToday: 'Retour de linge attendu aujourd’hui',
  runFailed: 'Passage en échec',
};
export const DEFAULT_HA = {
  service: '',
  notify: { alert: true, correction: true, announce: true, cancel: true, smsSent: true, returnToday: true, runFailed: true },
  actions: true,
  events: true,
  sensors: true,
};

export function normalizeHa(h = {}) {
  const raw = { ...DEFAULT_HA, ...(h ?? {}) };
  const service = String(raw.service ?? '').trim();
  return {
    service: /^notify\.[a-z0-9_]+$/.test(service) ? service : '',
    notify: Object.fromEntries(Object.keys(HA_NOTIFY).map((k) => [k, (raw.notify ?? {})[k] ?? DEFAULT_HA.notify[k]]).map(([k, v]) => [k, v !== false])),
    actions: raw.actions !== false,
    events: raw.events !== false,
    sensors: raw.sensors !== false,
  };
}
export const emails = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[,;\s]+/))
  .map((e) => String(e).trim())
  .filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))
  .slice(0, 10);
export const slug = (v) => str(v, 40).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function normalizeConfig(raw) {
  const base = defaultConfig();
  const c = raw && typeof raw === 'object' ? raw : {};
  const g = { ...base.general, ...(c.general ?? {}) };
  const general = {
    alertTo: emails(g.alertTo),
    mailFrom: emails(g.mailFrom)[0] ?? '',
    mailFromName: str(g.mailFromName, 80),
    sendFrom: int(g.sendFrom, 9, 0, 23),
    sendUntil: int(g.sendUntil, 19, 1, 24),
    includeTentative: Boolean(g.includeTentative),
    correctionMode: CORRECTION_MODES[g.correctionMode] ? g.correctionMode : 'auto',
    ha: normalizeHa(g.ha),
  };

  const k = { ...DEFAULT_CALC, ...(c.calc ?? {}) };
  const calc = {
    pairAdults: k.pairAdults !== false,
    smallGroupOneDouble: k.smallGroupOneDouble !== false,
    fillOrder: FILL_ORDERS[k.fillOrder] ? k.fillOrder : DEFAULT_CALC.fillOrder,
    infants: INFANT_MODES[k.infants] ? k.infants : DEFAULT_CALC.infants,
    unknownGuests: int(k.unknownGuests, 0, 0, 40),
    mixedSharing: k.mixedSharing !== false,
    soloAdultDouble: k.soloAdultDouble === true,
    childrenSingles: k.childrenSingles !== false,
  };

  const seen = new Set();
  const items = (Array.isArray(c.items) && c.items.length ? c.items : base.items)
    .map((i) => ({
      key: slug(i.key) || slug(i.label),
      label: str(i.label, 60) || str(i.key, 60),
      basis: BASES[i.basis] ? i.basis : 'stay',
      qty: int(i.qty, 1, 0, 50),
    }))
    .filter((i) => i.key && !seen.has(i.key) && seen.add(i.key));
  const keys = items.map((i) => i.key);

  const sites = (Array.isArray(c.sites) ? c.sites : []).map((s) => {
    const d = defaultSite(slug(s.id) || slug(s.name) || 'lieu', str(s.name, 80) || 'Lieu');
    const l = s.laundry ?? {};
    const stock = {};
    for (const k of keys) stock[k] = int(s.stock?.[k], 0, 0, 9999);
    // Réserve fixée à la main par article (sinon calculée d'après le plus grand logement)
    const reserveOverride = {};
    for (const k of keys) if (s.reserveOverride?.[k] !== undefined && s.reserveOverride[k] !== null && s.reserveOverride[k] !== '') reserveOverride[k] = int(s.reserveOverride[k], 0, 0, 999);
    const workdays = (Array.isArray(s.workdays) ? s.workdays : d.workdays)
      .map((n) => int(n, -1, -1, 6)).filter((n) => n >= 0);
    return {
      ...d,
      laundry: {
        to: emails(l.to),
        cc: emails(l.cc),
        greeting: str(l.greeting, 120) || 'Bonjour,',
        signature: str(l.signature, 200),
        smsTo: normPhone(l.smsTo),
        smsSender: str(l.smsSender, 11).replace(/[^A-Za-z0-9]/g, ''),
      },
      workdays: [...new Set(workdays)].sort(),
      publicHolidays: s.publicHolidays !== false,
      noticeDays: int(s.noticeDays, 2, 0, 10),
      dirtyMaxDays: int(s.dirtyMaxDays, 3, 0, 14),
      reserveSets: int(s.reserveSets, 1, 0, 5),
      returnDays: int(s.returnDays, 0, 0, 15),
      closures: normalizeClosures(s.closures),
      mail: normalizeMail(s.mail),
      stock,
      reserveOverride,
      services: normalizeServices(s.services),
      // Mois de facturation d'un lot : date du ticket (retour) ou date d'enlèvement
      billingBasis: s.billingBasis === 'pickup' ? 'pickup' : 'ticket',
    };
  });
  const siteIds = new Set(sites.map((s) => s.id));

  const properties = {};
  for (const [id, p] of Object.entries(c.properties ?? {})) {
    const d = defaultProperty();
    const qty = {};
    for (const k of keys) {
      if (p?.qty?.[k] !== undefined && p.qty[k] !== '' && p.qty[k] !== null) qty[k] = int(p.qty[k], 0, 0, 50);
    }
    const siteId = siteIds.has(p?.siteId) ? p.siteId : '';
    properties[String(id)] = {
      ...d,
      name: str(p?.name, 120),
      siteId,
      enabled: Boolean(p?.enabled) && Boolean(siteId),
      bedsDouble: int(p?.bedsDouble, d.bedsDouble, 0, 20),
      bedsSingle: int(p?.bedsSingle, d.bedsSingle, 0, 30),
      qty,
    };
  }
  return { version: 1, general, calc, items, sites, properties, cleaning: normalizeCleaning(c.cleaning, sites, properties) };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Périodes d'indisponibilité : dates valides, triées, au plus 50. */
export function normalizeClosures(list) {
  return (Array.isArray(list) ? list : [])
    .map((c) => ({ from: String(c?.from ?? ''), to: String(c?.to ?? c?.from ?? ''), label: str(c?.label, 80) }))
    .filter((c) => ISO.test(c.from) && ISO.test(c.to) && !Number.isNaN(Date.parse(c.from)) && !Number.isNaN(Date.parse(c.to)))
    .map((c) => (c.to < c.from ? { ...c, from: c.to, to: c.from } : c))
    .sort((a, b) => a.from.localeCompare(b.from))
    .slice(0, 50);
}

// Anciens modèles par défaut (avec le nombre estimé de pièces) : remplacés par les nouveaux
const OLD_DEFAULTS = {
  block: ['RAMASSAGE le {date} (linge des départs du {departs})\nLinge à récupérer : {linge}.\n{retour}', 'Ramassage le {date} : {pieces} pièces (départs du {departs}), retour {retour_court}.'],
  smsBlock: ['Ramassage {date} ({pieces} pièces), retour {retour_court}.'],
};

function normalizeMail(m = {}) {
  const raw = { ...DEFAULT_MAIL, ...(m ?? {}) };
  for (const [k, olds] of Object.entries(OLD_DEFAULTS)) if (olds.includes(String(raw[k] ?? '').replace(/\r\n/g, '\n').trim())) raw[k] = k === 'block' ? '' : DEFAULT_MAIL[k];
  const long = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').slice(0, max).trim();
  return {
    format: MAIL_FORMATS[raw.format] ? raw.format : 'full',
    subject: str(raw.subject, 200) || DEFAULT_MAIL.subject,
    intro: long(raw.intro, 2000),
    block: long(raw.block, 2000),
    outro: long(raw.outro, 500),
    sms: long(raw.sms, 640) || DEFAULT_MAIL.sms,
    smsBlock: long(raw.smsBlock, 320) || DEFAULT_MAIL.smsBlock,
    smsCancel: long(raw.smsCancel, 640) || DEFAULT_MAIL.smsCancel,
  };
}

// --- Lecture / écriture ------------------------------------------------------------------

export async function loadConfig(env) {
  return normalizeConfig(await env.STATE.get(CONFIG_KEY, 'json'));
}

/** Enregistre la configuration et garde une trace (qui, quoi). */
export async function saveConfig(env, config, { by = '?', what = '', details = null } = {}) {
  const clean = normalizeConfig(config);
  await env.STATE.put(CONFIG_KEY, JSON.stringify(clean));
  const at = new Date().toISOString();
  await env.STATE.put(
    `${CONFIG_LOG_PREFIX}${at}:${Math.random().toString(36).slice(2, 8)}`,
    JSON.stringify({ at, by, what, details }),
    { expirationTtl: LOG_TTL },
  );
  return clean;
}

export async function loadConfigLog(env, limit = 50) {
  const page = await env.STATE.list({ prefix: CONFIG_LOG_PREFIX });
  const names = page.keys.map((k) => k.name).sort().reverse().slice(0, limit);
  return (await Promise.all(names.map((n) => env.STATE.get(n, 'json')))).filter(Boolean);
}

/** Logements actifs d'un lieu. */
export function siteProperties(config, siteId) {
  return Object.entries(config.properties)
    .filter(([, p]) => p.enabled && p.siteId === siteId)
    .map(([id, p]) => ({ id, ...p }));
}

/** Prestations par défaut de la blanchisserie (prix à renseigner). */
export const DEFAULT_SERVICES = [
  { id: 'm18', label: 'Machine 18 kg', price: 0 },
  { id: 'm23', label: 'Machine 23 kg', price: 0 },
];

/** Catalogue des prestations de la blanchisserie : libellé et prix unitaire TTC (€). */
export function normalizeServices(list) {
  if (!Array.isArray(list)) return DEFAULT_SERVICES.map((x) => ({ ...x }));
  const seen = new Set();
  return list.map((x) => ({
    id: String(x?.id ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24),
    label: String(x?.label ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
    price: Math.min(9999, Math.max(0, Math.round((Number(String(x?.price ?? 0).replace(',', '.')) || 0) * 100) / 100)),
  })).filter((x) => x.id && x.label && !seen.has(x.id) && seen.add(x.id)).slice(0, 20);
}
