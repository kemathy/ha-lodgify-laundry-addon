// Tâches, à chaque passage horaire : rappel quotidien, capteur Home Assistant, ménage des photos.

import { loadState } from './app.js';
import { haNotify, haState, once } from './homeassistant.js';
import { purgePhotos } from './photos.js';
import { isLate, isOpen, loadSettings, tasksFor, toRemind } from './tasks.js';

export async function runTasks(env, now = new Date()) {
  const state = await loadState(env, now);
  const tasks = await tasksFor(env, state);
  const open = tasks.filter(isOpen);
  const ha = state.config.general.ha;
  if (ha.sensors) {
    const late = open.filter((t) => isLate(t, state.today));
    await haState(env, 'sensor.intendance_taches', open.length, {
      attribution: 'Lodgify Laundry', friendly_name: 'Intendance · tâches à faire', icon: 'mdi:clipboard-check-outline', unit_of_measurement: 'tâches',
      en_retard: late.length, prochaine_echeance: open.map((t) => t.due.date).filter(Boolean).sort()[0] ?? null, taches: open.slice(0, 10).map((t) => t.title),
    }).catch((err) => console.error('Home Assistant :', err.message));
  }
  purgePhotos(env, new Set(open.flatMap((t) => t.photos)), now.getTime());
  const settings = await loadSettings(env);
  const due = toRemind(tasks, state.today);
  if (!settings.remind || !due.length || state.hour < settings.remindHour || !ha.service || !env.SUPERVISOR_TOKEN) return { reminded: 0 };
  if (!(await once(env, `taches:${state.today}`, 2 * 86400))) return { reminded: 0 };
  await haNotify(env, ha.service, { title: due.length > 1 ? `Intendance : ${due.length} tâches à faire` : 'Intendance : une tâche à faire', message: due.slice(0, 5).map((t) => t.title).join('\n') + (due.length > 5 ? `\net ${due.length - 5} autre(s)` : ''), tag: 'll-taches' });
  return { reminded: due.length };
}
