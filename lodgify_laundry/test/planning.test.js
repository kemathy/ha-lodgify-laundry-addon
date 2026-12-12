import { describe, expect, it } from 'vitest';
import { DEFAULT_ITEMS } from '../src/config.js';
import { normalizeBooking } from '../src/linen.js';
import { bedCapacity, dailyProjection, duePickups, pluralLabel, stockPhrase, isNeedWarning, itemLines, needLines, planSite, renderPickupCancellation, renderPickups, reserveItems, smsLength, stayItems, staySetup } from '../src/planning.js';
import { property, site } from './fixtures.js';
import { raw } from './helpers.js';

const TODAY = '2026-12-03'; // jeudi
const ITEMS = DEFAULT_ITEMS;
const P10 = property('10');

const plan = (bookings, extra = {}) => planSite(bookings.map(normalizeBooking), {
  site: site(), properties: [P10], items: ITEMS, today: TODAY, ...extra,
});

// A part vendredi, B dimanche, C dimanche suivant, D arrive le 18
const A = raw(1, '2026-11-30', '2026-12-04', { adults: 4 });
const B = raw(2, '2026-12-04', '2026-12-06', { adults: 2, children: 2 });
const C = raw(3, '2026-12-11', '2026-12-13', { adults: 6 });
const D = raw(4, '2026-12-18', '2026-12-20', { adults: 2 });

describe('articles', () => {
  it('calcule la réserve au plus grand logement du lieu', () => {
    const small = property('11', { bedsDouble: 1, bedsSingle: 0 });
    expect(reserveItems([P10, small], ITEMS, 1)).toMatchObject({ parure160: 2, parure90: 4, grande: 8, main: 2, tapis: 1, torchon: 3 });
  });

  it('gère les règles par lit et les quantités propres au logement', () => {
    const items = [...ITEMS, { key: 'alese', label: 'Alèse', basis: 'bed', qty: 1 }];
    const p = property('10', { qty: { main: 4 } });
    const r = planSite([normalizeBooking(raw(1, '2026-12-01', '2026-12-04', { adults: 2, children: 2 }))], {
      site: site(), properties: [p], items, today: TODAY,
    });
    expect(r.pickups[0].items).toMatchObject({ alese: 3, main: 4, parure160: 1, parure90: 2 });
  });
});

describe('règles de calcul', () => {
  const bb = { adults: 2, children: 0, infants: 1 };
  it('ignore les bébés par défaut, ou leur donne des serviettes, ou un lit', () => {
    expect(staySetup(bb, P10)).toMatchObject({ guests: 2, towelGuests: 2, doubles: 1, singles: 0 });
    expect(staySetup(bb, P10, { infants: 'towels' })).toMatchObject({ guests: 2, towelGuests: 3, doubles: 1, singles: 0 });
    expect(staySetup(bb, P10, { infants: 'bed' })).toMatchObject({ guests: 3, doubles: 1, singles: 1 });
    expect(stayItems(staySetup(bb, P10, { infants: 'towels' }), P10, ITEMS).grande).toBe(3);
  });
  it('voyageurs inconnus : logement plein, ou un nombre fixé', () => {
    expect(staySetup({ adults: 0, children: 0 }, P10)).toMatchObject({ assumed: true, doubles: 2, singles: 4 });
    expect(staySetup({ adults: 0, children: 0 }, P10, { unknownGuests: 4 })).toMatchObject({ assumed: true, guests: 4, doubles: 2, singles: 0 });
  });
  it('compte le linge du canapé-lit', () => {
    const items = [...ITEMS, { key: 'canape', label: 'Parure canapé', basis: 'sofa', qty: 1 }];
    expect(stayItems(staySetup({ adults: 9, children: 0 }, P10), P10, items).canape).toBe(1);
  });
  it('garde la réserve à pleine capacité quel que soit le réglage des inconnus', () => {
    expect(reserveItems([P10], ITEMS, 1).parure90).toBe(4);
  });
});

