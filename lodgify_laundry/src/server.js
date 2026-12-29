// Serveurs HTTP du module et passage horaire.
//
// - Port 8099 (Ingress) : l'interface, accessible uniquement via Home Assistant,
//   qui authentifie l'utilisateur et transmet la requête depuis 172.30.32.2.
// - Port 8100 : le calendrier par abonnement (jeton par abonné). Joignable par
//   Home Assistant sur le réseau interne ; sur le réseau local seulement si le
//   port est activé dans l'onglet Réseau du module.

import { createServer } from 'node:http';
import { handleCalendar, handleIngress, runScheduled } from './app.js';
import { processCleaning } from './cleaningRun.js';
import { loadConfig } from './config.js';
import { runTasks } from './tasksRun.js';
import { syncTodoist } from './todoist.js';

const INGRESS_PEERS = new Set(['172.30.32.2', '::ffff:172.30.32.2']);
const MAX_BODY = 1024 * 1024;

/** Requête Node → Request (API Fetch). */
async function toRequest(req, origin) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new Error('Requête trop volumineuse');
    chunks.push(c);
  }
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
  return new Request(new URL(req.url, origin), { method: req.method, headers, body });
}

const INGRESS_PATH = /^\/api\/hassio_ingress\/[A-Za-z0-9_-]+$/;

/**
 * Préfixe Ingress de la requête. X-Ingress-Path disparaît avec Home Assistant 2027.12,
 * remplacé par X-Forwarded-Prefix (même valeur, depuis 2026.12). L'ancien en-tête reste
 * lu en premier : avant 2026.12, le nouveau peut venir du navigateur. Toute valeur qui
 * n'a pas la forme attendue est ignorée.
 */
export function ingressBase(headers) {
  for (const name of ['x-ingress-path', 'x-forwarded-prefix']) {
    const v = String(headers[name] || '').replace(/\/$/, '');
    if (INGRESS_PATH.test(v)) return v;
  }
  return '';
}

/**
 * Ingress sert l'interface sous un préfixe (/api/hassio_ingress/<jeton>) qu'il
 * retire avant de transmettre : on le remet dans les liens, formulaires et
 * redirections, écrits en chemins absolus dans l'interface.
 */
export function withIngressPath(html, base) {
  if (!base) return html;
  return html.replace(/(\s(?:href|action|formaction|src))="\/(?!\/)/g, `$1="${base}/`);
}

async function send(res, response, base = '') {
  const headers = Object.fromEntries(response.headers);
  if (base && headers.location?.startsWith('/')) headers.location = base + headers.location;
  let body = Buffer.from(await response.arrayBuffer());
  if (base && (headers['content-type'] || '').startsWith('text/html')) {
    body = Buffer.from(withIngressPath(body.toString('utf8'), base));
    headers['content-length'] = String(body.length);
  }
  res.writeHead(response.status, headers);
  res.end(body);
}

const decode = (v) => {
  try { return v ? decodeURIComponent(v) : ''; } catch { return v; }
};

export function ingressServer(env, { calendarBase, calendarLan, allowAnyPeer = false } = {}) {
  return createServer(async (req, res) => {
    try {
      if (!allowAnyPeer && !INGRESS_PEERS.has(req.socket.remoteAddress)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Accès réservé à Home Assistant (Ingress)');
        return;
      }
      const base = ingressBase(req.headers);
      const user = decode(req.headers['x-remote-user-display-name']) || decode(req.headers['x-remote-user-name']) || 'Home Assistant';
      const request = await toRequest(req, 'http://ingress');
      await send(res, await handleIngress(request, env, { user, calendarBase, calendarLan }), base);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`Erreur : ${err.message}`);
    }
  });
}

export function calendarServer(env) {
  return createServer(async (req, res) => {
    try {
      await send(res, await handleCalendar(await toRequest(req, 'http://calendar'), env));
    } catch (err) {
      console.error(err);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
}

/** Un passage au début de chaque heure (et un peu après le démarrage). */
export function startScheduler(env, { firstDelayMs = 30_000, cleaningEveryMs = 10 * 60_000 } = {}) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await runScheduled(env, new Date());
    } catch (err) {
      console.error('Passage en échec :', err.message);
    }
    try {
      if ((await loadConfig(env)).sites.length) await processCleaning(env, new Date());
    } catch (err) {
      console.error('Ménage en échec :', err.message);
    }
    try {
      if ((await loadConfig(env)).sites.length) await runTasks(env, new Date());
    } catch (err) {
      console.error('Tâches en échec :', err.message);
    }
    try {
      await syncTodoist(env);
    } catch (err) {
      console.error('Todoist en échec :', err.message);
    } finally {
      running = false;
    }
  };
  const first = setTimeout(run, firstDelayMs);
  let hourly;
  const toNextHour = () => 3_600_000 - (Date.now() % 3_600_000) + 5_000;
  const align = setTimeout(() => { run(); hourly = setInterval(run, 3_600_000); }, toNextHour());
  // Ménage : rappels SMS, nouveaux essais et alertes, toutes les 10 minutes
  let cleaningBusy = false;
  const cleaning = setInterval(async () => {
    if (cleaningBusy || running) return;
    cleaningBusy = true;
    try {
      const config = await loadConfig(env);
      if (config.sites.length) await processCleaning(env, new Date());
    } catch (err) {
      console.error('Ménage en échec :', err.message);
    }
    try {
      await syncTodoist(env, { maxAgeMs: 70 * 60 * 1000 });
    } catch (err) {
      console.error('Todoist en échec :', err.message);
    } finally {
      cleaningBusy = false;
    }
  }, cleaningEveryMs);
  return () => { clearTimeout(first); clearTimeout(align); clearInterval(hourly); clearInterval(cleaning); };
}
