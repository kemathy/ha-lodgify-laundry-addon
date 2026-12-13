// Configuration → Suivi des SMS en direct (webhook Brevo relayé par Home Assistant).

import { AUTOMATION_ID, automationConfig, automationYaml, ensureHook, normBaseUrl, rotateHook, saveHook, testHook } from './brevoHook.js';
import { haAvailable, haExternalBase, haSaveAutomation } from './homeassistant.js';
import { esc } from './linen.js';
import { icon, layout } from './uikit.js';

const redirect = (path, msg, kind = 'ok') => new Response(null, {
  status: 303,
  headers: { location: `${path}${msg ? `?${kind}=${encodeURIComponent(msg)}` : ''}` },
});
const PATH = '/configuration/suivi-sms';
export const AUTO_WAIT = { ms: 1500 };
const dt = (iso, tz) => (iso ? new Date(iso).toLocaleString('fr-FR', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }) : '');


async function pageHook(env, ctx) {
  const tz = env.TZ || 'Europe/Paris';
  const hook = await ensureHook(env);
  const suggested = hook.baseUrl || (await haExternalBase(env).catch(() => null))?.url || '';
  const yaml = automationYaml(hook);
  const state = hook.enabled
    ? `<div class="card t-ok">${icon('check', 16)} Activé. ${hook.lastEventAt ? `Dernier événement reçu : ${esc(dt(hook.lastEventAt, tz))}.` : 'Aucun événement reçu pour l’instant.'}</div>`
    : '<div class="card t-info">Désactivé : les états des SMS viennent de l’API de Brevo, avec son retard.</div>';
  const body = `<h1>Suivi des SMS en direct</h1>
  <p class="sub">Brevo prévient Home Assistant à chaque étape d’un SMS (envoyé, accepté, délivré, refusé…) ; l’état apparaît dans l’application en quelques secondes au lieu d’attendre l’API de Brevo.</p>
  ${state}

  <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Sécurité</h3>
  <ul class="small" style="margin:0;padding-left:18px">
    <li>Le module n’ouvre <b>aucun port</b> : seul le webhook standard de Home Assistant reçoit les appels, par ton accès Nabu Casa existant.</li>
    <li>Ce webhook ne fait <b>qu’une chose</b> : publier un événement que le module lit. Il ne donne accès à rien d’autre dans Home Assistant.</li>
    <li>Son identifiant est aléatoire (128 bits) et chaque SMS porte une <b>signature à usage unique</b> calculée avec un secret qui ne quitte pas le module : un appel sans signature valide, ou qui ne correspond pas à un SMS envoyé par le module, est ignoré.</li>
    <li>Les données reçues sont filtrées (état, identifiant, heure ; ni numéro ni texte) et ne peuvent que mettre à jour l’état d’un SMS du journal.</li>
    <li>En cas de doute, <b>Régénérer</b> change l’identifiant et le secret ; il suffit de remettre à jour l’automatisation.</li>
  </ul></div>

  <form method="post" action="${PATH}" class="card" style="margin-top:12px">
    <h3 style="margin-top:0">Configuration automatique</h3>
    <p class="small">Le module lit l’adresse d’accès à distance (Nabu Casa) dans Home Assistant, crée l’automatisation « Lodgify Laundry · suivi des SMS Brevo », vérifie que tout fonctionne de bout en bout, puis active le suivi.${hook.autoConfigured ? ' <b>Déjà configuré automatiquement</b> : relancer remet l’automatisation à jour.' : ''}</p>
    <div class="actions"><button name="action" value="auto" class="primary" ${haAvailable(env) ? '' : 'disabled title="API Home Assistant indisponible"'}>${icon('check', 16)}${hook.autoConfigured ? 'Reconfigurer' : 'Configurer automatiquement'}</button></div>
  </form>

  <details style="margin-top:12px"><summary>Configuration manuelle (si l’automatique échoue)</summary>
  <form method="post" action="${PATH}" class="card" style="margin-top:12px">
    <h3 style="margin-top:0">1. Adresse externe de Home Assistant</h3>
    <p class="small mut">Celle de Nabu Casa : <b>Paramètres → Home Assistant Cloud → Accès à distance</b>, par exemple <code>https://xxxxxxxx.ui.nabu.casa</code> (sans rien après).</p>
    <input name="baseUrl" value="${esc(suggested)}" placeholder="https://xxxxxxxx.ui.nabu.casa" inputmode="url" autocomplete="off" spellcheck="false">
    <div class="actions"><button name="action" value="url">${icon('check', 16)}Enregistrer l’adresse</button></div>
  </form>

  <div class="card" style="margin-top:12px">
    <h3 style="margin-top:0">2. Automatisation dans Home Assistant</h3>
    <p class="small">Dans Home Assistant : <b>Paramètres → Automatisations et scènes → Créer une automatisation → ⋮ → Modifier en YAML</b>, colle ce texte à la place de tout, puis <b>Enregistrer</b>.</p>
    <pre id="hook-yaml" style="white-space:pre;overflow:auto;font-size:12px">${esc(yaml)}</pre>
    <div class="actions"><button type="button" onclick="navigator.clipboard&&navigator.clipboard.writeText(document.getElementById('hook-yaml').textContent).then(()=>{this.textContent='Copié'})">${icon('copy', 16)}Copier le YAML</button></div>
    <p class="small mut">L’identifiant du webhook est propre à ton installation : ne le publie pas.</p>
  </div>
  </details>

  <form method="post" action="${PATH}" class="card" style="margin-top:12px">
    <h3 style="margin-top:0">3. Tester puis activer</h3>
    <p class="small">Le test appelle le webhook par l’adresse externe, comme le fera Brevo, et vérifie que l’événement revient au module.${hook.testOkAt ? ` Dernier test réussi : ${esc(dt(hook.testOkAt, tz))}.` : ''}</p>
    <div class="actions">
      <button name="action" value="test" ${hook.baseUrl ? '' : 'disabled'}>${icon('send', 16)}Tester</button>
      ${hook.enabled
        ? `<button name="action" value="off" class="ghost">${icon('x', 16)}Désactiver</button>`
        : `<button name="action" value="on" class="primary" ${hook.baseUrl && hook.testOkAt ? '' : 'disabled title="Teste d’abord"'}>${icon('check', 16)}Activer</button>`}
      <button name="action" value="rotate" class="ghost danger" onclick="return confirm('Nouvel identifiant et nouveau secret : il faudra recoller le YAML dans l’automatisation. Continuer ?')">${icon('refresh', 16)}Régénérer</button>
    </div>
    <p class="small mut">Activé, le suivi en direct vaut pour les SMS envoyés à partir de ce moment.</p>
  </form>`;
  return layout(ctx, 'Suivi des SMS', body);
}

