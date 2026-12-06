import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FileStore } from '../src/store.js';

describe('magasin fichier', () => {
  it('lit, écrit, liste par préfixe et supprime', async () => {
    const s = new FileStore();
    await s.put('a:1', JSON.stringify({ x: 1 }));
    await s.put('a:2', 'deux');
    await s.put('b:1', 'autre');
    expect(await s.get('a:1', 'json')).toEqual({ x: 1 });
    expect(await s.get('a:2')).toBe('deux');
    expect((await s.list({ prefix: 'a:' })).keys.map((k) => k.name)).toEqual(['a:1', 'a:2']);
    await s.delete('a:1');
    expect(await s.get('a:1')).toBeNull();
  });

  it('fait expirer les clés', async () => {
    let t = 1_000_000;
    const s = new FileStore(null, { now: () => t });
    await s.put('k', 'v', { expirationTtl: 60 });
    expect(await s.get('k')).toBe('v');
    t += 61_000;
    expect(await s.get('k')).toBeNull();
    expect((await s.list({ prefix: '' })).keys).toEqual([]);
  });

  it('persiste sur disque et relit au démarrage', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'laundry-')), 'sub', 'state.json');
    const s = new FileStore(file);
    await s.put('config', '{"a":1}');
    s.flush();
    expect(JSON.parse(readFileSync(file, 'utf8')).config.v).toBe('{"a":1}');
    expect(await new FileStore(file).get('config', 'json')).toEqual({ a: 1 });
  });
});