describe('regroupement', () => {
  it('regroupe vendredi et dimanche en un ramassage le lundi', () => {
    const { pickups } = plan([A, B, C]);
    expect(pickups.map((p) => p.date)).toEqual(['2026-12-07', '2026-12-14']);
    expect(pickups[0].departures.map((s) => s.id)).toEqual(['1', '2']);
    expect(pickups[0].items).toMatchObject({ parure160: 3, parure90: 2, grande: 8, main: 4, tapis: 2, torchon: 6 });
    expect(pickups[0].notifyBy).toBe('2026-12-03');
  });

  it('ne laisse jamais le linge sale plus de 3 jours', () => {
    const { pickups } = plan([raw(5, '2026-12-08', '2026-12-09'), raw(6, '2026-12-09', '2026-12-13')]);
    expect(pickups.map((p) => p.date)).toEqual(['2026-12-09', '2026-12-14']);
  });

  it('regroupe les départs de plusieurs logements du même lieu', () => {
    const P11 = property('11', { name: 'Studio', bedsDouble: 1, bedsSingle: 0 });
    const r = planSite([A, raw(9, '2026-12-02', '2026-12-05', { adults: 2, property: 11 })].map(normalizeBooking), {
      site: site(), properties: [P10, P11], items: ITEMS, today: TODAY,
    });
    expect(r.pickups).toHaveLength(1);
    expect(r.pickups[0].date).toBe('2026-12-07');
    expect(r.pickups[0].departures.map((s) => s.propertyName)).toEqual(['Gîte Test', 'Studio']);
    const msg = renderPickups(r.pickups, { site: site(), items: ITEMS, multi: true });
    expect(msg.text).toContain('vendredi 4 décembre (Gîte Test) et samedi 5 décembre (Studio)');
  });

  it('ignore les logements hors du lieu', () => {
    const { pickups } = plan([raw(9, '2026-12-02', '2026-12-05', { property: 99 })]);
    expect(pickups).toEqual([]);
  });

  it('garde un ramassage annoncé et y range un nouveau départ', () => {
    const { pickups } = plan([A, B], { announced: [{ date: '2026-12-07', departures: ['1'], items: {} }] });
    expect(pickups).toHaveLength(1);
    expect(pickups[0].announced).toBe(true);
    expect(pickups[0].departures.map((s) => s.id)).toEqual(['1', '2']);
  });

  it('ne reprend pas un départ déjà ramassé', () => {
    const { pickups } = plan([raw(9, '2026-11-25', '2026-12-01')], { announced: [{ date: '2026-12-01', departures: ['9'], items: {}, returnBy: '2026-12-02' }] });
    expect(pickups).toEqual([]);
  });
});

describe('stock et retours', () => {
  it('sans urgence quand le stock couvre les arrivées connues', () => {
    expect(plan([A, B, C]).pickups[0].returnBy).toBeNull();
  });

  it('fixe la date de retour au dernier jour ouvré avant la préparation qui manquerait de linge', () => {
    const { pickups } = plan([A, B, C, D]);
    expect(pickups[0].returnNeed).toBe('2026-12-13');
    expect(pickups[0].returnBy).toBe('2026-12-11');
    expect(pickups[0].returnFor.id).toBe('4');
    expect(pickups[0].shortItems).toEqual(['torchon']);
  });

  it('signale un stock insuffisant', () => {
    const r = plan([raw(1, '2026-12-04', '2026-12-05', { adults: 8 }), raw(2, '2026-12-05', '2026-12-06', { adults: 8 })], {
      site: site('pins', { stock: { grande: 10, petite: 40, parure160: 9, drap160: 9, taie: 9, parure90: 9, drap90: 9, main: 9, tapis: 9, torchon: 9 } }),
    });
    expect(r.shortages).toEqual(['stock insuffisant le samedi 5 décembre : Grande serviette']);
  });

  it('décrit le stock du jour', () => {
    const { stockNow } = plan([A, B, C]);
    expect(stockNow.out.parure160).toBe(2); // A dans les lits
    expect(stockNow.clean.parure160).toBe(6);
    expect(stockNow.reserve.parure160).toBe(2);
  });
});