async function postHook(env, ctx, form) {
  const action = String(form.get('action') ?? '');
  try {
    if (action === 'url') {
      const url = normBaseUrl(form.get('baseUrl'));
      if (!url) return redirect(PATH, 'Adresse invalide : https://… sans chemin (ex. https://xxxxxxxx.ui.nabu.casa)', 'err');
      await saveHook(env, { baseUrl: url, testOkAt: null, enabled: false });
      return redirect(PATH, 'Adresse enregistrée : colle l’automatisation, puis teste');
    }
    if (action === 'auto') {
      const ext = await haExternalBase(env);
      if (!ext) return redirect(PATH, 'Aucune adresse externe trouvée : active l’accès à distance de Home Assistant Cloud (Nabu Casa), ou utilise la configuration manuelle', 'err');
      const hook = await saveHook(env, { baseUrl: ext.url });
      try {
        await haSaveAutomation(env, AUTOMATION_ID, automationConfig(hook));
      } catch (err) {
        return redirect(PATH, `Home Assistant a refusé la création de l’automatisation (${err.message}) : utilise la configuration manuelle`, 'err');
      }
      await saveHook(env, { autoConfigured: true, testOkAt: null });
      await new Promise((r) => setTimeout(r, AUTO_WAIT.ms)); // rechargement des automatisations
      let ok = await testHook(env);
      if (!ok) { await new Promise((r) => setTimeout(r, AUTO_WAIT.ms)); ok = await testHook(env); }
      if (!ok) return redirect(PATH, `Automatisation créée (adresse ${ext.source}), mais le test n’est pas revenu : vérifie que l’accès à distance est actif, puis Tester`, 'err');
      await saveHook(env, { enabled: true });
      return redirect(PATH, `Suivi en direct configuré et activé (adresse ${ext.source})`);
    }
    if (action === 'test') {
      const ok = await testHook(env);
      return ok ? redirect(PATH, 'Test réussi : Home Assistant relaie bien les événements. Tu peux activer.')
        : redirect(PATH, 'Aucun événement revenu : vérifie que l’automatisation est enregistrée et active, et l’adresse externe.', 'err');
    }
    if (action === 'on') {
      const hook = await ensureHook(env);
      if (!hook.baseUrl || !hook.testOkAt) return redirect(PATH, 'Teste d’abord', 'err');
      await saveHook(env, { enabled: true });
      return redirect(PATH, 'Suivi en direct activé pour les prochains SMS');
    }
    if (action === 'off') {
      await saveHook(env, { enabled: false });
      return redirect(PATH, 'Suivi en direct désactivé');
    }
    if (action === 'rotate') {
      const hook = await rotateHook(env);
      await saveHook(env, { testOkAt: null });
      if (hook.autoConfigured) {
        try {
          await haSaveAutomation(env, AUTOMATION_ID, automationConfig(hook));
          return redirect(PATH, 'Nouvel identifiant : automatisation mise à jour. Teste puis réactive.');
        } catch { /* repli manuel */ }
      }
      return redirect(PATH, 'Nouvel identifiant : recolle le YAML dans l’automatisation, puis reteste');
    }
  } catch (err) {
    return redirect(PATH, err.message, 'err');
  }
  return redirect(PATH, 'Action inconnue', 'err');
}

export function hookRoute(env, ctx, route, form) {
  if (route === `GET ${PATH}`) return pageHook(env, ctx);
  if (route === `POST ${PATH}`) return postHook(env, ctx, form);
  return null;
}
