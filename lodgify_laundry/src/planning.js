// Planification des passages de la blanchisserie, lieu par lieu.
//
// Un lieu regroupe un ou plusieurs logements Lodgify qui partagent une adresse,
// un stock de linge et une blanchisserie.
//
// - Le linge sale n'attend pas plus de `dirtyMaxDays` jours au lieu : les
//   départs proches (tous logements du lieu confondus) sont regroupés en un
//   seul ramassage, fait le plus tôt possible.
// - Le linge propre revient séparément : grâce au stock du lieu, on calcule
//   pour chaque ramassage la date limite de retour (dernier jour ouvré avant
//   la première préparation de lits que le stock, réserve déduite, ne
//   couvrirait plus). La blanchisserie regroupe ses retours avant cette date.
//
// - Délai de retour convenu avec la blanchisserie (`returnDays` jours ouvrés) :
//   le linge d'un ramassage ne peut pas revenir avant ; s'il manquerait plus tôt,
//   une alerte le signale.
// - Ajustements manuels (`adjust`) : fusion de ramassages, ramassage géré à la
//   main (aucun mail), linge et date de retour imposés, texte du mail modifié.
//
// Module pur : aucun appel réseau.

import { DEFAULT_BLOCKS, DEFAULT_MAIL } from './config.js';
import { DEFAULT_CALC, addDays, bedAllocation, closureOn, esc, formatDay, isLaundryDay, laundryDaysAfter, laundryDaysBefore, nextLaundryDay } from './linen.js';

// --- Articles ---------------------------------------------------------------------

const zero = (keys) => Object.fromEntries(keys.map((k) => [k, 0]));
const plus = (keys, a, b, n = 1) => Object.fromEntries(keys.map((k) => [k, (a[k] ?? 0) + n * (b[k] ?? 0)]));
const total = (items) => Object.values(items).reduce((s, v) => s + v, 0);

/** Lits utilisés et voyageurs d'une réservation, selon les lits du logement. */
export function staySetup(booking, property, calc = DEFAULT_CALC) {
  const c = { ...DEFAULT_CALC, ...calc };
  let { adults, children } = booking;
  const infants = booking.infants ?? 0;
  if (c.infants === 'bed') children += infants;
  let assumed = false;
  let doubles;
  let singles;
  let sofa;
  if (adults + children === 0) {
    assumed = true;
    if (c.unknownGuests > 0) {
      adults = c.unknownGuests;
      children = 0;
      [doubles, singles, sofa] = bedAllocation(adults, 0, property.bedsDouble, property.bedsSingle, c);
    } else return fullSetup(property);
  } else {
    [doubles, singles, sofa] = bedAllocation(adults, children, property.bedsDouble, property.bedsSingle, c);
  }
  // Hypothèse pessimiste : tous les lits doubles du logement sont faits, quel que soit le nombre de voyageurs
  if (c.allDoubles && doubles < property.bedsDouble) doubles = property.bedsDouble;
  const guests = adults + children;
  const towelGuests = guests + (c.infants === 'towels' && !assumed ? infants : 0);
  return { guests, towelGuests, adults, children, infants: assumed ? 0 : infants, assumed, doubles, singles, sofa };
}

/** Logement plein : tous les lits faits (voyageurs inconnus par défaut, réserve). */
export function fullSetup(property) {
  const guests = 2 * property.bedsDouble + property.bedsSingle;
  return { guests, towelGuests: guests, adults: guests, children: 0, infants: 0, assumed: true,
    doubles: property.bedsDouble, singles: property.bedsSingle, sofa: 0 };
}

/** Articles nécessaires à un séjour. */
export function stayItems(setup, property, items) {
  const out = {};
  for (const item of items) {
    const q = property.qty?.[item.key] ?? item.qty;
    const n = {
      double: setup.doubles,
      single: setup.singles,
      bed: setup.doubles + setup.singles,
      guest: setup.towelGuests ?? setup.guests,
      sofa: setup.sofa,
      stay: 1,
    }[item.basis] ?? 0;
    out[item.key] = n * q;
  }
  return out;
}

/** Réserve : N jeux à pleine capacité du plus grand logement du lieu (article par article). */
export function reserveItems(properties, items, sets) {
  const keys = items.map((i) => i.key);
  const res = zero(keys);
  for (const p of properties) {
    const full = stayItems(fullSetup(p), p, items);
    for (const k of keys) res[k] = Math.max(res[k], full[k] * sets);
  }
  return res;
}

// --- Formulation du stock ------------------------------------------------------------

const ADJ = new Set(['grand', 'grande', 'petit', 'petite', 'gros', 'grosse', 'beau', 'belle', 'bon', 'bonne', 'vieux', 'vieille', 'nouveau', 'nouvelle']);
const plWord = (w) => (/[sxz]$/i.test(w) ? w : /(au|eu)$/i.test(w) ? `${w}x` : `${w}s`);

