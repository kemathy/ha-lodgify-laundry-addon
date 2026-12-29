// Régénère le fichier de données et les résultats de référence (données fictives).
//   node test/reference/generate.mjs <dossier lodgify_laundry de la version de référence>
// À lancer seulement avec une version publiée qui fait foi, jamais avec le code en cours
// de modification : la référence sert à prouver que rien n'a bougé.

import { mkdtempSync, copyFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compute } from './compute.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(process.argv[2] ?? '');
const load = (m) => import(pathToFileURL(join(root, 'src', `${m}.js`)));
const src = Object.fromEntries(await Promise.all(['app', 'config', 'planning', 'stockexplorer', 'lots', 'cleaningRun', 'store', 'linen'].map(async (m) => [m, await load(m)])));

const booking = (id, property, arrival, departure, adults, children = 0) => src.linen.normalizeBooking({
  id, property_id: property, property_name: property === 10 ? 'Gîte des Pins' : 'Studio des Pins', arrival, departure, status: 'Booked',
  rooms: [adults ? { people: adults, guest_breakdown: { adults, children, infants: 0 } } : {}],
});
const bookings = [
  booking(1, 10, '2027-01-08', '2027-01-15', 4), booking(2, 10, '2027-01-16', '2027-01-24', 4, 2),
  booking(3, 10, '2027-01-29', '2027-02-01', 2), booking(4, 10, '2027-02-01', '2027-02-08', 2, 2),
  booking(5, 10, '2027-02-08', '2027-02-12', 3, 3), booking(6, 10, '2027-02-12', '2027-02-15', 2, 2),
  booking(7, 10, '2027-02-15', '2027-02-22', 6), booking(8, 11, '2027-01-20', '2027-01-23', 2),
  booking(9, 11, '2027-02-05', '2027-02-09', 0), booking(10, 11, '2027-03-01', '2027-03-06', 2),
];
const stock = { parure160: 8, drap160: 8, taie: 8, parure90: 16, drap90: 16, grande: 32, petite: 32, main: 16, tapis: 8, torchon: 12, plage: 10 };
const config = src.config.normalizeConfig({
  general: { mailFrom: 'hote@exemple.fr', mailFromName: 'Gîte Test', alertTo: ['hote@exemple.fr'], correctionMode: 'review' },
  calc: { soloAdultDouble: true },
  items: [...src.config.DEFAULT_ITEMS, { key: 'plage', label: 'Serviette de plage', basis: 'guest', qty: 1 }],
  sites: [{
    ...src.config.defaultSite('pins', 'Domaine des Pins'), stock, reserveOverride: { torchon: 2 }, returnDays: 4,
    laundry: { to: ['blanchisserie@exemple.fr'], cc: [], greeting: 'Bonjour,', signature: 'Hôte' },
    closures: [{ from: '2027-02-01', to: '2027-02-14', label: 'Congés' }],
    services: [{ id: 'm18', label: 'Machine 18 kg', price: 20 }, { id: 'm23', label: 'Machine 23 kg', price: 30 }], billingBasis: 'pickup',
  }],
  properties: {
    10: { name: 'Gîte des Pins', siteId: 'pins', enabled: true, bedsDouble: 2, bedsSingle: 4, qty: { torchon: 3 } },
    11: { name: 'Studio des Pins', siteId: 'pins', enabled: true, bedsDouble: 1, bedsSingle: 0, qty: { torchon: 1 } },
  },
  cleaning: { mode: 'test' },
});
const lot = (date, id, extra) => ({ siteId: 'pins', date, departures: [String(id)], stays: [{ id: String(id), guestName: '', propertyName: 'Gîte des Pins', arrival: '2026-12-27', departure: date }],
  items: { parure160: 2, drap160: 2, taie: 2, grande: 4, petite: 4, main: 2, tapis: 1, torchon: 3, plage: 4 }, returnBy: null, fingerprint: 'x', overrideAt: null, notifiedAt: '2027-01-02T09:00:00.000Z', updatedAt: '2027-01-02T09:00:00.000Z', ...extra });
