// Lots de linge : archive durable (pour les métriques), commentaires et statistiques.
// Le registre des ramassages s'efface 30 jours après le retour ; l'archive garde un
// résumé de chaque lot pendant ~13 mois.

const ARCH_PREFIX = 'lotarch:';
const NOTE_PREFIX = 'lotnote:';
const ARCH_TTL = 400 * 86400;

const dayMs = 86400e3;
const days = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / dayMs);

async function listJson(env, prefix) {
  const out = [];
  let cursor;
  do {
    const page = await env.STATE.list({ prefix, cursor });
    for (const k of page.keys) {
      const v = await env.STATE.get(k.name, 'json');
      if (v) out.push({ key: k.name.slice(prefix.length), ...v });
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

/** Résumé d'un lot passé (registre) pour l'archive. */
function summary(plan, r) {
  return {
    site: plan.site.id,
    siteName: plan.site.name,
    date: r.date,
    expectedReturn: r.expectedReturn ?? null,
    returnBy: r.returnBy ?? null,
    receivedOn: r.receivedOn ?? null,
    status: r.status,
    manual: Boolean(r.returnedAt),
    pickedUpOn: r.pickedUpOn ?? null,
    stays: (r.stays ?? []).slice(0, 12).map((s) => ({ name: s.guestName ?? null, arrival: s.arrival ?? null, departure: s.departure ?? null, property: s.propertyName ?? null })),
  };
}

/** Met l'archive à jour depuis l'état (n'écrit que ce qui change). */
export async function archiveLots(env, state) {
  if (!state?.plans) return 0;
  let n = 0;
  for (const plan of state.plans) {
    for (const r of plan.history ?? []) {
      const key = `${ARCH_PREFIX}${plan.site.id}:${r.date}`;
      const rec = summary(plan, r);
      const cur = await env.STATE.get(key, 'json');
      if (cur && JSON.stringify(cur) === JSON.stringify(rec)) continue;
      await env.STATE.put(key, JSON.stringify(rec), { expirationTtl: ARCH_TTL });
      n += 1;
    }
  }
  return n;
}

export const loadArchive = (env) => listJson(env, ARCH_PREFIX);

// --- Commentaires ----------------------------------------------------------------------

/** Commentaires par lot, clé « site:date » (date d'enlèvement). */
export async function loadNotes(env) {
  return Object.fromEntries((await listJson(env, NOTE_PREFIX)).map((n) => [n.key, n]));
}

export async function saveNote(env, siteId, date, text, by = '') {
  const key = `${NOTE_PREFIX}${siteId}:${date}`;
  const t = String(text ?? '').replace(/\r\n/g, '\n').trim().slice(0, 1000);
  if (!t) { await env.STATE.delete(key); return null; }
  const note = { text: t, at: new Date().toISOString(), by };
  await env.STATE.put(key, JSON.stringify(note), { expirationTtl: ARCH_TTL });
  return note;
}

/** Suit un ramassage déplacé à la main : son commentaire suit la nouvelle date. */
export async function moveNote(env, siteId, from, to) {
  const a = `${NOTE_PREFIX}${siteId}:${from}`;
  const note = await env.STATE.get(a, 'json');
  if (!note || from === to) return;
  await env.STATE.put(`${NOTE_PREFIX}${siteId}:${to}`, JSON.stringify(note), { expirationTtl: ARCH_TTL });
  await env.STATE.delete(a);
}

// --- Statistiques ----------------------------------------------------------------------

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * Métriques par mois (enlèvements, durée de traitement) sur les lots archivés.
 * Durée = jours entre l'enlèvement et le retour ; « confirmé » = retour indiqué à la main.
 */
export function lotStats(archive, { today, months = 12, siteId = null } = {}) {
  const lots = archive.filter((l) => (!siteId || l.site === siteId) && l.date <= today);
  const monthKeys = [];
  const d = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
  for (let i = months - 1; i >= 0; i -= 1) {
    const x = new Date(d);
    x.setUTCMonth(d.getUTCMonth() - i);
    monthKeys.push(x.toISOString().slice(0, 7));
  }
  const durOf = (l) => (l.receivedOn ? days(l.pickedUpOn ?? l.date, l.receivedOn) : null);
  const perMonth = monthKeys.map((m) => {
    const list = lots.filter((l) => l.date.startsWith(m));
    const done = list.filter((l) => l.receivedOn && l.receivedOn <= today);
    const durs = done.map(durOf).filter((x) => x != null && x >= 0);
    const confirmed = done.filter((l) => l.manual).map(durOf).filter((x) => x != null && x >= 0);
    const late = done.filter((l) => l.returnBy && l.receivedOn > l.returnBy).length;
    return { month: m, count: list.length, returned: done.length, mean: mean(durs), median: median(durs), confirmedMean: mean(confirmed), confirmed: confirmed.length, late };
  });
  const done = lots.filter((l) => l.receivedOn && l.receivedOn <= today);
  const durs = done.map(durOf).filter((x) => x != null && x >= 0);
  const confirmed = done.filter((l) => l.manual).map(durOf).filter((x) => x != null && x >= 0);
  const withLimit = done.filter((l) => l.returnBy);
  const first = lots.map((l) => l.date).sort()[0] ?? null;
  return {
    perMonth,
    total: lots.length,
    first,
    mean: mean(durs),
    median: median(durs),
    min: durs.length ? Math.min(...durs) : null,
    max: durs.length ? Math.max(...durs) : null,
    confirmedMean: mean(confirmed),
    confirmed: confirmed.length,
    onTime: withLimit.length ? withLimit.filter((l) => l.receivedOn <= l.returnBy).length / withLimit.length : null,
    withLimit: withLimit.length,
    atLaundry: lots.filter((l) => !l.receivedOn || l.receivedOn > today).length,
  };
}
