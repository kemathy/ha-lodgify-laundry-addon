import { mkdtempSync, readdirSync, readFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleIngress, loadState } from '../src/app.js';
import { CONFIG_KEY } from '../src/config.js';
import { savePhoto, purgePhotos, stripJpeg } from '../src/photos.js';
import { FileStore } from '../src/store.js';
import { runTasks } from '../src/tasksRun.js';
import { amount, freeWindows, isLate, loadMessages, loadTask, loadTasks, normalizeTask, refreshDue, saveTask, tasksOn } from '../src/tasks.js';
import { config, property, site } from './fixtures.js';
import { addDays } from '../src/linen.js';
import { raw } from './helpers.js';

const TODAY = '2026-12-03';
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from([0xff, 0xe1, 0x00, 0x08]), Buffer.from('SECRET'), Buffer.from([0xff, 0xdb, 0x00, 0x04, 1, 2]), Buffer.from([0xff, 0xda, 0x00, 0x02, 9, 9, 9, 0xff, 0xd9])]);
let env;
let bookings;
let notified;

const ui = (path) => handleIngress(new Request(`http://ingress${path}`), env, { user: 'Hôte' });
const html = async (path) => (await ui(path)).text();
const post = (path, fields) => handleIngress(new Request(`http://ingress${path}`, { method: 'POST', body: fields instanceof FormData ? fields : new URLSearchParams(fields) }), env, { user: 'Hôte' });
const where = (res) => decodeURIComponent(res.headers.get('location'));
const save = (extra) => post('/noter/enregistrer', { mid: 'message0001', who: 'menage', text: 'Bonjour', ...extra });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T13:00:00Z`) });
  bookings = [raw(1, '2026-11-28', TODAY), raw(2, '2026-12-05', '2026-12-08', { adults: 4 }), raw(3, '2026-12-14', '2026-12-18')];
  notified = [];
  vi.stubGlobal('fetch', async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'supervisor') { if (url.pathname.includes('/services/')) notified.push(JSON.parse(init.body)); return new Response('{}'); }
    if (url.pathname === '/v2/properties') return new Response(JSON.stringify({ items: [{ id: 10, name: 'Gîte Test' }] }));
    if (url.hostname !== 'api.lodgify.com') throw new Error(`appel inattendu : ${url.hostname}`);
    const f = url.searchParams.get('stayFilter');
    return new Response(JSON.stringify({ items: bookings.filter((b) => (f === 'Current' ? b.arrival <= TODAY && b.departure > TODAY : f === 'Upcoming' ? b.arrival > TODAY : b.departure === url.searchParams.get('stayFilterDate'))) }));
  });
  env = { STATE: new FileStore(), TZ: 'Europe/Paris', PHOTOS: join(mkdtempSync(join(tmpdir(), 'photos-')), 'photos'), LODGIFY_API_KEY: 'x', BREVO_API_KEY: 'x' };
  await env.STATE.put(CONFIG_KEY, JSON.stringify(config({ sites: [site('pins', { services: [{ id: 'm18', label: 'Machine 18 kg', price: 20 }, { id: 'm23', label: 'Machine 23 kg', price: 30 }] })] })));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('échéance « avant la prochaine arrivée »', () => {
  const t = (due) => normalizeTask({ title: 'X', due: { kind: 'arrival', ...due } });
  const fresh = () => loadState(env, new Date(), { fresh: true });

  it('s’attache à la prochaine réservation et suit sa date', async () => {
    const a = refreshDue(t(), await fresh());
    expect(a.due).toEqual({ kind: 'arrival', date: '2026-12-05', bookingId: '2' });
    bookings[1].arrival = '2026-12-06';
    expect(refreshDue(a, await fresh()).due.date).toBe('2026-12-06');
  });

  it('passe à l’arrivée suivante si la réservation est annulée', async () => {
    const a = refreshDue(t(), await fresh());
    bookings.splice(1, 1);
    expect(refreshDue(a, await fresh()).due).toMatchObject({ date: '2026-12-14', bookingId: '3' });
  });

  it('reste en retard une fois l’arrivée passée', async () => {
    const past = t({ date: '2026-12-01', bookingId: '77' });
    const r = refreshDue(past, await fresh());
    expect(r.due.date).toBe('2026-12-01');
    expect(isLate(r, TODAY)).toBe(true);
  });

  it('l’arrivée du jour compte jusqu’à son heure', async () => {
    bookings.push(raw(4, TODAY, '2026-12-05'));
    expect(refreshDue(t(), await fresh()).due.bookingId).toBe('4');
    vi.setSystemTime(new Date(`${TODAY}T17:00:00Z`));
    expect(refreshDue(t(), await fresh()).due.bookingId).toBe('2');
  });

  it('ne touche pas une tâche terminée, et ne déplace rien sur des données anciennes', async () => {
    const done = { ...t(), status: 'done' };
    expect(refreshDue(done, await fresh())).toBe(done);
  });
});

describe('tâche reprogrammée après l’arrivée visée', () => {
  it('quitte l’encadré et vise l’arrivée suivante', async () => {
    const saved = await saveTask(env, { title: 'Acheter des alèses', type: 'achat', due: { kind: 'arrival' } });
    const first = (await loadState(env)).plans[0].stays.map((s) => s.arrival).filter((d) => d > TODAY).sort();
    expect(await html('/')).toContain('1 tâche avant l’arrivée');
    const later = addDays(first[0], 1);
    await post('/tache/date', { id: saved.id, date: later });
    const page = await html('/');
    expect(page).not.toContain('1 tâche avant l’arrivée');
    const t = await loadTask(env, saved.id);
    expect(t.due).toMatchObject({ kind: 'arrival', date: first.find((d) => d >= later) ?? null });
    // Stable d'une page à l'autre
    await html('/taches');
    expect((await loadTask(env, saved.id)).due).toEqual(t.due);
  });
  it('le jour même de l’arrivée, ou avant : rien ne change', async () => {
    const saved = await saveTask(env, { title: 'Acheter des alèses', type: 'achat', due: { kind: 'arrival' } });
    await html('/');
    const { due } = await loadTask(env, saved.id);
    await post('/tache/date', { id: saved.id, date: due.date });
    expect(await html('/')).toContain('1 tâche avant l’arrivée');
    expect((await loadTask(env, saved.id)).due).toEqual(due);
  });
});

describe('fermeture de la blanchisserie', () => {
  it('n’est montrée qu’une fois sur Aujourd’hui, et n’est pas la prochaine étape', async () => {
    vi.setSystemTime(new Date(`${TODAY}T20:00:00Z`));
    bookings = [raw(2, '2026-12-04', '2026-12-20')];
    await env.STATE.put(CONFIG_KEY, JSON.stringify(config({ sites: [site('pins', { closures: [{ from: '2026-12-01', to: '2026-12-10', label: 'Congés' }] })] })));
    const page = await html('/');
    expect(page.match(/Blanchisserie (indisponible du|fermée jusqu)/g)).toHaveLength(1);
    expect(page.match(/Prochaine étape[\s\S]*?hero-t">([^<]*)/)[1]).toContain('Arrivée');
    expect(await html('/planning')).toContain('Blanchisserie fermée jusqu’au');
  });
});

describe('tâches', () => {
  it('jours libres : entre un départ et l’arrivée suivante, sans ces deux jours', async () => {
    expect(freeWindows(await loadState(env)).slice(0, 2)).toEqual([{ from: '2026-12-04', to: '2026-12-04', days: 1 }, { from: '2026-12-09', to: '2026-12-13', days: 5 }]);
  });

  it('apparaît au jour prévu, sinon à l’échéance, et aujourd’hui si elle est en retard', () => {
    const a = normalizeTask({ title: 'a', date: '2026-12-10', due: { kind: 'date', date: '2026-12-12' } });
    expect(tasksOn([a], '2026-12-10', TODAY)).toHaveLength(1);
    expect(tasksOn([a], '2026-12-12', TODAY)).toHaveLength(0);
    expect(tasksOn([normalizeTask({ title: 'b', date: '2026-12-01' })], TODAY, TODAY)).toHaveLength(1);
  });

  it('montants et valeurs douteuses', () => {
    expect([amount('12,50 €'), amount(''), amount('abc'), amount('-3')]).toEqual([12.5, null, null, null]);
    expect(normalizeTask({ type: 'x', status: 'y', date: '2026-02-31', due: { kind: 'date', date: 'demain' }, photos: ['../../etc/passwd'] })).toMatchObject({ type: 'reparation', status: 'open', date: null, due: { kind: 'none' }, photos: [] });
  });

  it('création, modification, fin, réouverture', async () => {
    const res = await post('/tache', { title: 'Changer l’ampoule', type: 'reparation', dueKind: 'arrival', cost: '4,90' });
    const [t] = await loadTasks(env);
    expect(where(res)).toContain(`/tache?id=${t.id}`);
    expect(t).toMatchObject({ cost: 4.9, propertyId: '10', siteId: 'pins', due: { date: '2026-12-05' } });
    expect(await html('/taches')).toContain('Avant l’arrivée du samedi 5 décembre');
    expect(await html('/')).toContain('1 tâche avant l’arrivée du samedi 5 décembre');
    expect(await html('/planning?flux=taches')).toContain('Changer l’ampoule');
    expect(await html('/planning?flux=linge')).not.toContain('Changer l’ampoule');
    await post('/tache/statut', { id: t.id, status: 'done', back: '/' });
    expect(await html('/')).not.toContain('avant l’arrivée du samedi');
    await post('/tache/statut', { id: t.id, status: 'open', back: '/taches' });
    expect((await loadTasks(env))[0]).toMatchObject({ status: 'open', doneAt: null });
    expect(where(await post('/tache', { id: t.id, title: '', type: 'achat' }))).toContain('err=');
  });

  it('n’envoie jamais ailleurs que vers une page du module, et échappe les textes', async () => {
    const t = await saveTask(env, { title: '<script>x</script>', due: { kind: 'none' } });
    expect(where(await post('/tache/statut', { id: t.id, status: 'open', back: 'https://exemple.fr' }))).toMatch(/^\/taches\?/);
    expect(where(await post('/tache/statut', { id: t.id, status: 'open', back: '//exemple.fr' }))).toMatch(/^\/taches\?/);
    for (const p of ['/taches', `/tache?id=${t.id}`]) expect(await html(p)).not.toContain('<script>x');
  });
});

describe('noter un message', () => {
  it('propose sans rien enregistrer', async () => {
    const page = await (await post('/noter', { who: 'menage', text: 'C’est fini ! L’évier est bouché <b>' })).text();
    expect(page).toContain('2 actions trouvées');
    expect(page).toContain('<mark>C’est fini</mark>');
    expect(page).toContain('value="Réparer : évier"');
    expect(page).not.toContain('bouché <b>');
    expect(await loadTasks(env)).toEqual([]);
    expect(await loadMessages(env)).toEqual([]);
  });

  it('enregistre seulement les actions gardées, une seule fois', async () => {
    const body = new URLSearchParams({ mid: 'message0001', who: 'menage', text: 'x', kind_0: 'cleaned', value_0: `1:${TODAY}`, kind_1: 'task', title_1: 'Réparer : évier', type_1: 'reparation', due_1: 'arrival', kind_2: 'task', title_2: 'Non gardée', type_2: 'achat' });
    body.append('on', '0'); body.append('on', '1');
    expect(where(await post('/noter/enregistrer', body))).toContain('2 actions enregistrées');
    await post('/noter/enregistrer', body);
    expect((await loadTasks(env)).map((t) => t.title)).toEqual(['Réparer : évier']);
    expect(await html('/')).toContain('Terminé');
    expect(await html('/messages')).toContain('Ménage terminé');
  });

  it('confirme l’enlèvement, le retour et les lessives du bon lot', async () => {
    const lot = (date) => env.STATE.put(`pickup:pins:${date}`, JSON.stringify({ siteId: 'pins', date, departures: ['90'], stays: [], items: { torchon: 3 }, returnBy: '2026-12-04', fingerprint: 'f' }));
    await lot('2026-11-30');
    const page = await (await post('/noter', { who: 'laverie', text: 'Linge livré, 2 machines de 23 kg' })).text();
    const value = (k) => page.match(new RegExp(`value="${k}"><input type="hidden" name="value_\\d" value="([^"]+)"`))[1];
    expect(value('returned')).toBe(`pins|2026-11-30|${TODAY}`);
    const body = new URLSearchParams({ mid: 'message0002', who: 'laverie', text: 'x', kind_0: 'returned', value_0: value('returned'), kind_1: 'washes', value_1: value('washes') });
    body.append('on', '0'); body.append('on', '1');
    expect(where(await post('/noter/enregistrer', body))).toContain('2 actions enregistrées');
    expect((await env.STATE.get('pickup:pins:2026-11-30', 'json')).returnedAt).toBe(TODAY);
    expect((await env.STATE.get('lotwash:pins:2026-11-30', 'json')).total).toBe(60);
  });

  it('corrige le stock au placard', async () => {
    const page = await (await post('/noter', { who: 'menage', text: 'Plus que 5 torchons' })).text();
    const value = page.match(/name="value_0" value="([^"]+)"/)[1];
    await save({ on: '0', kind_0: 'stock', value_0: value });
    expect((await loadState(env)).plans[0].stockNow.clean.torchon).toBe(5);
  });

  it('refuse les valeurs falsifiées mais garde le message', async () => {
    for (const [i, [k, v]] of [['picked', 'pins|2026-11-30|2030-01-01'], ['stock', 'pins|inconnu|3'], ['washes', 'pins|2020-01-01|m18*2'], ['cleaned', '999:2026-12-03'], ['autre', 'x']].entries()) {
      expect(where(await save({ mid: `message00${i}0`, on: '0', kind_0: k, value_0: v }))).toContain('Message noté, mais');
    }
    expect(await loadMessages(env)).toHaveLength(5);
  });

  it('message gardé seul, puis ménage confirmé et annulé depuis le fil', async () => {
    expect(where(await save({}))).toContain('Message gardé');
    await post('/noter/menage', { key: `1:${TODAY}`, back: '/' });
    expect(await html('/')).toContain('Annuler « terminé »');
    await post('/noter/menage', { key: `1:${TODAY}`, back: '/', undo: '1' });
    expect(await html('/')).not.toContain('Annuler « terminé »');
  });
});

