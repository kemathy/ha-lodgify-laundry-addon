import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleIngress } from '../src/app.js';
import { CONFIG_KEY } from '../src/config.js';
import { FileStore } from '../src/store.js';
import { loadTask, saveTask, setStatus } from '../src/tasks.js';
import { discover, loadLink, loadSettings, loadStatus, needsAttention, normalizeSettings, saveSettings, syncTodoist } from '../src/todoist.js';
import { config, site } from './fixtures.js';
import { raw } from './helpers.js';

const TODAY = '2026-12-03';
let env; let bookings; let td;

/** Faux Todoist : mêmes adresses, idempotence par uuid, tâches terminées invisibles. */
function fakeTodoist() {
  const s = { tasks: new Map(), uuids: new Map(), calls: [], fail: null, lose: false, refuse: null, premium: true, n: 1,
    projects: [
      { id: 'inbox', name: 'Boîte de réception', child_order: 0, inbox_project: true },
      { id: 'pGite', name: 'Gîte des Pins', child_order: 1 },
      { id: 'pSub', name: 'Travaux', child_order: 1, parent_id: 'pGite' },
      { id: 'pOld', name: 'Archivé', child_order: 3, is_archived: true },
    ],
    sections: [{ id: 'sCour', project_id: 'pGite', name: 'Courant', section_order: 1 }, { id: 'sDel', project_id: 'pGite', name: 'Supprimée', section_order: 2, is_deleted: true }] };
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status });
  s.handle = async (url, init) => {
    expect(init.headers.authorization).toBe('Bearer jeton');
    s.calls.push(`${init.method} ${url.pathname}`);
    if (s.fail) return json({}, s.fail);
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/sync') {
      const f = new URLSearchParams(init.body);
      if (f.get('resource_types')) return json({ projects: s.projects, sections: s.sections, labels: [{ id: 1, name: 'gite' }], user: { is_premium: s.premium, inbox_project_id: 'inbox', email: 'alice@example.org' } });
      const sync_status = {}; const temp_id_mapping = {};
      for (const c of JSON.parse(f.get('commands'))) {
        if (s.refuse) { sync_status[c.uuid] = { error: s.refuse, http_code: 400 }; continue; }
        sync_status[c.uuid] = 'ok';
        if (s.uuids.has(c.uuid)) { if (c.temp_id) temp_id_mapping[c.temp_id] = s.uuids.get(c.uuid); continue; }
        let id = c.args.id;
        if (c.type === 'item_add') { id = `t${s.n}`; s.n += 1; s.tasks.set(id, { id, checked: false, ...c.args }); temp_id_mapping[c.temp_id] = id; }
        if (c.type === 'item_update') Object.assign(s.tasks.get(id), c.args);
        if (c.type === 'item_close') s.tasks.get(id).checked = true;
        if (c.type === 'item_uncomplete') s.tasks.get(id).checked = false;
        s.uuids.set(c.uuid, id);
      }
      if (s.lose) { s.lose = false; throw new TypeError('connexion coupée'); }
      return json({ sync_status, temp_id_mapping });
    }
    if (path === '/tasks/completed/by_completion_date') return json({ items: [...s.tasks.values()].filter((t) => t.checked), next_cursor: null });
    if (path === '/tasks') return json({ results: [...s.tasks.values()].filter((t) => !t.checked && t.project_id === url.searchParams.get('project_id')), next_cursor: null });
    const t = s.tasks.get(path.split('/')[2]);
    return t && !t.checked ? json(t) : json({}, 404);
  };
  return s;
}

