// Non-régression : un fichier de données de la 3.19 donne exactement les mêmes stocks,
// ruptures, dates de retour, lots, coûts et ménages (voir test/reference/).

import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as app from '../src/app.js';
import * as config from '../src/config.js';
import * as planning from '../src/planning.js';
import * as stockexplorer from '../src/stockexplorer.js';
import * as lots from '../src/lots.js';
import * as cleaningRun from '../src/cleaningRun.js';
import { openStore, SCHEMA_KEY } from '../src/backup.js';
import { FileStore } from '../src/store.js';
import { saveMessage, saveSettings, saveTask, setCleanDone } from '../src/tasks.js';
import { compute } from './reference/compute.js';

const src = { app, config, planning, stockexplorer, lots, cleaningRun };
const REF = new URL('./reference/state-3.19.json', import.meta.url);
const expected = JSON.parse(readFileSync(new URL('./reference/result-3.19.json', import.meta.url), 'utf8'));

describe('référence 3.19', () => {
  let file;
  beforeEach(() => {
    vi.stubGlobal('fetch', () => { throw new Error('aucun appel réseau attendu'); });
    file = join(mkdtempSync(join(tmpdir(), 'laundry-ref-')), 'state.json');
    copyFileSync(REF, file);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('donne les mêmes résultats après la mise à jour', async () => {
    const { store } = await openStore(file, { version: '9.9.9' });
    expect(await compute(store, src)).toEqual(expected);
  });

  it('la référence couvre une rupture, une fermeture, des lots et des coûts', () => {
    expect(expected.lieux[0].ruptures.length).toBeGreaterThan(0);
    expect(expected.config.sites[0].closures.length).toBe(1);
    expect(expected.lieux[0].historique.length).toBe(2);
    expect(expected.lieux[0].projection.days.length).toBe(60);
  });

  it('retour arrière : toutes les clés de la 3.19 restent identiques, une seule est ajoutée', async () => {
    const before = JSON.parse(readFileSync(REF, 'utf8'));
    const { store } = await openStore(file, { version: '9.9.9' });
    store.flush();
    const after = JSON.parse(readFileSync(file, 'utf8'));
    expect(Object.keys(after).filter((k) => !(k in before))).toEqual([SCHEMA_KEY]);
    for (const k of Object.keys(before)) expect(after[k]).toEqual(before[k]);
    expect(await compute(new FileStore(file), src)).toEqual(expected);
  });

  it('tâches et messages ne changent ni le stock, ni les lots, ni la configuration', async () => {
    const { store } = await openStore(file, { version: '9.9.9' });
    const env = { STATE: store };
    await saveTask(env, { title: 'Réparer', due: { kind: 'arrival' }, propertyId: '10' });
    await saveMessage(env, { id: 'message0001', who: 'menage', text: 'x', at: '2027-01-15T10:00:00.000Z', actions: [], tasks: [] });
    await saveSettings(env, { remind: false, remindHour: 8 });
    await setCleanDone(env, '1:2027-01-15', { at: '2027-01-15T13:00:00.000Z' });
    expect(await compute(store, src)).toEqual(expected);
  });
});