/** « Grande serviette » → « grande serviette » (1) ou « grandes serviettes » (2 et plus). */
export function pluralLabel(label, n) {
  const words = String(label ?? '').split(' ');
  if (words[0] && !/^[A-Z0-9]{2,}/.test(words[0])) words[0] = words[0][0].toLowerCase() + words[0].slice(1);
  if (Math.abs(n) < 2) return words.join(' ');
  words[0] = plWord(words[0]);
  if (ADJ.has(words[0].replace(/s$/, '').toLowerCase()) && words[1]) words[1] = plWord(words[1]);
  return words.join(' ');
}

/** « 3 grandes serviettes (dont 2 de réserve) », « 1 parure lit double (dont 1 de réserve sur 2) ». */
export function stockPhrase(n, label, reserve = 0) {
  if (n < 0) return `il manque ${-n} ${pluralLabel(label, -n)}${reserve ? ` (plus la réserve de ${reserve})` : ''}`;
  const head = `${n} ${pluralLabel(label, n)}`;
  if (!reserve) return head;
  if (n >= reserve) return `${head} (dont ${reserve} de réserve)`;
  if (n === 0) return `${head} (réserve de ${reserve} vide)`;
  return `${head} (dont ${n} de réserve sur ${reserve})`;
}

/**
 * Lits et séjours qu'on peut préparer avec un stock propre (réserve comprise) :
 * pour chaque type, l'article le plus limitant.
 * @returns { double, single, guest, stay } : { n, key, label } ou null si aucun article ne s'y rapporte
 */
export function bedCapacity(clean, items) {
  const lim = (bases) => {
    let best = null;
    for (const i of items) {
      if (!bases.includes(i.basis) || !(i.qty > 0)) continue;
      const v = Math.max(0, Math.floor((clean[i.key] ?? 0) / i.qty));
      if (!best || v < best.n) best = { n: v, key: i.key, label: i.label };
    }
    return best;
  };
  return { double: lim(['double', 'bed']), single: lim(['single', 'bed']), guest: lim(['guest']), stay: lim(['stay']), shared: items.some((i) => i.basis === 'bed') };
}

export function itemLines(items, catalog) {
  return catalog.filter((i) => items[i.key] > 0).map((i) => `${items[i.key]} × ${i.label}`);
}

// --- Séjours ---------------------------------------------------------------------

/**
 * Séjours des logements d'un lieu, avec leur date de préparation : le linge
 * propre sort du stock le jour du départ précédent dans le même logement (lits
 * refaits après le ménage), ou le jour de l'arrivée sinon.
 */
export function siteStays(bookings, properties, items, { includeTentative = false, calc = DEFAULT_CALC } = {}) {
  const ok = includeTentative ? ['booked', 'tentative'] : ['booked'];
  const out = [];
  for (const p of properties) {
    const list = bookings
      .filter((b) => b.propertyId === String(p.id) && ok.includes(b.status) && !b.canceled)
      .sort((x, y) => x.arrival.localeCompare(y.arrival));
    list.forEach((b, i) => {
      const prev = list[i - 1];
      const setup = staySetup(b, p, calc);
      out.push({
        ...b,
        propertyName: p.name || b.propertyName || `Logement ${p.id}`,
        setup,
        items: stayItems(setup, p, items),
        prepDate: prev && prev.departure <= b.arrival ? prev.departure : b.arrival,
      });
    });
  }
  return out.sort((x, y) => x.arrival.localeCompare(y.arrival));
}

// --- Ramassages -------------------------------------------------------------------

function closureIn(from, to, rules) {
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const c = closureOn(d, rules);
    if (c) return c;
  }
  return null;
}

function lastLaundryDayIn(from, to, rules) {
  for (let d = to; d >= from; d = addDays(d, -1)) if (isLaundryDay(d, rules)) return d;
  return null;
}

/**
 * Regroupe les départs en ramassages.
 * @param announced ramassages déjà annoncés du lieu { date, departures: [bookingId] }
 */