const req = (path, init) => handleIngress(new Request(`http://ingress${path}`, init), env, { user: 'Hôte' });
const html = async (path) => (await req(path)).text();
const post = async (path, fields = {}) => { const r = await req(path, { method: 'POST', body: new URLSearchParams(fields) }); await env.todoistRun; return decodeURIComponent(r.headers.get('location')); };
const live = async (over = {}) => { await discover(env); return saveSettings(env, { mode: 'live', dest: 's:sCour', ...over }); };
const add = (t) => saveTask(env, { title: 'Changer l’ampoule', type: 'reparation', due: { kind: 'none' }, createdAt: new Date(Date.now() + 1000).toISOString(), ...t });
const only = () => { expect(td.tasks.size).toBe(1); return [...td.tasks.values()][0]; };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T13:00:00Z`) });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  bookings = [raw(1, '2026-11-28', TODAY), raw(2, '2026-12-08', '2026-12-10'), raw(3, '2026-12-14', '2026-12-18')];
  td = fakeTodoist();
  vi.stubGlobal('fetch', async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'api.todoist.com') return td.handle(url, init);
    if (url.pathname === '/v2/properties') return new Response(JSON.stringify({ items: [{ id: 10, name: 'Gîte des Pins' }] }));
    if (url.hostname !== 'api.lodgify.com') throw new Error(`appel inattendu : ${url.hostname}`);
    const f = url.searchParams.get('stayFilter');
    return new Response(JSON.stringify({ items: bookings.filter((b) => (f === 'Current' ? b.arrival <= TODAY && b.departure > TODAY : f === 'Upcoming' ? b.arrival > TODAY : b.departure === url.searchParams.get('stayFilterDate'))) }));
  });
  env = { STATE: new FileStore(), TZ: 'Europe/Paris', LODGIFY_API_KEY: 'x', BREVO_API_KEY: 'x', TODOIST_API_TOKEN: 'jeton' };
  await env.STATE.put(CONFIG_KEY, JSON.stringify(config({ sites: [site('pins')] })));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('connexion et choix du projet', () => {
  it('sans jeton : explique la marche à suivre et n’appelle rien', async () => {
    env.TODOIST_API_TOKEN = '';
    expect(await html('/todoist')).toContain('Jeton API Todoist');
    await syncTodoist(env);
    expect(td.calls).toEqual([]);
  });

  it('propose la découverte, puis projets, sous-projets et sections vivants', async () => {
    let p = await html('/todoist');
    expect(p).toContain('Découvrir mes projets');
    expect(td.calls).toEqual([]);
    expect(await post('/todoist/decouvrir')).toContain('3 projets trouvés, 1 section');
    p = await html('/todoist');
    expect(p).toContain('value="p:pGite"');
    expect(p).toContain('Gîte des Pins › Courant');
    expect(p).toContain('Gîte des Pins / Travaux');
    expect(p).not.toMatch(/Archivé|Supprimée</);
    // Aucune donnée du compte n'est conservée
    expect(JSON.stringify([...env.STATE.data.values()])).not.toContain('alice@');
  });

  it('refuse la mise en service sans destination, et enregistre le choix', async () => {
    await discover(env);
    expect(await post('/todoist', { mode: 'live', dest: '' })).toContain('Choisis d’abord');
    expect((await loadSettings(env)).mode).toBe('off');
    await post('/todoist', { mode: 'live', dest: 's:sCour', labels: '@gite, urgent', achat_dest: 'p:pSub', achat_send: 'auto' });
    const s = await loadSettings(env);
    expect(s).toMatchObject({ mode: 'live', dest: 's:sCour', labels: ['gite', 'urgent'] });
    expect(s.types.achat.dest).toBe('p:pSub');
    expect(await html('/logement')).toContain('Gîte des Pins, Courant');
  });

  it('jeton refusé : message clair, signalé tout de suite', async () => {
    td.fail = 401;
    expect(await post('/todoist/decouvrir')).toContain('refuse le jeton');
    td.fail = null; await live(); td.fail = 401; await add();
    await expect(syncTodoist(env)).rejects.toThrow('jeton');
    expect(needsAttention(await loadStatus(env))).toBe(true);
    expect(await html('/taches')).toContain('refuse le jeton');
  });

  it('nettoie des réglages abîmés', () => {
    const s = normalizeSettings({ mode: 'x', dest: 'javascript:1', types: { achat: { time: '99:99', before: 'abc', reminder: true } } });
    expect(s).toMatchObject({ mode: 'off', dest: '' });
    expect(s.types.achat).toMatchObject({ time: '', before: 2, reminder: false });
  });
});

describe('envoi', () => {
  it('crée la tâche dans la section choisie, une seule fois', async () => {
    await live(); const t = await add();
    await syncTodoist(env); await syncTodoist(env);
    expect(only()).toMatchObject({ content: 'Changer l’ampoule', project_id: 'pGite', section_id: 'sCour', labels: ['gite'], due: { date: TODAY }, priority: 3 });
    expect(await html(`/tache?id=${t.id}`)).toContain('app.todoist.com/app/task/t1');
  });

  it('part dès la création depuis l’interface', async () => {
    await live(); vi.setSystemTime(Date.now() + 5000);
    await post('/tache', { title: 'Acheter du sel', type: 'achat', dueKind: 'arrival' });
    // Veille de l'arrivée du 8 ; date prévue deux jours avant
    expect(only()).toMatchObject({ deadline: { date: '2026-12-07' }, due: { date: '2026-12-05' } });
  });

  it('formule gratuite : échéance dans la description, pas de champ refusé', async () => {
    td.premium = false; await live(); await add({ due: { kind: 'date', date: '2026-12-09' } });
    await syncTodoist(env);
    expect(only().deadline).toBeUndefined();
    expect(only().description).toContain('Échéance : ');
  });

  it('rodage et désactivé : rien ne part', async () => {
    for (const mode of ['test', 'off']) { await live({ mode }); await add(); await syncTodoist(env); }
    expect(td.tasks.size).toBe(0);
    await live({ mode: 'test' });
    expect(await html('/todoist')).toContain('Ce qui serait envoyé');
  });

  it('les tâches antérieures attendent un envoi demandé', async () => {
    await add({ createdAt: '2026-12-01T10:00:00Z' }); await live(); await syncTodoist(env);
    expect(td.tasks.size).toBe(0);
    expect(await html('/todoist')).toContain('Envoyer cette tâche');
    await post('/todoist/tout');
    expect(td.tasks.size).toBe(1);
  });

  it('envoi à la demande vers une autre destination', async () => {
    await live(); const t = await add({ type: 'amelioration' }); await syncTodoist(env);
    expect(td.tasks.size).toBe(0);
    await post('/todoist/envoyer', { id: t.id, dest: 'p:pSub' });
    expect(only()).toMatchObject({ project_id: 'pSub' });
    expect(only().section_id).toBeUndefined();
  });

  it('« garder ici seulement » n’envoie jamais', async () => {
    const t = await add(); await live(); await post('/todoist/garder', { id: t.id });
    await syncTodoist(env);
    expect(td.tasks.size).toBe(0);
  });

  it('réponse perdue : aucun doublon, même si Todoist a oublié l’uuid', async () => {
    await live(); const t = await add(); td.lose = true;
    await expect(syncTodoist(env)).rejects.toThrow('injoignable');
    expect((await loadLink(env, t.id)).pending.uuid).toBeTruthy();
    td.uuids.clear();
    await syncTodoist(env);
    only(); expect((await loadLink(env, t.id)).todoistId).toBe('t1');
  });

  it('refus de Todoist : signalé, sans insister', async () => {
    await live(); const t = await add(); td.refuse = 'Invalid'; await syncTodoist(env);
    const n = td.calls.length; await syncTodoist(env);
    expect(td.calls.length).toBe(n);
    expect(await html(`/tache?id=${t.id}`)).toContain('Todoist a refusé : Invalid');
    td.refuse = null; await post('/todoist/envoyer', { id: t.id }); only();
  });

  it('destination supprimée : rien ne part ailleurs, et c’est signalé', async () => {
    await live(); td.sections = []; await discover(env); await add(); await syncTodoist(env);
    expect(td.tasks.size).toBe(0);
    expect((await loadStatus(env)).error).toContain('n’existe plus');
  });
});

describe('suivi', () => {
  let t;
  beforeEach(async () => { await live(); t = await add(); await syncTodoist(env); });

  it('terminée ici, puis rouverte', async () => {
    await setStatus(env, t.id, 'done'); await syncTodoist(env); expect(only().checked).toBe(true);
    await setStatus(env, t.id, 'open'); await syncTodoist(env); expect(only().checked).toBe(false);
    await syncTodoist(env); expect((await loadTask(env, t.id)).status).toBe('open');
  });

  it('terminée dans Todoist', async () => {
    only().checked = true; await syncTodoist(env);
    expect(await loadTask(env, t.id)).toMatchObject({ status: 'done' });
  });

  it('date changée dans Todoist, reprise ici sans être renvoyée', async () => {
    only().due = { date: '2026-12-11T09:00:00' }; await syncTodoist(env);
    expect((await loadTask(env, t.id)).date).toBe('2026-12-11');
    await syncTodoist(env); expect(only().due.date).toBe('2026-12-11T09:00:00');
  });

  it('date changée des deux côtés : celle saisie ici l’emporte', async () => {
    only().due = { date: '2026-12-11' };
    await post('/tache/date', { id: t.id, date: '2026-12-12' });
    expect(only().due.date).toBe('2026-12-12');
    expect((await loadTask(env, t.id)).date).toBe('2026-12-12');
  });

  it('titre modifié et échéance déplacée avec la réservation', async () => {
    await saveTask(env, { ...await loadTask(env, t.id), title: 'Nouveau titre', due: { kind: 'arrival' } });
    await syncTodoist(env);
    expect(only()).toMatchObject({ content: 'Nouveau titre', deadline: { date: '2026-12-07' } });
    bookings[1].arrival = '2026-12-09'; vi.setSystemTime(Date.now() + 3600e3);
    await syncTodoist(env); expect(only().deadline.date).toBe('2026-12-08');
  });

  it('une tâche en retard ne provoque pas d’envoi chaque jour', async () => {
    await saveTask(env, { ...await loadTask(env, t.id), due: { kind: 'date', date: '2026-12-04' } }); await syncTodoist(env);
    vi.setSystemTime(new Date('2026-12-06T13:00:00Z')); td.calls = []; await syncTodoist(env); td.calls = [];
    vi.setSystemTime(new Date('2026-12-06T14:00:00Z')); await syncTodoist(env);
    expect(td.calls.filter((c) => c.startsWith('POST'))).toEqual([]);
    expect(only().deadline.date).toBe('2026-12-04');
  });

  it('supprimée dans Todoist : détachée après trois absences, gardée ici', async () => {
    td.tasks.clear();
    for (let i = 0; i < 3; i += 1) await syncTodoist(env);
    expect((await loadLink(env, t.id)).state).toBe('gone');
    expect((await loadTask(env, t.id)).status).toBe('open');
  });

  it('panne passagère : signalée seulement après 24 h, et rien n’est perdu', async () => {
    td.fail = 503; await expect(syncTodoist(env)).rejects.toThrow('503');
    const s = await loadStatus(env);
    expect(needsAttention(s)).toBe(false); expect(needsAttention(s, Date.now() + 25 * 3600e3)).toBe(true);
    td.fail = null; await syncTodoist(env); expect((await loadStatus(env)).error).toBeNull();
  });
});