describe('photos', () => {
  it('retire les métadonnées et refuse ce qui n’est pas un JPEG', async () => {
    expect(stripJpeg(JPEG).includes('SECRET')).toBe(false);
    expect(() => stripJpeg(Buffer.from('<svg onload=alert(1)>'))).toThrow(/JPEG/);
    expect(() => stripJpeg(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]))).toThrow(/abîmée/);
  });

  it('jointe à une tâche, affichée, supprimée', async () => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ mid: 'message0009', who: 'menage', text: 'x', on: '0', kind_0: 'task', title_0: 'Réparer : évier', type_0: 'reparation', due_0: 'none' })) f.append(k, v);
    f.append('photo', new File([JPEG], 'p.jpg', { type: 'image/jpeg' }));
    await post('/noter/enregistrer', f);
    const [t] = await loadTasks(env);
    expect(t.photos).toHaveLength(1);
    const res = await ui(`/photo?n=${t.photos[0]}`);
    expect([res.status, res.headers.get('content-type')]).toEqual([200, 'image/jpeg']);
    expect((await ui('/photo?n=../state.json')).status).toBe(404);
    await post('/tache/photo/supprimer', { id: t.id, photo: t.photos[0] });
    expect(readdirSync(env.PHOTOS)).toEqual([]);
  });

  it('purge après six mois, sauf celles des tâches en cours', async () => {
    const [a, b, c] = [await savePhoto(env, new File([JPEG], 'a')), await savePhoto(env, new File([JPEG], 'b')), await savePhoto(env, new File([JPEG], 'c'))];
    const old = new Date('2026-01-01');
    for (const n of [a, b]) utimesSync(join(env.PHOTOS, n), old, old);
    expect(purgePhotos(env, new Set([a]), Date.now())).toBe(1);
    expect(readdirSync(env.PHOTOS).sort()).toEqual([a, c].sort());
  });
});

