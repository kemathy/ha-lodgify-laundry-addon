// Photos jointes aux tâches : fichiers JPEG dans /data/photos, réduits par le navigateur.
// Les métadonnées (position GPS, appareil, date) sont retirées avant l'écriture.

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { newId } from './tasks.js';

const NAME = /^[a-z0-9-]+\.jpg$/;
export const PHOTO_DAYS = 183;

/** JPEG sans ses blocs APP1 à APP15 ni ses commentaires. Lève une erreur si ce n'est pas un JPEG. */
export function stripJpeg(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('Photo illisible : seul le format JPEG est accepté');
  const parts = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) throw new Error('Photo abîmée');
    const marker = buf[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    // Début de l'image : le reste est copié tel quel, jusqu'à la fin de l'image
    if (marker === 0xda) {
      const end = buf.lastIndexOf(Buffer.from([0xff, 0xd9]));
      parts.push(buf.subarray(i, end > i ? end + 2 : buf.length));
      return Buffer.concat(parts);
    }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) throw new Error('Photo abîmée');
    if (!((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe)) parts.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  throw new Error('Photo abîmée');
}

export async function savePhoto(env, file) {
  if (!env.PHOTOS) throw new Error('Photos indisponibles');
  const data = stripJpeg(Buffer.from(await file.arrayBuffer()));
  mkdirSync(env.PHOTOS, { recursive: true });
  const name = `${newId()}.jpg`;
  writeFileSync(join(env.PHOTOS, name), data);
  return name;
}

export function readPhoto(env, name) {
  if (!env.PHOTOS || !NAME.test(name ?? '')) return null;
  const p = join(env.PHOTOS, name);
  return existsSync(p) ? readFileSync(p) : null;
}

export function deletePhoto(env, name) {
  if (env.PHOTOS && NAME.test(name ?? '') && existsSync(join(env.PHOTOS, name))) unlinkSync(join(env.PHOTOS, name));
}

/** Supprime les photos de plus de six mois. Les tâches en cours gardent les leurs. */
export function purgePhotos(env, keep = new Set(), now = Date.now()) {
  if (!env.PHOTOS || !existsSync(env.PHOTOS)) return 0;
  let n = 0;
  for (const name of readdirSync(env.PHOTOS).filter((f) => NAME.test(f) && !keep.has(f))) {
    const p = join(env.PHOTOS, name);
    if (now - statSync(p).mtimeMs > PHOTO_DAYS * 864e5) { unlinkSync(p); n += 1; }
  }
  return n;
}
