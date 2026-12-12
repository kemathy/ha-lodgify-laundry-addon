import { describe, expect, it } from 'vitest';
import {
  arrivalPhrase, assignRotations, computeRotations, groupByStaff, maskPhone, normalizeCleaning, normalizeStaff,
  normalizeUnavail, normPhone, normTime, reminderHash, smsFor, toSmsAscii,
} from '../src/cleaning.js';
import { smsLength } from '../src/planning.js';

// Données fictives uniquement (numéros de la plage réservée à la fiction)
const setup = (guests, doubles, singles) => ({ guests, adults: guests, children: 0, infants: 0, doubles, singles, sofa: 0, assumed: false });
const stay = (id, propertyId, arrival, departure, s = setup(2, 1, 0)) => ({ id: String(id), propertyId, propertyName: propertyId === 'p1' ? 'Gîte des Pins' : 'Studio Test', arrival, departure, setup: s, guests: s.guests });
const plans = [{
  site: { id: 'pins', name: 'Lieu Test' },
  stays: [
    stay(1, 'p1', '2027-01-08', '2027-01-10'),
    stay(2, 'p1', '2027-01-10', '2027-01-12', setup(4, 2, 1)), // arrivée le jour du départ 1
    stay(3, 'p1', '2027-01-20', '2027-01-23'),
    stay(4, 'p2', '2027-01-09', '2027-01-12', setup(1, 0, 1)),
  ],
}];
const cleaning = normalizeCleaning({ managerPhone: '06 39 98 00 01', sender: 'GiteTest', labels: { p1: 'Pins' } }, [{ id: 'pins' }], { p1: {}, p2: {} });
const staff = normalizeStaff([
  { id: 'a', name: 'Alice Fictive', phone: '+33639980011', sites: { pins: { role: 'holder' } } },
  { id: 'b', name: 'Bruno Fictif', phone: '+33639980012', sites: { pins: { role: 'backup', order: 2 } } },
  { id: 'c', name: 'Chloé Fictive', phone: '+33639980013', sites: { pins: { role: 'backup', order: 1 } } },
]);
const rots = () => computeRotations(plans, { today: '2027-01-09', horizonDays: 365, cleaning });

describe('formats', () => {
  it('normalise heures et numéros, masque les numéros', () => {
    expect(normTime('10:30')).toBe('10h30');
    expect(normTime('9h')).toBe('9h');
    expect(normTime('25h')).toBe('');
    expect(normPhone('06 39 98 00 01')).toBe('+33639980001');
    expect(normPhone('0033639980001')).toBe('+33639980001');
    expect(normPhone('123')).toBe('');
    // Copier-coller iOS : marques invisibles, espaces insécables, tirets insécables, (0)
    expect(normPhone('\u202a+33 6 39 98 00 01\u202c')).toBe('+33639980001');
    expect(normPhone('06\u00a039\u00a098\u00a000\u00a001')).toBe('+33639980001');
    expect(normPhone('06\u201139\u201198\u201100\u201101')).toBe('+33639980001');
    expect(normPhone('+33 (0)6 39 98 00 01')).toBe('+33639980001');
    expect(maskPhone('+33639980012')).toBe('+33 6 •• •• •• 12');
  });

  it('retire accents et caractères hors alphabet SMS', () => {
    expect(toSmsAscii('Ménage au gîte « côté mer » – 2 lits')).toBe('Menage au gite "cote mer" - 2 lits');
  });
});

describe('rotations', () => {
  it('un départ par logement, avec l’arrivée suivante et les lits à préparer', () => {
    const r = rots();
    expect(r.map((x) => x.key)).toEqual(['1:2027-01-10', '2:2027-01-12', '4:2027-01-12', '3:2027-01-23']);
    const first = r[0];
    expect(first).toMatchObject({ label: 'Pins', departTime: '11h', priority: true });
    expect(first.next).toMatchObject({ arrival: '2027-01-10', sameDay: true, guests: 4, arriveTime: '16h' });
    expect(arrivalPhrase(first)).toBe(' Arrivee 16h (4 pers., 2 lits doubles + 1 simple).');
    expect(arrivalPhrase(r[1])).toBe(' Prochaine arrivee le 20/01 (2 pers., 1 lit double).');
    expect(arrivalPhrase(r[2])).toBe(' Pas d\'arrivee prevue.');
    expect(r[2].label).toBe('Studio Test'); // pas de libellé court : nom du logement
  });

  it('ignore les départs passés et au-delà de l’horizon', () => {
    expect(computeRotations(plans, { today: '2027-01-13', horizonDays: 5, cleaning }).map((x) => x.key)).toEqual([]);
    expect(computeRotations(plans, { today: '2027-01-13', horizonDays: 30, cleaning }).map((x) => x.key)).toEqual(['3:2027-01-23']);
  });
});