describe('rupture', () => {
  it('compare les achats et crée la tâche', async () => {
    const cfg = config({ sites: [site('pins', { stock: { ...site().stock, torchon: 5 } })] });
    await env.STATE.put(CONFIG_KEY, JSON.stringify(cfg));
    expect(await html('/stock')).toContain('/stock/rupture?site=pins&article=torchon');
    const page = await html('/stock/rupture?site=pins&article=torchon');
    expect(page).toMatch(/Il manquera \d+ torchons? le/);
    const qty = page.match(/name="qty" value="(\d+)"/)[1];
    await post('/stock/rupture', { site: 'pins', article: 'torchon', qty });
    expect((await loadTasks(env))[0]).toMatchObject({ type: 'achat', due: { kind: 'date' } });
    expect((await loadTasks(env))[0].title).toContain(`Acheter ${qty} torchon`);
    // L'achat conseillé suffit vraiment
    cfg.sites[0].stock.torchon += Number(qty);
    await env.STATE.put(CONFIG_KEY, JSON.stringify(cfg));
    expect(await html('/stock/rupture?site=pins&article=torchon')).toContain('Pas de rupture prévue');
  });
});

describe('rappels', () => {
  it('une notification par jour, à partir de l’heure choisie', async () => {
    const cfg = config();
    cfg.general.ha.service = 'notify.mobile_app_test';
    await env.STATE.put(CONFIG_KEY, JSON.stringify(cfg));
    env.SUPERVISOR_TOKEN = 't';
    await saveTask(env, { title: 'Changer l’ampoule', due: { kind: 'date', date: '2026-12-04' } });
    await saveTask(env, { title: 'Plus tard', due: { kind: 'date', date: '2026-12-20' } });
    expect(await runTasks(env, new Date(`${TODAY}T06:00:00Z`))).toEqual({ reminded: 0 });
    expect(await runTasks(env, new Date(`${TODAY}T09:00:00Z`))).toEqual({ reminded: 1 });
    expect(await runTasks(env, new Date(`${TODAY}T10:00:00Z`))).toEqual({ reminded: 0 });
    expect(notified.map((n) => n.message)).toEqual(['Changer l’ampoule']);
    await post('/taches/reglages', { remindHour: '9' });
    expect(await html('/logement')).toContain('désactivés');
  });
});

it('toutes les anciennes adresses répondent encore', async () => {
  await env.STATE.put(CONFIG_KEY, JSON.stringify(config({ properties: { 10: property('10') } })));
  for (const p of ['/', '/planning', '/stock', '/stock?vue=lots', '/stock?vue=stats', '/stock/inventaire', '/menage', '/menage/intervenants', '/menage/absences', '/configuration', '/lieux', '/logements', '/articles', '/calculs', '/configuration/menage', '/configuration/suivi-sms', '/calendrier', '/reglages', '/journal', '/sms', '/taches', '/taches/reglages', '/tache/nouvelle', '/noter', '/messages', '/logement']) {
    const res = await ui(p);
    expect([p, res.status]).toEqual([p, 200]);
    expect(await res.text()).not.toContain('Page introuvable');
  }
});

it('les nouveaux réglages ne sont jamais écrits dans « config »', () => {
  for (const f of ['tasks.js', 'tasksRun.js', 'uiTasks.js']) expect(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')).not.toContain('saveConfig');
});