describe('annonces et messages', () => {
  it('sélectionne les ramassages à annoncer', () => {
    const { pickups } = plan([A, B, C]);
    expect(duePickups(pickups, TODAY).map((p) => p.date)).toEqual(['2026-12-07']);
    expect(duePickups(pickups, '2026-12-10').map((p) => p.date)).toEqual(['2026-12-14']);
  });

  it('formule le stock et les lits possibles', () => {
    expect(stockPhrase(3, 'Grande serviette', 2)).toBe('3 grandes serviettes (dont 2 de réserve)');
    expect(stockPhrase(1, 'Parure lit double', 2)).toBe('1 parure lit double (dont 1 de réserve sur 2)');
    expect(stockPhrase(0, 'Torchon', 3)).toBe('0 torchon (réserve de 3 vide)');
    expect(stockPhrase(-2, 'Taie de traversin', 0)).toBe('il manque 2 taies de traversin');
    expect(stockPhrase(4, 'Tapis de bain')).toBe('4 tapis de bain');
    expect(pluralLabel('Drap housse lit double', 5)).toBe('draps housse lit double');
    const cap = bedCapacity({ parure160: 3, drap160: 2, taie: 5, parure90: 4, drap90: 9, grande: 7, petite: 9, main: 5, tapis: 3, torchon: 7 }, ITEMS);
    expect(cap.double).toMatchObject({ n: 2, label: 'Drap housse lit double' });
    expect(cap.single.n).toBe(4);
    expect(cap.guest.n).toBe(7);
    expect(cap.stay.n).toBe(2); // 5 serviettes à mains, 2 par séjour
  });

  it('hypothèse pessimiste : tous les lits doubles du logement', () => {
    const prop = { bedsDouble: 2, bedsSingle: 4 };
    const b = { adults: 2, children: 0, infants: 0 };
    expect(staySetup(b, prop).doubles).toBe(1);
    expect(staySetup(b, prop, { allDoubles: true }).doubles).toBe(2);
  });

  it('rédige le mail', () => {
    const { pickups } = plan([A, B, C, D]);
    const msg = renderPickups(pickups.slice(0, 1), { site: site(), items: ITEMS });
    expect(msg.subject).toBe('Gîte Test – linge : ramassage du lundi 7 décembre');
    expect(msg.text.startsWith('Bonjour Madame,')).toBe(true);
    expect(msg.text).toContain('RAMASSAGE le lundi 7 décembre : linge des départs du vendredi 4 décembre et dimanche 6 décembre.');
    expect(msg.text).not.toContain('Parure');
    expect(msg.text).toContain('au plus tard le vendredi 11 décembre au matin (arrivée de 2 pers.)');
    expect(msg.text.endsWith('Hôte')).toBe(true);
    expect(msg.sms).toContain('retour avant le vendredi 11 décembre');
    expect(itemLines({ grande: 2, main: 0 }, ITEMS)).toEqual(['2 × Grande serviette']);
  });

  it('rédige une annulation', () => {
    expect(renderPickupCancellation(['2026-12-07'], { site: site() }).subject).toBe('ANNULATION – Gîte Test – linge : ramassage du lundi 7 décembre');
  });
});

