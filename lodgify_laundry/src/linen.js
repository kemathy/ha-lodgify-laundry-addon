// Calcul des lots de blanchisserie à partir des réservations Lodgify.
// Module pur (aucun appel réseau) : tout se teste sans réseau.
//
// Les dates sont manipulées en chaînes « AAAA-MM-JJ » (dates calendaires),
// jamais en heures : on évite ainsi tout piège de fuseau horaire.

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet',
  'août', 'septembre', 'octobre', 'novembre', 'décembre'];

// --- Dates --------------------------------------------------------------------

export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = dimanche … 6 = samedi */
export function weekday(day) {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** Date du jour dans un fuseau donné (AAAA-MM-JJ). */
export function todayIn(tz, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now);
}

/** Heure (0-23) dans un fuseau donné. */
export function hourIn(tz, now = new Date()) {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now);
  return Number(h);
}

/** « samedi 5 décembre » */
export function formatDay(day) {
  const d = new Date(`${day}T00:00:00Z`);
  return `${JOURS[d.getUTCDay()]} ${d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

/** Dimanche de Pâques (algorithme de Meeus / Butcher). */
export function easter(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad(month)}-${pad(day)}`;
}

const holidayCache = new Map();

/** Les 11 jours fériés de France métropolitaine (hors Alsace-Moselle). */
export function frenchHolidays(year) {
  if (!holidayCache.has(year)) {
    const p = easter(year);
    holidayCache.set(year, new Set([
      `${year}-01-01`,
      addDays(p, 1), // lundi de Pâques
      `${year}-05-01`,
      `${year}-05-08`,
      addDays(p, 39), // Ascension
      addDays(p, 50), // lundi de Pentecôte
      `${year}-07-14`,
      `${year}-08-15`,
      `${year}-11-01`,
      `${year}-11-11`,
      `${year}-12-25`,
    ]));
  }
  return holidayCache.get(year);
}

// --- Règles ---------------------------------------------------------------------

export const DEFAULT_RULES = Object.freeze({
  workdays: [1, 2, 3, 4, 5], // lundi → vendredi
  publicHolidays: true,
  noticeDays: 2,
  bedsDouble: 2,
  bedsSingle: 4,
  bathMats: 1,
});

function int(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Règles à partir de variables d'environnement (ancien format, gardé pour les tests). */
export function rulesFromEnv(env = {}) {
  const workdays = String(env.LAUNDRY_WORKDAYS ?? '')
    .split(',')
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => n >= 0 && n <= 6);
  return {
    workdays: workdays.length ? workdays : DEFAULT_RULES.workdays,
    publicHolidays: String(env.PUBLIC_HOLIDAYS ?? 'true') !== 'false',
    noticeDays: int(env.NOTICE_DAYS, DEFAULT_RULES.noticeDays),
    bedsDouble: int(env.BEDS_DOUBLE, DEFAULT_RULES.bedsDouble),
    bedsSingle: int(env.BEDS_SINGLE, DEFAULT_RULES.bedsSingle),
    bathMats: int(env.BATH_MATS, DEFAULT_RULES.bathMats),
  };
}

/** Période d'indisponibilité de la blanchisserie qui couvre ce jour, s'il y en a une. */
export function closureOn(day, rules) {
  return (rules.closures ?? []).find((c) => day >= c.from && day <= c.to) ?? null;
}

export function isLaundryDay(day, rules) {
  if (!rules.workdays.includes(weekday(day))) return false;
  if (closureOn(day, rules)) return false;
  if (rules.publicHolidays && frenchHolidays(Number(day.slice(0, 4))).has(day)) return false;
  return true;
}

/** Le jour lui-même s'il est ouvré, sinon le suivant. */
export function nextLaundryDay(day, rules) {
  let d = day;
  for (let i = 0; i < 400; i += 1) {
    if (isLaundryDay(d, rules)) return d;
    d = addDays(d, 1);
  }
  return day;
}

