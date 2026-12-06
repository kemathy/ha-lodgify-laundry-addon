// Magasin clé-valeur persistant, dans un fichier JSON du dossier /data du module
// (sauvegardé avec Home Assistant). Même interface que celle utilisée par le
// reste du code : get, put (avec expiration), delete, list par préfixe.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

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
        const raw = JSON.parse(readFileSync(file, 'utf8'));
        for (const [k, rec] of Object.entries(raw)) this.data.set(k, rec);
      } catch (err) {
        if (err.code !== 'ENOENT') console.error(`Lecture de ${file} impossible, départ à vide :`, err.message);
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

  schedule() {
    if (!this.file || this.timer) return;
    this.timer = setTimeout(() => this.flush(), this.delayMs);
  }

  /** Écriture atomique : fichier temporaire puis renommage. */
  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.data)));
    renameSync(tmp, this.file);
  }
}