export function groupPickups(stays, announced, today, rules, maxDays, merges = []) {
  const pickups = announced
    .filter((p) => p.date >= today)
    .map((p) => ({ date: p.date, departures: [], announced: true, warnings: [] }));
  const byDate = new Map(pickups.map((p) => [p.date, p]));

  const pending = [];
  for (const s of stays.filter((x) => x.departure >= addDays(today, -maxDays))) {
    const known = announced.find((p) => p.departures.includes(s.id));
    if (known) {
      byDate.get(known.date)?.departures.push(s); // ramassage passé : rien à faire
      continue;
    }
    const host = pickups.find((p) => p.announced && p.date >= s.departure && p.date <= addDays(s.departure, maxDays));
    if (host) host.departures.push(s);
    else pending.push(s);
  }

  pending.sort((x, y) => x.departure.localeCompare(y.departure));
  while (pending.length) {
    const first = pending[0];
    const warnings = [];
    const start = first.departure < today ? today : first.departure;
    let limit = lastLaundryDayIn(start, addDays(first.departure, maxDays), rules);
    if (!limit) {
      limit = nextLaundryDay(start, rules);
      const closed = closureIn(start, addDays(first.departure, maxDays), rules);
      warnings.push(closed
        ? `blanchisserie indisponible${closed.label ? ` (${closed.label})` : ''} : le linge du départ du ${formatDay(first.departure)} attendra le ramassage du ${formatDay(limit)}`
        : `linge du départ du ${formatDay(first.departure)} : aucun jour ouvré dans les ${maxDays} jours, ramassage le ${formatDay(limit)}`);
    }
    const group = [];
    while (pending.length && pending[0].departure <= limit) group.push(pending.shift());
    const last = group[group.length - 1].departure;
    const date = nextLaundryDay(last < today ? today : last, rules);
    const existing = byDate.get(date);
    if (existing) {
      existing.departures.push(...group);
      existing.warnings.push(...warnings);
    } else {
      const p = { date, departures: group, announced: false, warnings };
      pickups.push(p);
      byDate.set(date, p);
    }
  }
  applyMerges(pickups, merges, maxDays);
  return pickups.filter((p) => p.departures.length || p.announced).sort((x, y) => x.date.localeCompare(y.date));
}

/**
 * Fusions manuelles : chaque fusion liste des réservations dont le linge part
 * dans un même ramassage, à la date du plus tardif des ramassages concernés.
 */
function applyMerges(pickups, merges, maxDays) {
  for (const m of merges) {
    const ids = new Set(m.ids.map(String));
    const hit = pickups.filter((p) => p.departures.some((s) => ids.has(String(s.id))));
    if (hit.length < 2) continue;
    hit.sort((x, y) => x.date.localeCompare(y.date));
    const target = hit.at(-1);
    for (const p of hit.slice(0, -1)) {
      target.departures.push(...p.departures);
      target.warnings.push(...p.warnings);
      p.departures = [];
      p.warnings = [];
    }
    target.departures.sort((x, y) => x.departure.localeCompare(y.departure));
    target.mergeId = m.id;
    const oldest = target.departures[0];
    const wait = Math.round((Date.parse(target.date) - Date.parse(oldest.departure)) / 86400000);
    if (wait > maxDays) target.warnings.push(`fusion : le linge du départ du ${formatDay(oldest.departure)} attendra ${wait} jours`);
  }
}

/**
 * Dates changées à la main : le ramassage part à la date choisie, en gardant la
 * date calculée (« prévu initialement le … »). Un ramassage déjà annoncé a été
 * déplacé dans le registre au moment du changement : il est déjà à sa date.
 * Deux ramassages tombant le même jour sont réunis.
 */
export function applyDateOverrides(pickups, overrides, today, rules) {
  for (const p of pickups) {
    if (!p.departures.length) continue;
    const o = pickupOverride(p, overrides);
    if (!o?.date || !o.originalDate) continue;
    if (o.date !== p.date) {
      if (p.announced || o.date < today) continue;
      p.date = o.date;
    }
    if (o.originalDate === p.date) continue;
    p.originalDate = o.originalDate;
    p.dateForced = true;
    const last = p.departures.reduce((m, s) => (s.departure > m ? s.departure : m), '');
    if (p.date < last) p.warnings.push(`date choisie à la main avant le départ du ${formatDay(last)}`);
    if (!isLaundryDay(p.date, rules)) p.warnings.push(`date choisie à la main : le ${formatDay(p.date)} n'est pas un jour ouvré de la blanchisserie`);
  }
  const byDate = new Map();
  for (const p of pickups) {
    if (!p.departures.length && !p.announced) continue;
    const e = byDate.get(p.date);
    if (!e) { byDate.set(p.date, p); continue; }
    const [keep, drop] = e.announced || !p.announced ? [e, p] : [p, e];
    keep.departures.push(...drop.departures);
    keep.warnings.push(...drop.warnings);
    if (drop.dateForced && !keep.dateForced) Object.assign(keep, { dateForced: true, originalDate: drop.originalDate });
    keep.departures.sort((x, y) => x.departure.localeCompare(y.departure));
    drop.departures = [];
    drop.warnings = [];
    byDate.set(p.date, keep);
  }
  return [...byDate.values()].sort((x, y) => x.date.localeCompare(y.date));
}