describe('ajustements manuels', () => {
  it('fusionne deux ramassages à la date du plus tardif', () => {
    const { pickups } = plan([A, B, C], { adjust: { merges: [{ id: 'm1', ids: ['1', '2', '3'] }] } });
    expect(pickups).toHaveLength(1);
    expect(pickups[0].date).toBe('2026-12-14');
    expect(pickups[0].mergeId).toBe('m1');
    expect(pickups[0].departures.map((s) => s.id)).toEqual(['1', '2', '3']);
    expect(pickups[0].warnings.some((w) => w.includes('attendra 10 jours'))).toBe(true);
  });

  it('vide un ramassage déjà annoncé quand il est fusionné (annulation)', () => {
    const { pickups } = plan([A, B, C], {
      announced: [{ date: '2026-12-07', departures: ['1', '2'], items: {} }],
      adjust: { merges: [{ id: 'm1', ids: ['1', '2', '3'] }] },
    });
    expect(pickups.map((p) => [p.date, p.departures.length])).toEqual([['2026-12-07', 0], ['2026-12-14', 3]]);
  });

  it('impose le linge à reprendre et le retour, et le signale quand il manquerait plus tôt', () => {
    const { pickups } = plan([A, B, C, D], { adjust: { overrides: { 2: { items: { torchon: 2 }, returnMode: 'days', returnDays: 5 } } } });
    const p = pickups[0];
    expect(p.anchor).toBe('1');
    expect(p.items.torchon).toBe(2);
    expect(p.computedItems.torchon).toBe(6);
    expect(p.returnBy).toBe('2026-12-14'); // lundi 7 + 5 jours ouvrés
    expect(p.computedReturnBy).toBe('2026-12-11');
    expect(p.warnings.some((w) => w.includes('manquerait dès le dimanche 13 décembre'))).toBe(true);
  });

  it('retour sans date ou à une date précise', () => {
    expect(plan([A, B, C, D], { adjust: { overrides: { 1: { returnMode: 'none' } } } }).pickups[0].returnBy).toBeNull();
    expect(plan([A, B], { adjust: { overrides: { 1: { returnMode: 'date', returnDate: '2026-12-10' } } } }).pickups[0].returnBy).toBe('2026-12-10');
  });

  it('marque un ramassage géré à la main', () => {
    const { pickups } = plan([A, B, C], { adjust: { overrides: { 1: { skip: true } } } });
    expect(pickups.map((p) => p.skipped)).toEqual([true, false]);
  });
});