/** Recule de `count` jours ouvrés (le jour de départ n'est pas compté). */
export function laundryDaysBefore(day, count, rules) {
  let d = day;
  let remaining = Math.max(count, 0);
  for (let guard = 0; remaining > 0 && guard < 400; guard += 1) {
    d = addDays(d, -1);
    if (isLaundryDay(d, rules)) remaining -= 1;
  }
  return d;
}

/** Avance de `count` jours ouvrés (le jour de départ n'est pas compté). */
export function laundryDaysAfter(day, count, rules) {
  let d = day;
  let remaining = Math.max(count, 0);
  for (let guard = 0; remaining > 0 && guard < 400; guard += 1) {
    d = addDays(d, 1);
    if (isLaundryDay(d, rules)) remaining -= 1;
  }
  return d;
}

// --- Réservations -----------------------------------------------------------------

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function breakdownOf(g) {
  if (!g || typeof g !== 'object') return null;
  const a = num(g.adults);
  const c = num(g.children);
  const i = num(g.infants);
  return a + c + i > 0 ? { adults: a, children: c, infants: i } : null;
}

/**
 * Voyageurs d'une réservation : `guest_breakdown` en priorité. Le champ
 * `people` est déprécié par Lodgify et ne compte que les adultes : il ne sert
 * qu'en dernier recours.
 */
export function guestBreakdown(raw) {
  for (const key of ['total_guest_breakdown', 'guest_breakdown']) {
    const found = breakdownOf(raw?.[key]);
    if (found) return found;
  }
  let adults = 0;
  let children = 0;
  let infants = 0;
  let legacy = 0;
  for (const room of raw?.rooms ?? []) {
    const found = breakdownOf(room?.guest_breakdown);
    if (found) {
      adults += found.adults;
      children += found.children;
      infants += found.infants;
    } else {
      legacy += num(room?.people);
    }
  }
  if (adults + children + infants) return { adults: adults + legacy, children, infants };
  if (legacy) return { adults: legacy, children: 0, infants: 0 };
  return { adults: num(raw?.people), children: 0, infants: 0 };
}

const day10 = (s) => (typeof s === 'string' ? s.slice(0, 10) : '');

/** Normalise une réservation Lodgify v2. Renvoie null si inexploitable. */
export function normalizeBooking(raw) {
  const id = raw?.id ?? raw?.Id;
  const arrival = day10(raw?.arrival ?? raw?.date_arrival);
  const departure = day10(raw?.departure ?? raw?.date_departure);
  if (id == null || !arrival || !departure) return null;
  return {
    id: String(id),
    propertyId: String(raw.property_id ?? raw.propertyId ?? ''),
    propertyName: raw.property_name ?? raw.propertyName ?? '',
    arrival,
    departure,
    status: String(raw.status ?? '').toLowerCase(),
    canceled: Boolean(raw.canceled_at),
    guestName: String(raw.guest?.name ?? raw.guest_name ?? '').trim(),
    ...guestBreakdown(raw),
  };
}

// --- Kits ---------------------------------------------------------------------------

/** Règles de répartition par défaut (modifiables dans la page Calculs). */
export const DEFAULT_CALC = {
  pairAdults: true, // adultes par deux dans les lits doubles
  smallGroupOneDouble: true, // 1 ou 2 personnes : un seul lit double
  fillOrder: 'singles', // après les couples : 'singles' (simples puis doubles libres) ou 'doubles'
  infants: 'ignore', // bébés : 'ignore', 'towels' (serviettes seulement) ou 'bed' (comptés comme enfants)
  mixedSharing: true, // un adulte et un enfant peuvent partager un lit double
  soloAdultDouble: false, // un adulte seul dort en priorité dans un lit double libre
  childrenSingles: true, // les enfants dorment en priorité dans les lits simples
  unknownGuests: 0, // voyageurs inconnus : 0 = capacité du logement, sinon N adultes
};

/**
 * Répartition dans les lits : [doubles, simples, canapé].
 * Par défaut : adultes par deux dans les doubles ; enfants et adulte seul dans les simples ;
 * surplus vers les doubles libres puis le canapé. 1 ou 2 personnes : un double.
 */
