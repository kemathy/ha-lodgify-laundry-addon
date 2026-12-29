// Résultats de référence : tout ce qui dépend du stock, des lots et du ménage,
// calculé à partir d'un fichier de données. `src` : modules de la version à contrôler.

export const NOW = new Date('2027-01-15T12:00:00Z');

export async function compute(STATE, src) {
  const env = { STATE, TZ: 'Europe/Paris' };
  const state = await src.app.loadState(env, NOW);
  const labels = Object.fromEntries(state.config.items.map((i) => [i.key, i.label]));
  const archive = await src.lots.loadArchive(env);
  const washes = await src.lots.loadWashes(env);
  const invoices = await src.lots.loadInvoices(env);
  const cleaning = await src.cleaningRun.cleaningView(env, state);
  const out = {
    config: state.config,
    lieux: state.plans.map((plan) => ({
      lieu: plan.site.id,
      ramassages: plan.pickups.map((p) => ({ date: p.date, annonce: p.notifyBy, retour: p.returnBy, linge: p.items, departs: p.departures.map((s) => s.id), annonceFaite: Boolean(p.announced), manuel: p.skipped, empreinte: p.fingerprint, alertes: p.warnings })),
      stock: plan.stockNow,
      ruptures: plan.shortages,
      attendus: plan.awaiting.map((r) => ({ date: r.date, retour: r.expectedReturn })),
      historique: plan.history.map((h) => ({ date: h.date, statut: h.status, recu: h.receivedOn })),
      projection: src.stockexplorer.explorerData(plan, src.planning.dailyProjection(plan, state.today, 60, labels), state.config.items),
      pessimiste: plan.pess ? src.planning.dailyProjection(plan.pess, state.today, 60, labels).map((d) => d.clean) : null,
    })),
    inventaires: await src.app.loadInventories(env),
    archive, washes, invoices,
    statistiques: state.config.sites.map((s) => src.lots.washStats(archive, washes, invoices, { today: state.today, siteId: s.id })),
    menage: cleaning.rotations.map((r) => ({ cle: r.key, date: r.date, intervenant: r.staffId ?? null, origine: r.origin ?? null })),
    journal: (await src.app.loadLog(env)).length,
    modifications: (await src.config.loadConfigLog(env)).length,
  };
  // Map et Set en listes, valeurs absentes retirées : comparaison sur le JSON
  return JSON.parse(JSON.stringify(out, (_, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v)));
}
