// Point d'entrée du module : lit les options Home Assistant, ouvre le magasin
// de données et démarre les serveurs et le passage horaire.

import { readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { dirname, join } from 'node:path';
import { handleNotificationAction, loadLog, saveHookEvents } from './app.js';
import { dailyBackup, openStore, recoveryText } from './backup.js';
import { listenActions, notifyRecovery, republishSensors } from './homeassistant.js';
import { loadConfig } from './config.js';
import { handleHookEvent, markHookSeen } from './brevoHook.js';
import { calendarServer, ingressServer, startScheduler } from './server.js';

const OPTIONS = process.env.OPTIONS_PATH || '/data/options.json';
const DATA = process.env.DATA_PATH || '/data/state.json';
const DEV = process.env.DEV === '1';
const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

let options = {};
try {
  options = JSON.parse(readFileSync(OPTIONS, 'utf8'));
} catch (err) {
  console.error(`Options illisibles (${OPTIONS}) :`, err.message);
}

const { store, backup, recovery } = await openStore(DATA, { version: VERSION });
console.log(`Lodgify Laundry ${VERSION}`);
if (backup) console.log(`Copie de sécurité avant mise à jour : ${backup}`);
if (recovery) console.error(recoveryText(recovery), `(${recovery.error} ; fichier mis de côté : ${recovery.aside})`);
const env = {
  STATE: store,
  PHOTOS: join(dirname(DATA), 'photos'),
  TZ: process.env.TZ || 'Europe/Paris',
  LODGIFY_API_KEY: options.lodgify_api_key || '',
  BREVO_API_KEY: options.brevo_api_key || '',
  TODOIST_API_TOKEN: (options.todoist_api_token || '').trim(),
  HC_PING_URL: (options.healthchecks_url || '').replace(/\/$/, ''),
  HC_CLEANING_URL: (options.healthchecks_menage_url || '').replace(/\/$/, ''),
  SUPERVISOR_TOKEN: process.env.SUPERVISOR_TOKEN || '',
};

if (!env.LODGIFY_API_KEY) console.error('Clé API Lodgify absente : la renseigner dans l\'onglet Configuration du module.');
if (!env.BREVO_API_KEY) console.error('Clé API Brevo absente : aucun mail ne pourra partir.');

const calendarUrl = (options.calendar_url || '').replace(/\/$/, '');
const calendarBase = calendarUrl || `http://${hostname()}:8100`;

ingressServer(env, { calendarBase, calendarLan: Boolean(calendarUrl), allowAnyPeer: DEV })
  .listen(8099, () => console.log('Interface (Ingress) sur le port 8099'));
calendarServer(env).listen(8100, () => console.log(`Calendrier sur le port 8100 (${calendarBase})`));
const stopScheduler = startScheduler(env);
// Boutons touchés dans les notifications de l'application Home Assistant
const stopActions = listenActions(env, (action) => handleNotificationAction(env, action), {
  // Événements des SMS relayés par l'automatisation HA (webhook Brevo), vérifiés par le module
  onSmsEvent: async (data) => {
    const r = await handleHookEvent(env, data, { loadLog, saveStatus: saveHookEvents });
    if (!r.ok) console.warn(`Suivi SMS : événement ignoré (${r.reason})`);
    else await markHookSeen(env).catch(() => {});
  },
  // Home Assistant vient de (re)démarrer : il a oublié les capteurs
  onConnect: async () => {
    const config = await loadConfig(env);
    if (recovery) await notifyRecovery(env, config, { message: recoveryText(recovery), key: recovery.aside }).catch((err) => console.error('Home Assistant :', err.message));
    if (config.general.ha.sensors) await republishSensors(env);
  },
});
if (env.SUPERVISOR_TOKEN) console.log('API Home Assistant disponible : notifications, événements et capteurs actifs');
// Copie quotidienne des données : peu après le démarrage, puis vérifiée toutes les heures
const daily = () => {
  try { dailyBackup(store); } catch (err) { console.error('Copie quotidienne impossible :', err.message); }
};
const firstBackup = setTimeout(daily, 60_000);
const backups = setInterval(daily, 3_600_000);
const stop = () => { stopScheduler(); stopActions(); clearTimeout(firstBackup); clearInterval(backups); };

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    stop();
    store.flush();
    process.exit(0);
  });
}