const data = {
  config,
  'cache:lodgify': { today: '2027-01-15', daysBack: 3, fetchedAt: '2027-01-15T11:59:00.000Z', properties: [{ id: '10', name: 'Gîte des Pins' }, { id: '11', name: 'Studio des Pins' }], bookings },
  'pickup:pins:2027-01-04': lot('2027-01-04', 101, { returnedAt: '2027-01-07', pickedUpOn: '2027-01-05' }),
  'pickup:pins:2027-01-11': lot('2027-01-11', 102, { returnDelayTo: '2027-01-19' }),
  'adjust:pins': { merges: [], overrides: { 8: { returnBy: '2027-01-29', at: '2027-01-14T08:00:00.000Z', by: 'Hôte' } }, outFixes: [] },
  'lotarch:pins:2027-01-04': { site: 'pins', siteName: 'Domaine des Pins', date: '2027-01-04', expectedReturn: '2027-01-08', returnBy: null, receivedOn: '2027-01-07', status: 'received', manual: true, pickedUpOn: '2027-01-05', stays: [] },
  'lotnote:pins:2027-01-04': { text: 'Une tache sur un drap', at: '2027-01-07T10:00:00.000Z', by: 'Hôte' },
  'lotwash:pins:2027-01-04': { lines: [{ id: 'm18', label: 'Machine 18 kg', price: 20, qty: 1 }, { id: 'm23', label: 'Machine 23 kg', price: 30, qty: 1 }], count: 2, total: 50, on: '2027-01-07', at: '2027-01-07T10:00:00.000Z', by: 'Hôte' },
  'invoice:pins:2027-01': { amount: 55, note: 'Livraison en plus', at: '2027-01-12T10:00:00.000Z', by: 'Hôte' },
  'inventory:pins': [{ at: '2027-01-02T10:00:00.000Z', by: 'Hôte', counted: 1, diffs: 1, reason: 'Perte', lines: [{ key: 'torchon', label: 'Torchon', expected: 10, counted: 9 }] }],
  'cleaning:staff': [{ id: 'alice', name: 'Alice Fictive', phone: '', active: true, lang: 'fr', sites: { pins: { role: 'holder', order: 1 } } }, { id: 'bob', name: 'Bob Fictif', phone: '', active: true, lang: 'fr', sites: { pins: { role: 'backup', order: 1 } } }],
  'cleaning:unavail': [{ id: 'u1', staffId: 'alice', from: '2027-02-06', to: '2027-02-13', reason: 'Congés' }],
  'cleaning:manual': { '7:2027-02-22': { staffId: 'bob' } },
  'log:2027-01-02T09:00:00.000Z:a1': { at: '2027-01-02T09:00:00.000Z', kind: 'annonce', to: ['blanchisserie@exemple.fr'], subject: 'Test', text: 'Test' },
  'configlog:2027-01-02T10:00:00.000Z:b1': { at: '2027-01-02T10:00:00.000Z', by: 'Hôte', what: 'Inventaire' },
  'meta:lastRun': { at: '2027-01-15T11:00:00.000Z', mode: 'cron', ok: true, summary: '' },
};
const file = join(here, 'state-3.19.json');
writeFileSync(file, `${JSON.stringify(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { v: JSON.stringify(v), e: null }])), null, 1)}\n`);
const copy = join(mkdtempSync(join(tmpdir(), 'ref-')), 'state.json');
copyFileSync(file, copy);
const result = await compute(new src.store.FileStore(copy), src);
writeFileSync(join(here, 'result-3.19.json'), `${JSON.stringify(result, null, 1)}\n`);
console.log(`Référence écrite : ${result.lieux[0].ramassages.length} ramassages, ruptures : ${result.lieux[0].ruptures.join(' | ') || 'aucune'}`);
