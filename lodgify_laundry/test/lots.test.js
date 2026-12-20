import { describe, expect, it } from 'vitest';
import { lotStats, washStats } from '../src/lots.js';
import { pickupDoneChip } from '../src/agenda.js';

describe('statistiques des lots', () => {
  it('compte les enlèvements par mois et la durée de traitement', () => {
    const a = [
      { site: 's', date: '2026-11-02', receivedOn: '2026-11-05', manual: true, returnBy: '2026-11-06' },
      { site: 's', date: '2026-11-16', receivedOn: '2026-11-21', manual: false, returnBy: '2026-11-20' },
      { site: 's', date: '2026-12-01', receivedOn: '2026-12-03', manual: true },
      { site: 's', date: '2026-12-10', receivedOn: null },
      { site: 'autre', date: '2026-12-10', receivedOn: '2026-12-11' },
    ];
    const st = lotStats(a, { today: '2026-12-14', siteId: 's' });
    expect(st.total).toBe(4);
    expect(st.perMonth.at(-1)).toMatchObject({ month: '2026-12', count: 2, returned: 1, mean: 2 });
    expect(st.perMonth.at(-2)).toMatchObject({ month: '2026-11', count: 2, returned: 2, mean: 4, late: 1 });
    expect(st.mean).toBeCloseTo(10 / 3);
    expect(st.confirmed).toBe(2);
    expect(st.confirmedMean).toBe(2.5);
    expect(st.onTime).toBe(0.5);
    expect(st.atLaundry).toBe(1);
    expect(st.perMonth).toHaveLength(12);
  });
});

describe('bulle d’état d’un ramassage', () => {
  it('enlevé (auto) le jour venu, enlevé une fois confirmé, rien avant ou sans annonce', () => {
    expect(pickupDoneChip({ date: '2026-12-14' }, '2026-12-14', '2026-12-14')).toContain('Enlevé · auto');
    expect(pickupDoneChip({ date: '2026-12-14', pickedUpOn: '2026-12-14' }, '2026-12-14', '2026-12-14')).toMatch(/>Enlevé</);
    expect(pickupDoneChip({ date: '2026-12-21' }, '2026-12-21', '2026-12-14')).toBe('');
    expect(pickupDoneChip(null, '2026-12-14', '2026-12-14')).toBe('');
  });
});

describe('coûts de la blanchisserie', () => {
  it('somme les tickets par mois, signale les lots sans saisie et calcule l’écart de facture', () => {
    const a = [
      { site: 's', date: '2026-11-02', receivedOn: '2026-11-05', stays: [{}, {}] },
      { site: 's', date: '2026-11-16', receivedOn: '2026-11-19', stays: [{}] },
      { site: 's', date: '2026-11-28', receivedOn: '2026-12-01', stays: [{}] },
    ];
    const washes = {
      's:2026-11-02': { lines: [{ id: 'm18', label: 'Machine 18 kg', price: 12.5, qty: 2 }], count: 2, total: 25, on: '2026-11-05' },
      's:2026-11-28': { lines: [{ id: 'm23', label: 'Machine 23 kg', price: 15, qty: 1 }], count: 1, total: 15, on: '2026-12-01' },
    };
    const ws = washStats(a, washes, { 's:2026-11': { amount: 37.5 } }, { today: '2026-12-14', siteId: 's' });
    const nov = ws.perMonth.find((m) => m.month === '2026-11');
    expect(nov).toMatchObject({ lots: 1, washes: 2, cost: 25, gap: 12.5, missing: ['2026-11-16'] });
    expect(ws.perMonth.find((m) => m.month === '2026-12')).toMatchObject({ lots: 1, cost: 15 });
    expect(ws).toMatchObject({ cost: 40, washes: 3, lots: 2, perLot: 20, perStay: 13.33, missing: 1 });
    expect(ws.services.map((x) => x.label)).toEqual(['Machine 18 kg', 'Machine 23 kg']);
    // Facture par date d'enlèvement : le lot du 28 novembre (revenu en décembre) compte en novembre
    const wp = washStats(a, washes, {}, { today: '2026-12-14', siteId: 's', basis: 'pickup' });
    expect(wp.perMonth.find((m) => m.month === '2026-11')).toMatchObject({ lots: 2, cost: 40 });
    expect(wp.perMonth.find((m) => m.month === '2026-12')).toMatchObject({ lots: 0, cost: 0 });
  });
});
