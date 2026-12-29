// Protection des données du module (/data/state.json).
//
// - Copie de sécurité avant la première utilisation des données par une nouvelle version.
// - Copie quotidienne, prise pendant que le module tourne.
// - Fichier illisible : mis de côté (jamais écrasé), puis reprise de la copie la
//   plus récente encore lisible.
// - Version du schéma notée dans le magasin. Les évolutions sont additives : aucune
//   clé existante n'est renommée ni supprimée, une version antérieure relit les données.

import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { FileStore, parseStore } from './store.js';

/** Version du schéma des données. À augmenter quand une version ajoute des clés. */
export const DATA_SCHEMA = 1;
export const SCHEMA_KEY = 'meta:schema';
const KEEP = { version: 5, jour: 3 };

const slug = (v) => String(v || 'inconnue').replace(/[^0-9A-Za-z.-]/g, '_').slice(0, 30);
const stamp = (now) => now.toISOString().slice(0, 19).replace(/:/g, '');
const dirOf = (file) => join(dirname(file), 'backups');

/** Copies existantes, de la plus récente à la plus ancienne. */
export function listBackups(file) {
  const dir = dirOf(file);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((name) => ({ name, m: name.match(/^state-(jour|version)-(\d{4}-\d{2}-\d{2}T\d{6})(?:-.*)?\.json$/) }))
    .filter((x) => x.m)
    .map(({ name, m }) => ({ name, path: join(dir, name), kind: m[1], at: m[2] }))
    .sort((a, b) => b.at.localeCompare(a.at) || b.name.localeCompare(a.name));
}

/** Copie écrite entièrement avant de prendre son nom définitif. */
function copyTo(file, target) {
  mkdirSync(dirname(target), { recursive: true });
  const tmp = `${target}.tmp`;
  copyFileSync(file, tmp);
  const fd = openSync(tmp, 'r+');
  try { fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(tmp, target);
}

function backup(file, kind, now, suffix = '') {
  const target = join(dirOf(file), `state-${kind}-${stamp(now)}${suffix}.json`);
  copyTo(file, target);
  for (const old of listBackups(file).filter((b) => b.kind === kind).slice(KEEP[kind])) unlinkSync(old.path);
  return target;
}

/** Copie du jour, une seule par date. Renvoie son chemin, ou null s'il n'y a rien à faire. */
export function dailyBackup(store, now = new Date()) {
  if (!store.file || !existsSync(store.file)) return null;
  const day = now.toISOString().slice(0, 10);
  if (listBackups(store.file).some((b) => b.kind === 'jour' && b.at.startsWith(day))) return null;
  store.flush();
  return backup(store.file, 'jour', now);
}

/** Met de côté un fichier illisible et reprend la copie lisible la plus récente. */
function recover(file, error, now) {
  const aside = join(dirOf(file), `state-illisible-${stamp(now)}.json`);
  mkdirSync(dirname(aside), { recursive: true });
  // En cas d'échec, l'erreur arrête le démarrage : mieux vaut un module arrêté que des données écrasées
  renameSync(file, aside);
  for (const b of listBackups(file)) {
    try {
      parseStore(readFileSync(b.path, 'utf8'));
    } catch {
      continue;
    }
    copyTo(b.path, file);
    return { error: error.message, aside, restored: b.name, at: b.at };
  }
  return { error: error.message, aside, restored: null, at: null };
}

/**
 * Ouvre le magasin en protégeant les données existantes.
 * @returns {{ store: FileStore, backup: string|null, recovery: object|null }}
 */
export async function openStore(file, { version = '', now = new Date() } = {}) {
  let recovery = null;
  if (existsSync(file)) {
    const raw = readFileSync(file, 'utf8');
    try {
      parseStore(raw);
    } catch (err) {
      recovery = recover(file, err, now);
    }
  }
  const store = new FileStore(file);
  const known = await store.get(SCHEMA_KEY, 'json').catch(() => null);
  let saved = null;
  if (existsSync(file) && known?.app !== version) {
    try {
      saved = backup(file, 'version', now, `-avant-${slug(version)}`);
    } catch (err) {
      console.error('Copie de sécurité impossible :', err.message);
    }
  }
  if (known?.schema > DATA_SCHEMA) console.warn(`Données écrites par une version plus récente (${known.app}) : ses nouveautés sont ignorées, rien n'est supprimé.`);
  if (known?.app !== version) {
    await store.put(SCHEMA_KEY, JSON.stringify({ schema: Math.max(DATA_SCHEMA, known?.schema ?? 0), app: version, from: known?.app ?? null, at: now.toISOString() }));
  }
  return { store, backup: saved, recovery };
}

/** Message pour le gérant après une reprise (journal du module et notification). */
export function recoveryText(r) {
  const day = r.at ? `${r.at.slice(8, 10)}/${r.at.slice(5, 7)}/${r.at.slice(0, 4)}` : '';
  return r.restored
    ? `Fichier de données illisible : copie du ${day} reprise. Vérifie le stock et les ramassages récents.`
    : 'Fichier de données illisible et aucune copie disponible : le module repart à vide. Restaure une sauvegarde Home Assistant.';
}
