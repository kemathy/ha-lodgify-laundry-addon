import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA_SCHEMA, dailyBackup, listBackups, openStore, recoveryText, SCHEMA_KEY } from '../src/backup.js';
import { FileStore } from '../src/store.js';

const at = (d, h = 8) => new Date(`2027-01-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00Z`);
const state = (v) => JSON.stringify({ config: { v, e: null } });
let dir;
let file;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'laundry-bk-'));
  file = join(dir, 'state.json');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('protection des données', () => {
  it('première installation : ni copie ni reprise, version notée', async () => {
    const r = await openStore(file, { version: '3.20.0', now: at(1) });
    expect([r.backup, r.recovery]).toEqual([null, null]);
    expect(await r.store.get(SCHEMA_KEY, 'json')).toMatchObject({ schema: DATA_SCHEMA, app: '3.20.0', from: null });
    r.store.flush();
  });

  it('copie les données avant une nouvelle version, une seule fois', async () => {
    writeFileSync(file, state('avant'));
    const a = await openStore(file, { version: '3.20.0', now: at(1) });
    expect(readFileSync(a.backup, 'utf8')).toBe(state('avant'));
    a.store.flush();
    const b = await openStore(file, { version: '3.20.0', now: at(2) });
    expect(b.backup).toBeNull();
    expect((await openStore(file, { version: '4.0.0', now: at(3) })).backup).toContain('avant-4.0.0');
  });

  it('une copie par jour, trois gardées, sans toucher aux copies de version', async () => {
    writeFileSync(file, state('x'));
    const { store } = await openStore(file, { version: '3.20.0', now: at(1) });
    for (let d = 1; d <= 6; d += 1) {
      expect(dailyBackup(store, at(d))).toBeTruthy();
      expect(dailyBackup(store, at(d, 20))).toBeNull();
    }
    const list = listBackups(file);
    expect(list.filter((b) => b.kind === 'jour').map((b) => b.at.slice(0, 10))).toEqual(['2027-01-06', '2027-01-05', '2027-01-04']);
    expect(list.filter((b) => b.kind === 'version').length).toBe(1);
  });

  it.each([['tronqué', '{"config":{"v":"a'], ['vide', ''], ['inattendu', '[]'], ['entrée invalide', '{"config":{"x":1}}']])('fichier %s : mis de côté et dernière copie lisible reprise', async (_, bad) => {
    writeFileSync(file, state('bon'));
    const { store } = await openStore(file, { version: '3.20.0', now: at(1) });
    dailyBackup(store, at(2));
    dailyBackup(store, at(3));
    writeFileSync(listBackups(file)[0].path, 'copie abîmée aussi');
    writeFileSync(file, bad);
    const r = await openStore(file, { version: '3.20.0', now: at(4) });
    expect(await r.store.get('config')).toBe('bon');
    expect(r.recovery.at.slice(0, 10)).toBe('2027-01-02');
    expect(readFileSync(r.recovery.aside, 'utf8')).toBe(bad);
    expect(recoveryText(r.recovery)).toContain('copie du 02/01/2027');
  });

  it('fichier illisible sans copie : départ à vide, mais original conservé', async () => {
    writeFileSync(file, 'illisible');
    const r = await openStore(file, { version: '3.20.0', now: at(1) });
    expect(r.recovery.restored).toBeNull();
    expect(readFileSync(r.recovery.aside, 'utf8')).toBe('illisible');
    expect(existsSync(file)).toBe(false);
    expect(recoveryText(r.recovery)).toContain('Restaure une sauvegarde');
    r.store.flush();
  });

  it('le magasin refuse d’ouvrir un fichier illisible au lieu de l’écraser', () => {
    writeFileSync(file, 'illisible');
    expect(() => new FileStore(file)).toThrow(/impossible/);
    expect(readFileSync(file, 'utf8')).toBe('illisible');
  });

  it('données d’une version plus récente : rien n’est supprimé, le schéma ne recule pas', async () => {
    writeFileSync(file, JSON.stringify({ 'task:1': { v: '{}', e: null }, [SCHEMA_KEY]: { v: JSON.stringify({ schema: 7, app: '5.0.0' }), e: null } }));
    const { store } = await openStore(file, { version: '3.20.0', now: at(1) });
    expect(await store.get('task:1')).toBe('{}');
    expect((await store.get(SCHEMA_KEY, 'json')).schema).toBe(7);
    store.flush();
  });

  it('écriture impossible : données gardées en mémoire, nouvel essai', async () => {
    vi.useFakeTimers();
    try {
      const s = new FileStore(file);
      const flush = vi.spyOn(s, 'flush').mockImplementationOnce(() => { s.timer = null; throw new Error('ENOSPC'); });
      await s.put('a', '1');
      vi.advanceTimersByTime(300);
      expect(existsSync(file)).toBe(false);
      vi.advanceTimersByTime(30_000);
      expect(flush).toHaveBeenCalledTimes(2);
      expect(JSON.parse(readFileSync(file, 'utf8')).a.v).toBe('1');
      expect(readdirSync(dir)).toEqual(['state.json']);
    } finally {
      vi.useRealTimers();
    }
  });
});

it('config.yaml et package.json portent la même version', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  expect(readFileSync(new URL('../config.yaml', import.meta.url), 'utf8')).toContain(`version: "${pkg}"`);
});