/** Réservation qui sert d'identifiant à un ramassage pour ses ajustements. */
export function pickupAnchor(p) {
  const first = [...p.departures].sort((x, y) => x.departure.localeCompare(y.departure) || String(x.id).localeCompare(String(y.id)))[0];
  return first ? String(first.id) : null;
}

/** Ajustement manuel qui s'applique à un ramassage (le premier trouvé parmi ses réservations). */
export function pickupOverride(p, overrides = {}) {
  for (const s of p.departures) {
    const o = overrides[String(s.id)];
    if (o) return { anchor: String(s.id), ...o };
  }
  return null;
}

// --- Explication d'une date de retour -----------------------------------------------

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

/** Alerte liée à la date à laquelle le linge propre doit être revenu. */
export const isNeedWarning = (w) => /nécessaire dès|manquerait dès|délai convenu/.test(w);

/** Composition des voyageurs et des lits d'un séjour, en clair. */
export function setupText(setup) {
  const who = setup.assumed
    ? `${plural(setup.guests, 'personne', 'personnes')} (nombre inconnu : capacité maximale retenue)`
    : [plural(setup.adults, 'adulte', 'adultes'), setup.children ? plural(setup.children, 'enfant', 'enfants') : '', setup.infants ? plural(setup.infants, 'bébé', 'bébés') : ''].filter(Boolean).join(', ');
  const beds = [setup.doubles ? plural(setup.doubles, 'lit double', 'lits doubles') : '', setup.singles ? plural(setup.singles, 'lit simple', 'lits simples') : '', setup.sofa ? plural(setup.sofa, 'canapé-lit', 'canapés-lits') : ''].filter(Boolean).join(', ');
  return { who, beds: beds || 'aucun lit' };
}

/**
 * Pourquoi le linge d'un ramassage doit revenir à sa date : le séjour qui en a
 * besoin, sa composition, et les articles qui manqueraient au placard.
 * @returns lignes de texte (vide si la date n'est pas imposée par une arrivée)
 */
export function needLines(p, { multi = false } = {}) {
  const n = p.need;
  if (!n) return [];
  const { who, beds } = setupText(n.setup);
  const lines = [];
  lines.push(`Arrivée le ${formatDay(n.arrival)}${multi ? ` (${n.propertyName})` : ''} : ${who}, séjour jusqu'au ${formatDay(n.departure)} (réservation ${n.bookingId}).`);
  lines.push(`À préparer : ${beds}${n.prepDate !== n.arrival ? `, lits faits dès le ${formatDay(n.prepDate)} (jour du départ précédent)` : ''}.`);
  for (const i of n.items) {
    const left = i.clean - i.need;
    lines.push(`${i.label} : il en faut ${i.need}, il en restera ${stockPhrase(i.clean, i.label, i.reserve)} au placard → ${left < 0 ? `il en manquerait ${-left}` : `on entamerait la réserve (${left} après préparation)`}.`);
  }
  lines.push(`Le linge de ce ramassage doit donc être revenu avant le ${formatDay(n.prepDate)}.`);
  return lines;
}

// --- Stock et dates de retour --------------------------------------------------------

/**
 * Ajoute à chaque ramassage sa date limite de retour, et décrit le stock du jour.
 * Hypothèse : chaque lot revient au plus tard à sa date limite.
 * @param past ramassages passés du lieu { date, items, returnBy } (linge encore à la blanchisserie)
 */
