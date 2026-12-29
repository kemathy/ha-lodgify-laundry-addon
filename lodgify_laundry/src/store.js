// Magasin clé-valeur persistant, dans un fichier JSON du dossier /data du module
// (sauvegardé avec Home Assistant). Même interface que celle utilisée par le
// reste du code : get, put (avec expiration), delete, list par préfixe.

import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Contenu du fichier → objet clé → { v, e }. Lève une erreur si ce n'est pas un magasin. */
export function parseStore(raw) {
  const data = JSON.parse(raw);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('contenu inattendu');
  for (const [k, rec] of Object.entries(data)) if (typeof rec?.v !== 'string') throw new Error(`entrée invalide : ${k}`);
  return data;
}

const RETRY_MS = 30_000;

export class FileStore {
  /**
   * @param file    chemin du fichier JSON (absent : magasin en mémoire seulement)
   * @param delayMs délai de regroupement des écritures sur disque
   */
  constructor(file = null, { delayMs = 200, now = () => Date.now() } = {}) {
    this.file = file;
    this.delayMs = delayMs;
    this.now = now;
    this.data = new Map(); // clé → { v: chaîne, e: expiration en ms ou null }
    this.timer = null;
    if (file) {
      try {
        for (const [k, rec] of Object.entries(parseStore(readFileSync(file, 'utf8')))) this.data.set(k, rec);
      } catch (err) {
        // Ne jamais repartir à vide sur un fichier présent : la première écriture l'effacerait
        if (err.code !== 'ENOENT') throw new Error(`Lecture de ${file} impossible : ${err.message}`);
      }
    }
  }

  alive(key) {
    const rec = this.data.get(key);
    if (!rec) return null;
    if (rec.e && rec.e <= this.now()) {
      this.data.delete(key);
      this.schedule();
      return null;
    }
    return rec;
  }

  async get(key, type) {
    const rec = this.alive(key);
    if (!rec) return null;
    return type === 'json' ? JSON.parse(rec.v) : rec.v;
  }

  /** expirationTtl : durée de vie en secondes ; expiration : date d'expiration (secondes depuis 1970). */
  async put(key, value, { expirationTtl, expiration } = {}) {
    const e = expirationTtl ? this.now() + expirationTtl * 1000 : expiration ? expiration * 1000 : null;
    this.data.set(key, { v: String(value), e });
    this.schedule();
  }

  async delete(key) {
    if (this.data.delete(key)) this.schedule();
  }

  async list({ prefix = '' } = {}) {
    const keys = [...this.data.keys()].filter((k) => k.startsWith(prefix) && this.alive(k)).sort().map((name) => ({ name }));
    return { keys, list_complete: true };
  }

  schedule(delayMs = this.delayMs) {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => {
      try {
        this.flush();
      } catch (err) {
        // Disque plein, par exemple : les données restent en mémoire, nouvel essai plus tard
        console.error(`Écriture de ${this.file} impossible, nouvel essai dans ${RETRY_MS / 1000} s :`, err.message);
        this.schedule(RETRY_MS);
      }
    }, delayMs);
  }

  /** Écriture atomique : fichier temporaire, écrit jusqu'au disque, puis renommage. */
  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    const fd = openSync(tmp, 'w');
    try {
      writeFileSync(fd, JSON.stringify(Object.fromEntries(this.data)));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, this.file);
  }
}