describe('affectation', () => {
  it('titulaire, puis remplaçant par priorité, sinon non couverte', () => {
    const unavail = normalizeUnavail([{ staffId: 'a', from: '2027-01-12', to: '2027-01-12' }]);
    const r = assignRotations(rots(), { staff, unavail });
    expect(r[0]).toMatchObject({ staffId: 'a', origin: 'auto', covered: true });
    expect(r[1]).toMatchObject({ staffId: 'c', backup: true }); // remplaçante n° 1
    const all = normalizeUnavail([{ staffId: 'a', from: '2027-01-23', to: '2027-01-23' }, { staffId: 'b', from: '2027-01-01', to: '2027-01-31' }, { staffId: 'c', from: '2027-01-20', to: '2027-01-25' }]);
    expect(assignRotations(rots(), { staff, unavail: all })[3]).toMatchObject({ staffId: null, covered: false });
  });

  it('date et heure changées à la main : la date calculée est gardée', () => {
    const r = assignRotations(rots(), { staff, unavail: [], manual: { '1:2027-01-10': { date: '2027-01-11', time: '14h' } } });
    const m = r.find((x) => x.key === '1:2027-01-10');
    expect(m).toMatchObject({ date: '2027-01-11', originalDate: '2027-01-10', dateForced: true, departTime: '14h', timeForced: true, origin: 'auto' });
    expect(r.map((x) => x.date)).toEqual([...r.map((x) => x.date)].sort());
  });

  it('un intervenant inactif n’est pas appelé', () => {
    const r = assignRotations(rots(), { staff: staff.map((s) => (s.id === 'a' ? { ...s, active: false } : s)), unavail: [] });
    expect(r[0].staffId).toBe('c');
  });

  it('une affectation manuelle n’est jamais écrasée, même si la personne est absente', () => {
    const unavail = normalizeUnavail([{ staffId: 'b', from: '2027-01-10', to: '2027-01-10' }]);
    const r = assignRotations(rots(), { staff, unavail, manual: { '1:2027-01-10': { staffId: 'b' } } });
    expect(r[0]).toMatchObject({ staffId: 'b', origin: 'manual' });
    expect(r[0].warning).toMatch(/indisponible/);
    const none = assignRotations(rots(), { staff, unavail: [], manual: { '1:2027-01-10': { staffId: '' } } });
    expect(none[0]).toMatchObject({ staffId: null, origin: 'manual', covered: false });
  });
});

describe('SMS', () => {
  const assigned = assignRotations(rots(), { staff, unavail: [] });

  it('un SMS par intervenant et par jour, rotations regroupées', () => {
    const g = groupByStaff(assigned, '2027-01-12');
    expect([...g.keys()]).toEqual(['a']);
    const text = smsFor(g.get('a'), { cleaning, today: '2027-01-11', staffName: 'Alice Fictive' });
    expect(text).toBe('Rappel menage demain 12/01 : Pins - depart 11h. Prochaine arrivee le 20/01 (2 pers., 1 lit double). / Studio Test - depart 11h. Pas d\'arrivee prevue. Questions : 06 39 98 00 01');
    expect(smsLength(text).unicode).toBe(false);
  });

  it('rappel du jour, changement et annulation', () => {
    const g = groupByStaff(assigned, '2027-01-10');
    expect(smsFor(g.get('a'), { cleaning, today: '2027-01-10' })).toMatch(/^Rappel menage aujourd'hui 10\/01 : Pins - depart 11h\. Arrivee 16h/);
    expect(smsFor(g.get('a'), { cleaning, today: '2027-01-09', kind: 'change' })).toMatch(/^Changement menage demain 10\/01/);
    expect(smsFor([], { cleaning, today: '2027-01-09', kind: 'cancel', labels: { date: '2027-01-10', logements: ['Pins'] } }))
      .toBe('Annulation : menage du 10/01 annule (Pins). Questions : 06 39 98 00 01');
  });

  it('l’empreinte change si une rotation du jour change', () => {
    const g = groupByStaff(assigned, '2027-01-12').get('a');
    const h = reminderHash(g);
    expect(reminderHash([...g])).toBe(h);
    expect(reminderHash([{ ...g[0], departTime: '10h', label: 'Autre' }, g[1]])).toBe(h); // réglages : pas de nouvel SMS
    expect(reminderHash([{ ...g[0], next: { ...g[0].next, guests: 9 } }, g[1]])).not.toBe(h);
    expect(reminderHash([g[0]])).not.toBe(h);
  });
});