export function returnDeadlines(pickups, stays, past, today, rules, { stock, reserve, keys, labels, returnDays = 0, overrides = {}, outFixes = [] }) {
  // Corrections manuelles du linge sorti, rattachées à un lot (réservation d'ancrage) :
  // elles comptent dans le linge sorti et reviennent propres avec ce lot.
  const extraFor = (ids = []) => {
    const e = zero(keys);
    const set = new Set(ids.map(String));
    for (const f of outFixes) if (set.has(String(f.anchor)) && f.key in e) e[f.key] += Number(f.delta) || 0;
    return e;
  };
  let out = zero(keys);
  for (const s of stays) {
    const inBeds = s.prepDate <= today && s.departure > today;
    const dirtyWaiting = s.departure <= today && pickups.some((p) => p.departures.includes(s));
    if (inBeds || dirtyWaiting) out = plus(keys, out, s.items);
  }
  const returns = [];
  const awaiting = [];
  for (const p of past) {
    // Linge déjà ramassé : revenu (marqué à la main), sinon attendu à la date
    // reportée, à la date limite, au délai convenu ou 7 jours après.
    if (p.returnedAt) continue;
    const expected = p.returnDelayTo ?? p.returnBy ?? (returnDays > 0 ? laundryDaysAfter(p.date, returnDays, rules) : addDays(p.date, 7));
    if (expected >= today) {
      const its = plus(keys, p.items ?? {}, extraFor(p.departures ?? []));
      out = plus(keys, out, its);
      const entry = { ...p, expectedReturn: expected, stockItems: its };
      awaiting.push(entry);
      returns.push({ date: expected, items: its, past: entry });
    }
  }
  for (const p of pickups) out = plus(keys, out, extraFor(p.departures.map((x) => x.id)));
  const preps = stays.filter((s) => s.prepDate > today).sort((x, y) => x.prepDate.localeCompare(y.prepDate));
  const timeline = (extra) => [
    ...extra.map((r) => ({ ...r, kind: 0 })),
    ...preps.map((s) => ({ date: s.prepDate, kind: 1, items: s.items, stay: s })),
  ].sort((x, y) => x.date.localeCompare(y.date) || x.kind - y.kind);

  for (const p of pickups) {
    const o = pickupOverride(p, overrides);
    p.override = o;
    p.computedItems = p.departures.reduce((acc, s) => plus(keys, acc, s.items), zero(keys));
    p.items = o?.items ? Object.fromEntries(keys.map((k) => [k, o.items[k] ?? p.computedItems[k]])) : p.computedItems;
    p.earliestReturn = returnDays > 0 ? laundryDaysAfter(p.date, returnDays, rules) : null;
    let clean = plus(keys, stock, out, -1);
    p.returnBy = null;
    p.returnFor = null;
    p.returnNeed = null;
    p.need = null;
    for (const e of timeline(returns)) {
      if (e.kind === 0) { clean = plus(keys, clean, e.items); continue; }
      const after = plus(keys, clean, e.items, -1);
      const short = keys.filter((k) => after[k] < reserve[k]);
      if (e.date >= p.date && short.length) {
        p.returnNeed = e.date;
        p.returnBy = lastLaundryDayIn(p.date, e.date, rules) ?? e.date;
        p.returnFor = e.stay;
        p.shortItems = short;
        p.need = {
          date: e.date,
          prepDate: e.stay.prepDate,
          arrival: e.stay.arrival,
          departure: e.stay.departure,
          bookingId: e.stay.id,
          propertyName: e.stay.propertyName,
          setup: e.stay.setup,
          pickupPieces: Object.values(p.items).reduce((a, n) => a + n, 0),
          items: short.map((k) => ({ key: k, label: labels?.[k] ?? k, need: e.items[k] ?? 0, clean: clean[k] ?? 0, reserve: reserve[k] ?? 0 })),
        };
        break;
      }
      clean = after;
    }
    if (p.returnBy && (p.returnBy <= p.date || !isLaundryDay(p.returnBy, rules))) {
      const closed = closureIn(p.date, p.returnNeed, rules);
      p.warnings.push(closed
        ? `blanchisserie indisponible${closed.label ? ` (${closed.label})` : ''} : linge propre nécessaire dès le ${formatDay(p.returnNeed)}, retour impossible à temps, puiser dans la réserve ou acheter du linge`
        : `linge propre nécessaire dès le ${formatDay(p.returnNeed)} : retour le jour même du ramassage ou hors jour ouvré, puiser dans la réserve`);
    }
    if (p.returnBy && p.earliestReturn && p.returnBy < p.earliestReturn) {
      p.warnings.push(`délai de retour convenu (${returnDays} j ouvrés) : linge propre nécessaire dès le ${formatDay(p.returnNeed)}, retour possible le ${formatDay(p.earliestReturn)} seulement`);
      p.returnBy = p.earliestReturn;
    }
    p.computedReturnBy = p.returnBy;
    // Date de retour imposée à la main
    const mode = o?.returnMode ?? 'auto';
    if (mode === 'none') {
      p.returnBy = null;
      p.returnFor = null;
    } else if (mode === 'date' && o.returnDate) {
      p.returnBy = o.returnDate;
    } else if (mode === 'days' && o.returnDays > 0) {
      p.returnBy = laundryDaysAfter(p.date, o.returnDays, rules);
    }
    p.returnMode = mode;
    if (mode !== 'auto' && p.computedReturnBy && (!p.returnBy || p.returnBy > p.computedReturnBy)) {
      p.warnings.push(`retour demandé ${p.returnBy ? `le ${formatDay(p.returnBy)}` : 'sans date'} alors que le linge manquerait dès le ${formatDay(p.returnNeed)}`);
    }
    if (mode !== 'auto' && p.returnBy && p.earliestReturn && p.returnBy < p.earliestReturn) {
      p.warnings.push(`retour demandé le ${formatDay(p.returnBy)}, avant le délai convenu (${formatDay(p.earliestReturn)})`);
    }
    p.expectedReturn = p.returnBy ?? p.earliestReturn ?? addDays(p.date, 7);
    p.stockItems = plus(keys, p.items, extraFor(p.departures.map((x) => x.id)));
    returns.push({ date: p.expectedReturn, items: p.stockItems, pickup: p });
  }

  const shortages = new Set();
  let clean = plus(keys, stock, out, -1);
  const projection = [];
  for (const e of timeline(returns)) {
    clean = plus(keys, clean, e.items, e.kind === 0 ? 1 : -1);
    projection.push({ date: e.date, kind: e.kind === 0 ? 'return' : 'prep', items: e.items, stay: e.stay, pickup: e.pickup, past: e.past, clean });
    const neg = keys.filter((k) => clean[k] < 0);
    if (neg.length) shortages.add(`stock insuffisant le ${formatDay(e.date)} : ${neg.map((k) => labels[k]).join(', ')}`);
  }
  return { shortages: [...shortages], stockNow: { total: { ...stock }, out, clean: plus(keys, stock, out, -1), reserve }, projection, awaiting };
}