describe('délai de retour convenu', () => {
  it('ne demande jamais un retour avant le délai et le signale', () => {
    const { pickups } = plan([A, B, C, D], { site: site('pins', { returnDays: 5 }) });
    expect(pickups[0].earliestReturn).toBe('2026-12-14');
    expect(pickups[0].returnBy).toBe('2026-12-14');
    expect(pickups[0].warnings.some((w) => w.includes('délai de retour convenu (5 j ouvrés)'))).toBe(true);
  });

  it('explique pourquoi le linge est nécessaire à cette date', () => {
    const { pickups } = plan([A, B, C, D], { site: site('pins', { returnDays: 5 }) });
    const p = pickups[0];
    expect(p.need).toMatchObject({ date: p.returnNeed, bookingId: p.returnFor.id });
    expect(p.need.items.length).toBeGreaterThan(0);
    const lines = needLines(p);
    expect(lines[0]).toMatch(/^Arrivée le .+ : .*(adulte|personne)/);
    expect(lines[1]).toMatch(/^À préparer : .*lit/);
    expect(lines.some((l) => /il en faut \d+, il en restera \d+ [a-zé ]+ \(dont \d+ de réserve/.test(l))).toBe(true);
    expect(lines.at(-1)).toMatch(/doit donc être revenu avant le/);
    expect(p.warnings.filter(isNeedWarning).length).toBeGreaterThan(0);
    expect(isNeedWarning('nombre de voyageurs inconnu pour la réservation 1')).toBe(false);
  });

  it('compte le retour au délai convenu quand rien ne presse', () => {
    const { pickups } = plan([A, B, C], { site: site('pins', { returnDays: 2 }) });
    expect(pickups[0].earliestReturn).toBe('2026-12-09');
    expect(pickups[0].returnBy).toBeNull();
  });
});

describe('modèles de SMS', () => {
  it('SMS par défaut', () => {
    const { pickups } = plan([A, B, C, D]);
    const msg = renderPickups(pickups.slice(0, 1), { site: site(), items: ITEMS });
    expect(msg.sms).toBe('Gîte Test : Ramassage lundi 7 décembre, retour avant le vendredi 11 décembre. Détail par mail.');
  });

  it('SMS personnalisé, correctif et annulation', () => {
    const s = site('pins', { mail: { sms: 'Bonjour, {ramassages} L’hôte', smsBlock: 'Passage {date_courte}, {pieces} p., retour {retour_date_courte}.', smsCancel: 'Annulé : {date_courte}' } });
    const { pickups } = plan([A, B, C, D]);
    expect(renderPickups(pickups.slice(0, 1), { site: s, items: ITEMS }).sms).toBe('Bonjour, Passage lun. 07/12, 41 p., retour ven. 11/12. L’hôte');
    expect(renderPickups(pickups.slice(0, 1), { site: s, items: ITEMS, correction: true }).sms).toMatch(/^CORRECTIF Bonjour/);
    expect(renderPickupCancellation(['2026-12-07'], { site: s }).sms).toBe('Annulé : lun. 07/12');
  });

  it('compte les caractères et les SMS facturés', () => {
    expect(smsLength('a'.repeat(160))).toEqual({ chars: 160, unicode: false, parts: 1 });
    expect(smsLength('a'.repeat(161)).parts).toBe(2);
    expect(smsLength('é€').chars).toBe(3); // € compte double
    expect(smsLength('Gîte')).toMatchObject({ unicode: true, parts: 1 });
    expect(smsLength('🧺'.repeat(71)).parts).toBe(2);
  });
});

describe('modèles de mail', () => {
  it('format court', () => {
    const s = site('pins', { mail: { format: 'short', subject: 'Linge {lieu} {date}', intro: '', block: '', outro: 'Merci,' } });
    const { pickups } = plan([A, B, C, D]);
    const msg = renderPickups(pickups.slice(0, 1), { site: s, items: ITEMS });
    expect(msg.subject).toBe('Linge Gîte Test lundi 7 décembre');
    expect(msg.text).toContain('Ramassage le lundi 7 décembre (départs du vendredi 4 décembre et dimanche 6 décembre), retour avant le vendredi 11 décembre.');
    expect(msg.text).not.toContain('Linge à récupérer');
  });

  it('modèle personnalisé, note et texte remplacé pour un ramassage', () => {
    const s = site('pins', { mail: { format: 'full', subject: '{lieu}', intro: 'Voici le planning.', block: 'Passage {date} :\n{linge_liste}', outro: 'Bonne journée' } });
    const { pickups } = plan([A, B, C], { adjust: { overrides: { 1: { mailNote: 'Code portail : 1234.' }, 3: { mailText: 'Le {date}, juste les serviettes.' } } } });
    const msg = renderPickups(pickups, { site: s, items: ITEMS });
    expect(msg.text).toContain('Voici le planning.\n\nPassage lundi 7 décembre :\n- 3 × Parure lit double');
    expect(msg.text).toContain('Code portail : 1234.');
    expect(msg.text).toContain('Le lundi 14 décembre, juste les serviettes.');
    expect(msg.html).toContain('<p>Voici le planning.</p>');
  });
});

describe('chronologie', () => {
  it('projette le stock propre jour par jour avec les événements et les alertes', () => {
    const r = plan([A, B, C, D]);
    const days = dailyProjection(r, TODAY, 21, { torchon: 'Torchon' });
    expect(days).toHaveLength(21);
    const day = (d) => days.find((x) => x.date === d);
    expect(day('2026-12-04').departures.map((s) => s.id)).toEqual(['1']);
    expect(day('2026-12-04').arrivals.map((s) => s.id)).toEqual(['2']);
    expect(day('2026-12-07').pickups[0].date).toBe('2026-12-07');
    expect(day('2026-12-11').deadlines.map((p) => p.date)).toEqual(['2026-12-07']);
    expect(day('2026-12-11').returns).toHaveLength(1);
    expect(day('2026-12-11').returnItems.torchon).toBe(6);
    expect(day('2026-12-13').preps.map((s) => s.id)).toEqual(['4']);
    expect(day('2026-12-13').prepItems.torchon).toBe(3);
    expect(day('2026-12-03').clean.torchon).toBe(r.stockNow.clean.torchon);
    const tight = plan([raw(1, '2026-12-04', '2026-12-05', { adults: 8 }), raw(2, '2026-12-05', '2026-12-06', { adults: 8 })], {
      site: site('pins', { stock: { grande: 10, petite: 40, parure160: 9, drap160: 9, taie: 9, parure90: 9, drap90: 9, main: 9, tapis: 9, torchon: 9 } }),
    });
    const alerts = dailyProjection(tight, TODAY, 7, { grande: 'Grande serviette' }).find((d) => d.date === '2026-12-05').alerts;
    expect(alerts[0]).toEqual({ level: 'bad', text: 'stock insuffisant : Grande serviette' });
    expect(day('2026-12-10').announces.map((p) => p.date)).toEqual(['2026-12-14']);
  });
});

describe('indisponibilités de la blanchisserie', () => {
  const closed = (from, to, label = 'Congés') => site('pins', { closures: [{ from, to, label }] });

  it('ramasse avant la fermeture quand c’est possible, sinon après, et le signale', () => {
    const { pickups } = plan([A, B, C], { site: closed('2026-12-07', '2026-12-11') });
    expect(pickups.map((p) => p.date)).toEqual(['2026-12-04', '2026-12-14']);
    expect(pickups[0].departures.map((s) => s.id)).toEqual(['1']);
    expect(pickups[1].departures.map((s) => s.id)).toEqual(['2', '3']);
    expect(pickups[1].warnings.some((w) => w.startsWith('blanchisserie indisponible (Congés) : le linge du départ du dimanche 6 décembre'))).toBe(true);
  });

  it('avance le préavis avant la fermeture', () => {
    const { pickups } = plan([A, B], { site: closed('2026-12-01', '2026-12-04') });
    expect(pickups[0].date).toBe('2026-12-07');
    expect(pickups[0].notifyBy).toBe('2026-11-27');
  });

  it('signale un retour impossible pendant la fermeture', () => {
    const { pickups } = plan([A, B, C, D], { site: closed('2026-12-08', '2026-12-11') });
    expect(pickups[0].returnBy).toBe('2026-12-07');
    expect(pickups[0].warnings.some((w) => w.includes('retour impossible à temps'))).toBe(true);
  });

  it('compte le délai convenu en jours ouverts', () => {
    const { pickups } = plan([A, B], { site: site('pins', { returnDays: 2, closures: [{ from: '2026-12-08', to: '2026-12-09', label: '' }] }) });
    expect(pickups[0].earliestReturn).toBe('2026-12-11');
  });
});

describe('retours du linge déjà ramassé', () => {
  const past = { date: '2026-12-01', departures: ['9'], items: { torchon: 3, grande: 4 }, returnBy: '2026-12-08' };
  it('compte le linge dehors jusqu’à son retour attendu', () => {
    const r = plan([A, B], { announced: [past] });
    expect(r.awaiting.map((x) => [x.date, x.expectedReturn])).toEqual([['2026-12-01', '2026-12-08']]);
    expect(r.stockNow.out.torchon).toBe(plan([A, B]).stockNow.out.torchon + 3);
  });
  it('linge revenu : de nouveau propre, plus attendu', () => {
    const r = plan([A, B], { announced: [{ ...past, returnedAt: '2026-12-03' }] });
    expect(r.awaiting).toEqual([]);
    expect(r.stockNow.out.torchon).toBe(plan([A, B]).stockNow.out.torchon);
  });
  it('retour reporté : attendu à la nouvelle date', () => {
    const r = plan([A, B], { announced: [{ ...past, returnDelayTo: '2026-12-15' }] });
    expect(r.awaiting[0].expectedReturn).toBe('2026-12-15');
    const days = dailyProjection(r, TODAY, 14);
    expect(days.find((d) => d.date === '2026-12-15').returns).toHaveLength(1);
  });
  it('sans date limite : attendu au délai convenu, sinon 7 jours après', () => {
    expect(plan([A, B], { announced: [{ ...past, returnBy: null }] }).awaiting[0].expectedReturn).toBe('2026-12-08');
    expect(plan([A, B], { site: site('pins', { returnDays: 2 }), announced: [{ ...past, returnBy: null }] }).awaiting[0].expectedReturn).toBe('2026-12-03');
    expect(plan([A, B], { site: site('pins', { returnDays: 1 }), announced: [{ ...past, returnBy: null }] }).awaiting).toEqual([]); // revenu hier
  });
});
