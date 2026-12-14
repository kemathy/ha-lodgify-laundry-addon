import { describe, expect, it } from 'vitest';
import { lotStats } from '../src/lots.js';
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