// --- Plan d'un lieu ----------------------------------------------------------------------

export function pickupFingerprint(p, keys) {
  return [p.date, keys.map((k) => p.items[k] ?? 0).join('.'), p.returnBy ?? '-'].join('|');
}

/**
 * @param site       lieu (config normalisée)
 * @param properties logements actifs du lieu ({ id, name, bedsDouble, bedsSingle, qty })
 * @param items      catalogue d'articles
 * @param announced  ramassages déjà annoncés de ce lieu
 */
export function planSite(bookings, { site, properties, items, today, announced = [], includeTentative = false, calc = DEFAULT_CALC, adjust = {} }) {
  const merges = adjust.merges ?? [];
  const overrides = adjust.overrides ?? {};
  const keys = items.map((i) => i.key);
  const labels = Object.fromEntries(items.map((i) => [i.key, i.label]));
  const rules = { workdays: site.workdays, publicHolidays: site.publicHolidays, noticeDays: site.noticeDays, closures: site.closures ?? [] };
  const stays = siteStays(bookings, properties, items, { includeTentative, calc });
  const pickups = applyDateOverrides(groupPickups(stays, announced, today, rules, site.dirtyMaxDays, merges), overrides, today, rules);
  const reserve = reserveItems(properties, items, site.reserveSets);
  for (const [k, v] of Object.entries(site.reserveOverride ?? {})) if (k in reserve) reserve[k] = v;
  const stock = Object.fromEntries(keys.map((k) => [k, site.stock?.[k] ?? 0]));
  const past = announced.filter((p) => p.date < today);
  const { shortages, stockNow, projection, awaiting } = returnDeadlines(pickups, stays, past, today, rules, {
    stock, reserve, keys, labels, returnDays: site.returnDays ?? 0, overrides,
    outFixes: adjust.outFixes ?? [],
  });
  for (const p of pickups) {
    p.siteId = site.id;
    p.notifyBy = laundryDaysBefore(p.date, site.noticeDays, rules);
    p.fingerprint = pickupFingerprint(p, keys);
    p.anchor = pickupAnchor(p);
    p.skipped = Boolean(p.override?.skip);
    for (const s of p.departures) {
      if (s.setup.assumed) p.warnings.push(`nombre de voyageurs inconnu pour la réservation ${s.id} (${s.propertyName}) : capacité maximale retenue`);
    }
    if (p.returnFor?.setup.assumed) {
      p.warnings.push(`nombre de voyageurs inconnu pour la réservation ${p.returnFor.id} (${p.returnFor.propertyName}) : capacité maximale retenue`);
    }
  }
  // Lots déjà ramassés : revenus (marqués ou acceptés d'office à la date prévue), attendus ou reportés
  const returnDays = site.returnDays ?? 0;
  const history = past.map((e) => {
    const expected = e.returnDelayTo ?? e.returnBy ?? (returnDays > 0 ? laundryDaysAfter(e.date, returnDays, rules) : addDays(e.date, 7));
    const status = e.returnedAt ? 'received' : expected < today ? 'auto' : e.returnDelayTo ? 'delayed' : 'awaiting';
    const staysOf = e.stays ?? (e.departures ?? []).map((id) => stays.find((s) => s.id === id) ?? { id });
    return { ...e, expectedReturn: expected, status, receivedOn: e.returnedAt ?? (status === 'auto' ? expected : null), stays: staysOf };
  }).sort((x, y) => y.date.localeCompare(x.date));
  return { site, rules, pickups, shortages, stockNow, stays, projection, keys, awaiting, history };
}

/** Ramassages à annoncer aujourd'hui : préavis atteint, pas encore passés. */
export function duePickups(pickups, today) {
  return pickups.filter((p) => p.date >= today && p.notifyBy <= today);
}

// --- Messages ----------------------------------------------------------------------------