export function bedAllocation(adults, children, bedsDouble, bedsSingle, calc = DEFAULT_CALC) {
  const c = { ...DEFAULT_CALC, ...calc };
  const people = adults + children;
  if (people === 0) return [0, 0, 0];
  const sameKind = adults === 0 || children === 0;
  if (people <= 2 && bedsDouble && c.smallGroupOneDouble && (c.mixedSharing || sameKind || people === 1)) return [1, 0, 0];
  let a = adults;
  let k = children;
  let freeD = bedsDouble;
  let freeS = bedsSingle;
  let doubles = 0;
  let singles = 0;
  const takeD = (n) => { doubles += n; freeD -= n; return n; };
  const takeS = (n) => { singles += n; freeS -= n; return n; };
  // 1. Couples d'adultes dans les doubles
  if (c.pairAdults) a -= 2 * takeD(Math.min(freeD, Math.floor(a / 2)));
  // 2. Adulte seul : un double libre en priorité
  if (c.soloAdultDouble) a -= takeD(Math.min(freeD, a));
  // 3. Enfants : les simples en priorité
  if (c.childrenSingles) k -= takeS(Math.min(freeS, k));
  // 4. Reste : selon l'ordre de remplissage, avec ou sans partage adulte/enfant
  if (c.mixedSharing) {
    let rest = a + k;
    const toSingles = () => { rest -= takeS(Math.min(freeS, rest)); };
    const toDoubles = () => { rest = Math.max(0, rest - 2 * takeD(Math.min(freeD, Math.ceil(rest / 2)))); };
    if (c.fillOrder === 'doubles') { toDoubles(); toSingles(); } else { toSingles(); toDoubles(); }
    return [doubles, singles, rest > 0 ? 1 : 0];
  }
  // Adultes et enfants ne partagent pas un lit : un double accueille deux adultes ou deux enfants
  const toSingles = () => {
    a -= takeS(Math.min(freeS, a));
    k -= takeS(Math.min(freeS, k));
  };
  const toDoubles = () => {
    a = Math.max(0, a - 2 * takeD(Math.min(freeD, Math.ceil(a / 2))));
    k = Math.max(0, k - 2 * takeD(Math.min(freeD, Math.ceil(k / 2))));
  };
  if (c.fillOrder === 'doubles') { toDoubles(); toSingles(); } else { toSingles(); toDoubles(); }
  return [doubles, singles, a + k > 0 ? 1 : 0];
}

export function computeKits(booking, rules) {
  if (!booking) return null;
  let { adults, children } = booking;
  let assumed = false;
  let doubles;
  let singles;
  let sofa;
  if (adults + children === 0) {
    assumed = true;
    adults = 2 * rules.bedsDouble + rules.bedsSingle;
    children = 0;
    [doubles, singles, sofa] = [rules.bedsDouble, rules.bedsSingle, 0];
  } else {
    [doubles, singles, sofa] = bedAllocation(adults, children, rules.bedsDouble, rules.bedsSingle);
  }
  const guests = adults + children;
  const kits = {
    guests,
    adults,
    children,
    infants: assumed ? 0 : booking.infants,
    assumed,
    double: doubles,
    single: singles,
    sofa,
    towelsLarge: guests,
    towelsSmall: guests,
    bathMats: rules.bathMats,
  };
  kits.lines = kitLines(kits);
  kits.summary = kitSummary(kits);
  return kits;
}

function kitLines(k) {
  const out = [];
  if (k.double) out.push(`${k.double} kit(s) lit double (parure + drap housse + taie de traversin)`);
  if (k.single) out.push(`${k.single} kit(s) lit simple (parure + drap housse)`);
  if (k.sofa) out.push('1 parure pour le canapé convertible');
  out.push(`${k.towelsLarge} grande(s) et ${k.towelsSmall} petite(s) serviette(s)`);
  if (k.bathMats) out.push(`${k.bathMats} tapis de bain`);
  return out;
}

function kitSummary(k) {
  const parts = [`${k.double} double`, `${k.single} simple`];
  if (k.sofa) parts.push('canapé');
  parts.push(`${k.towelsLarge}+${k.towelsSmall} serv.`);
  if (k.bathMats) parts.push(`${k.bathMats} tapis`);
  return parts.join(', ');
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export { esc };