function departureList(departures, multi) {
  const parts = departures.map((s) => `${formatDay(s.departure)}${multi ? ` (${s.propertyName})` : ''}`);
  const uniq = [...new Set(parts)];
  return uniq.length > 1 ? `${uniq.slice(0, -1).join(', ')} et ${uniq.at(-1)}` : uniq[0];
}

/** Remplace les variables {nom} d'un modèle ; une variable inconnue reste telle quelle. */
export function fillTemplate(tpl, vars) {
  return String(tpl ?? '').replace(/\{([a-z_]+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

/** Variables disponibles dans les modèles de mail (pour l'aide de l'interface). */
export const TEMPLATE_VARS = {
  lieu: 'nom du lieu',
  date: 'date du ramassage',
  departs: 'dates des départs (et logements)',
  linge: 'linge à récupérer, sur une ligne',
  linge_liste: 'linge à récupérer, une ligne par article',
  pieces: 'nombre total de pièces (estimation)',
  retour: 'phrase complète sur le retour du linge propre',
  retour_court: '« avant le … » ou « sans urgence »',
  retour_date: 'date limite de retour (ou « sans date »)',
  date_courte: 'date du ramassage abrégée (lun. 14/12), pratique en SMS',
  retour_date_courte: 'date limite abrégée (ou « sans date »)',
};

/** Variables propres au SMS. */
export const SMS_VARS = { ramassages: 'les lignes de chaque ramassage (modèle « ligne par ramassage »)' };

const DOW_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const shortDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${DOW_SHORT[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`; };

/** Longueur d'un SMS : caractères, encodage (GSM 7 bits ou Unicode) et nombre de SMS facturés. */
export function smsLength(text) {
  const GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
  const EXT = '^{}\\[~]|€';
  let units = 0;
  let unicode = false;
  for (const ch of text) {
    if (GSM.includes(ch)) units += 1;
    else if (EXT.includes(ch)) units += 2;
    else { unicode = true; break; }
  }
  const chars = [...text].length;
  if (unicode) return { chars, unicode: true, parts: chars <= 70 ? 1 : Math.ceil(chars / 67) };
  return { chars: units, unicode: false, parts: units <= 160 ? 1 : Math.ceil(units / 153) };
}

function pickupVars(p, { site, items, multi }) {
  const lines = itemLines(p.items, items);
  let retour;
  if (p.returnBy && p.returnMode === 'auto' && p.returnFor) {
    retour = `Retour du linge propre : au plus tard le ${formatDay(p.returnBy)} au matin (arrivée de ${p.returnFor.setup.guests} pers.${multi ? `, ${p.returnFor.propertyName}` : ''}).`;
  } else if (p.returnBy) {
    retour = `Retour du linge propre : au plus tard le ${formatDay(p.returnBy)} au matin.`;
  } else if (p.returnMode === 'none') {
    retour = 'Retour du linge propre : pas de date imposée.';
  } else {
    retour = 'Retour du linge propre : sans urgence, notre stock couvre les arrivées connues à ce jour.';
  }
  return {
    lieu: site.name,
    date: formatDay(p.date),
    departs: departureList(p.departures, multi),
    linge: lines.join(' ; '),
    linge_liste: lines.map((l) => `- ${l}`).join('\n'),
    pieces: total(p.items),
    retour,
    retour_court: p.returnBy ? `avant le ${formatDay(p.returnBy)}` : 'sans urgence',
    retour_date: p.returnBy ? formatDay(p.returnBy) : 'sans date',
    date_courte: shortDate(p.date),
    retour_date_courte: p.returnBy ? shortDate(p.returnBy) : 'sans date',
  };
}

function textToHtml(text) {
  return text.split(/\n{2,}/).map((para) => `<p>${esc(para).replace(/\n/g, '<br>')}</p>`).join('');
}

/**
 * Mail (texte + HTML) et SMS pour une liste de ramassages d'un même lieu,
 * selon le modèle du lieu (format complet ou court) et les ajustements de
 * chaque ramassage (texte remplacé, note ajoutée).
 * @param opts { site, items, multi, correction }
 */
export function renderPickups(pickups, { site, items, multi = false, correction = false }) {
  const { greeting, signature } = site.laundry;
  const mail = { ...DEFAULT_MAIL, ...(site.mail ?? {}) };
  const blockTpl = mail.block || DEFAULT_BLOCKS[mail.format] || DEFAULT_BLOCKS.full;
  const blocks = [];
  const sms = [];
  for (const p of pickups) {
    const vars = pickupVars(p, { site, items, multi });
    const o = p.override;
    let block = fillTemplate(o?.mailText || blockTpl, vars);
    if (o?.mailNote) block += `\n${fillTemplate(o.mailNote, vars)}`;
    blocks.push(block);
    sms.push(fillTemplate(mail.smsBlock || DEFAULT_MAIL.smsBlock, vars));
  }
  const vars0 = pickupVars(pickups[0], { site, items, multi });
  const parts = [
    greeting,
    correction ? 'Ce message annule et remplace le précédent.' : null,
    mail.intro ? fillTemplate(mail.intro, vars0) : null,
    ...blocks,
    `${fillTemplate(mail.outro, vars0)}${signature ? `\n${signature}` : ''}`.trim(),
  ].filter(Boolean);
  const text = parts.join('\n\n');
  return {
    subject: `${correction ? 'CORRECTIF – ' : ''}${fillTemplate(mail.subject, vars0)}`,
    text,
    html: textToHtml(text),
    sms: `${correction ? 'CORRECTIF ' : ''}${fillTemplate(mail.sms || DEFAULT_MAIL.sms, { ...vars0, ramassages: sms.join(' ') })}`.trim(),
  };
}

export function renderPickupCancellation(dates, { site }) {
  const { greeting, signature } = site.laundry;
  const lines = dates.map((d) => `Le ramassage du ${formatDay(d)} est annulé (réservation annulée).`);
  return {
    subject: `ANNULATION – ${site.name} – linge : ramassage du ${formatDay(dates[0])}`,
    text: `${greeting}\n\n${lines.join('\n')}\n\nMerci,${signature ? `\n${signature}` : ''}`,
    html: `<p>${esc(greeting)}</p><p>${lines.map(esc).join('<br>')}</p><p>Merci,${signature ? `<br>${esc(signature)}` : ''}</p>`,
    sms: dates.map((d) => fillTemplate(({ ...DEFAULT_MAIL, ...(site.mail ?? {}) }).smsCancel || DEFAULT_MAIL.smsCancel, { lieu: site.name, date: formatDay(d), date_courte: shortDate(d) })).join(' '),
  };
}

// --- Chronologie -------------------------------------------------------------------------

/**
 * Vue jour par jour d'un lieu : réservations, linge sorti du stock pour
 * préparer les lits, ramassages, retours attendus, stock propre projeté en fin
 * de journée et alertes.
 * @param plan  résultat de planSite
 * @param days  nombre de jours à partir d'aujourd'hui
 */
export function dailyProjection(plan, today, days, labels = {}) {
  const { stays, pickups, projection, stockNow, keys } = plan;
  const reserve = stockNow.reserve;
  let clean = { ...stockNow.clean };
  let i = 0;
  const events = [...projection].sort((x, y) => x.date.localeCompare(y.date));
  while (i < events.length && events[i].date < today) { clean = events[i].clean; i += 1; }
  const out = [];
  let prevNeg = new Set();
  let prevLow = new Set();
  for (let n = 0; n < days; n += 1) {
    const date = addDays(today, n);
    const dayEvents = [];
    while (i < events.length && events[i].date === date) { dayEvents.push(events[i]); clean = events[i].clean; i += 1; }
    const sum = (list) => list.reduce((acc, e) => plus(keys, acc, e.items), zero(keys));
    const preps = dayEvents.filter((e) => e.kind === 'prep');
    const returns = dayEvents.filter((e) => e.kind === 'return');
    const alerts = [];
    // Alerte le jour où un article passe sous la réserve ou manque (pas les jours suivants)
    const negAll = keys.filter((k) => clean[k] < 0);
    const lowAll = keys.filter((k) => clean[k] >= 0 && clean[k] < (reserve[k] ?? 0));
    const neg = negAll.filter((k) => !prevNeg.has(k));
    const low = lowAll.filter((k) => !prevLow.has(k) && !prevNeg.has(k));
    prevNeg = new Set(negAll);
    prevLow = new Set(lowAll);
    if (neg.length) alerts.push({ level: 'bad', text: `stock insuffisant : ${neg.map((k) => labels[k] ?? k).join(', ')}` });
    if (low.length) alerts.push({ level: 'warn', text: `passe sous la réserve : ${low.map((k) => labels[k] ?? k).join(', ')}` });
    const dayPickups = pickups.filter((p) => p.date === date);
    for (const p of dayPickups) for (const w of p.warnings) alerts.push({ level: 'bad', text: w, pickup: true });
    out.push({
      date,
      arrivals: stays.filter((s) => s.arrival === date),
      departures: stays.filter((s) => s.departure === date),
      preps: preps.map((e) => e.stay),
      prepItems: sum(preps),
      pickups: dayPickups,
      returns: returns.map((e) => e.pickup ?? e.past),
      returnItems: sum(returns),
      deadlines: pickups.filter((p) => p.returnBy === date),
      announces: pickups.filter((p) => !p.announced && !p.skipped && p.departures.length && p.notifyBy === date),
      clean: { ...clean },
      alerts,
    });
  }
  return out;
}
