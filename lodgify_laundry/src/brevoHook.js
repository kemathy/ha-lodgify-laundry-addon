// Suivi des SMS en direct : Brevo appelle un webhook de Home Assistant (via Nabu Casa),
// une automatisation HA le transforme en événement « lodgify_laundry_brevo_sms »,
// que le module reçoit par le WebSocket de HA.
//
// Sécurité :
// - aucun port ouvert par le module : seul le webhook standard de HA est exposé ;
// - identifiant de webhook aléatoire (128 bits) ;
// - chaque SMS porte une signature à usage unique (nonce + HMAC-SHA256 avec un secret
//   qui ne quitte jamais le module) : un événement sans signature valide, ou qui ne
//   correspond pas à un SMS envoyé par le module, est ignoré ;
// - champs reçus filtrés (liste blanche d'états, longueurs bornées) ; l'événement ne
//   peut que mettre à jour l'état d'un SMS du journal, rien d'autre.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const HOOK_KEY = 'brevo:hook';
export const HOOK_EVENT = 'lodgify_laundry_brevo_sms';

/** msg_status du webhook Brevo → nom d'événement de l'API de statistiques. */
const STATUS = {
  sent: 'sent', accepted: 'accepted', delivered: 'delivered', replied: 'replies',
  soft_bounce: 'softBounces', hard_bounce: 'hardBounces', unsubscribed: 'unsubscription', unsubscribe: 'unsubscription',
  skip: 'skipped', skipped: 'skipped', bl: 'blocked', blocked: 'blocked', rej: 'rejected', rejected: 'rejected',
};

const sign = (secret, nonce) => createHmac('sha256', secret).update(`sms:${nonce}`).digest('hex');

export async function loadHook(env) {
  return env.STATE.get(HOOK_KEY, 'json');
}

/** Crée l'identifiant et le secret au premier besoin (jamais renouvelés sans demande). */
export async function ensureHook(env) {
  const cur = await loadHook(env);
  if (cur?.id && cur?.secret) return cur;
  const hook = { id: `lodgify_laundry_${randomBytes(16).toString('hex')}`, secret: randomBytes(32).toString('hex'), baseUrl: '', enabled: false, createdAt: new Date().toISOString() };
  await env.STATE.put(HOOK_KEY, JSON.stringify(hook));
  return hook;
}

/** Adresse externe de HA : https uniquement, sans chemin ni paramètres. */
export function normBaseUrl(v) {
  let u;
  try { u = new URL(String(v ?? '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) return null;
  if (u.pathname !== '/' && u.pathname !== '') return null;
  return u.origin;
}

export async function saveHook(env, patch) {
  const hook = { ...(await ensureHook(env)), ...patch };
  await env.STATE.put(HOOK_KEY, JSON.stringify(hook));
  return hook;
}

/** Nouvel identifiant et nouveau secret (l'automatisation HA est à mettre à jour). */
export async function rotateHook(env) {
  const cur = await ensureHook(env);
  const hook = { ...cur, id: `lodgify_laundry_${randomBytes(16).toString('hex')}`, secret: randomBytes(32).toString('hex'), enabled: false, rotatedAt: new Date().toISOString() };
  await env.STATE.put(HOOK_KEY, JSON.stringify(hook));
  return hook;
}

/** Paramètres à ajouter à un envoi de SMS : { webUrl } pour Brevo, { hookNonce } pour le journal. */
export async function smsHookParams(env) {
  const hook = await loadHook(env).catch(() => null);
  if (!hook?.enabled || !hook.baseUrl || !hook.id) return { body: {}, log: {} };
  const nonce = randomBytes(12).toString('hex');
  return {
    body: { webUrl: `${hook.baseUrl}/api/webhook/${hook.id}?n=${nonce}&k=${sign(hook.secret, nonce)}` },
    log: { hookNonce: nonce },
  };
}

export const AUTOMATION_ID = 'lodgify_laundry_suivi_sms';

/** Automatisation (forme objet, pour l'API de configuration de HA). */
export function automationConfig(hook) {
  const j = (f, extra = '') => `{{ (trigger.json | default({})).${f} | default('')${extra} }}`;
  return {
    alias: 'Lodgify Laundry · suivi des SMS Brevo',
    description: 'Créée par le module Lodgify Laundry. Relaie au module les événements des SMS envoyés par Brevo (signés, vérifiés par le module).',
    mode: 'queued',
    max: 25,
    triggers: [{ trigger: 'webhook', webhook_id: hook.id, allowed_methods: ['POST'], local_only: false }],
    conditions: [],
    actions: [{
      event: HOOK_EVENT,
      event_data: {
        n: "{{ trigger.query.n | default('') }}",
        k: "{{ trigger.query.k | default('') }}",
        messageId: j('messageId'),
        msg_status: j('msg_status'),
        ts_event: j('ts_event'),
        description: `{{ ((trigger.json | default({})).description | default(''))[:120] }}`,
      },
    }],
  };
}

/** YAML de l'automatisation à coller dans Home Assistant. */
export function automationYaml(hook) {
  return `alias: Lodgify Laundry · suivi des SMS Brevo
description: Relaie au module les événements des SMS envoyés par Brevo (signés, vérifiés par le module).
mode: queued
max: 25
triggers:
  - trigger: webhook
    webhook_id: ${hook.id}
    allowed_methods:
      - POST
    local_only: false
conditions: []
actions:
  - event: ${HOOK_EVENT}
    event_data:
      n: "{{ trigger.query.n | default('') }}"
      k: "{{ trigger.query.k | default('') }}"
      messageId: "{{ (trigger.json | default({})).messageId | default('') }}"
      msg_status: "{{ (trigger.json | default({})).msg_status | default('') }}"
      ts_event: "{{ (trigger.json | default({})).ts_event | default('') }}"
      description: "{{ ((trigger.json | default({})).description | default(''))[:120] }}"
`;
}

const str = (v, max) => String(v ?? '').slice(0, max);

/**
 * Traite un événement relayé par HA. Ne fait confiance à rien : signature, format,
 * correspondance avec un SMS du journal.
 * @returns { ok, reason? , key? }
 */
export async function handleHookEvent(env, data, { loadLog, saveStatus }) {
  const hook = await loadHook(env);
  if (!hook?.secret) return { ok: false, reason: 'non configuré' };
  const n = str(data?.n, 64);
  const k = str(data?.k, 128);
  if (!/^[0-9a-f]{24}$/.test(n) || !/^[0-9a-f]{64}$/.test(k)) return { ok: false, reason: 'signature absente' };
  const expected = Buffer.from(sign(hook.secret, n), 'hex');
  const got = Buffer.from(k, 'hex');
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return { ok: false, reason: 'signature invalide' };
  if (hook.testNonce && n === hook.testNonce) {
    await env.STATE.put(HOOK_KEY, JSON.stringify({ ...hook, testNonce: null, testOkAt: new Date().toISOString(), lastEventAt: new Date().toISOString() }));
    return { ok: true, test: true };
  }
  const event = STATUS[str(data?.msg_status, 30).toLowerCase()];
  if (!event) return { ok: false, reason: 'état inconnu' };
  const messageId = str(data?.messageId, 30).replace(/\.0+$/, '');
  if (messageId && !/^\d{1,25}$/.test(messageId)) return { ok: false, reason: 'identifiant invalide' };
  const log = await loadLog(env, 300);
  const entry = log.find((e) => e.hookNonce === n && e.channel === 'sms');
  if (!entry) return { ok: false, reason: 'SMS inconnu' };
  // Identifiant Brevo cohérent avec celui reçu à l'envoi (13 premiers chiffres : arrondi possible)
  if (messageId && entry.messageId && String(entry.messageId).slice(0, 13) !== messageId.slice(0, 13)) return { ok: false, reason: 'identifiant différent' };
  const ts = Number(str(data?.ts_event, 20));
  const date = Number.isFinite(ts) && ts > 1.5e9 && ts < 4e9 ? new Date(ts * 1000).toISOString() : new Date().toISOString();
  const reason = /bounce|rej|bl|blocked|skip/.test(event.toLowerCase()) ? str(data?.description, 120) : '';
  const prev = Array.isArray(entry.hookEvents) ? entry.hookEvents : [];
  if (prev.some((e) => e.event === event)) return { ok: true, key: entry.key, duplicate: true };
  const hookEvents = [...prev, { date, event, reason, phoneNumber: '' }].slice(-20);
  await saveStatus(env, entry, hookEvents);
  return { ok: true, key: entry.key };
}

/** Note la réception d'un événement valide (affiché dans la configuration). */
export async function markHookSeen(env) {
  const hook = await loadHook(env);
  if (hook) await env.STATE.put(HOOK_KEY, JSON.stringify({ ...hook, lastEventAt: new Date().toISOString() }));
}

/**
 * Essai de bout en bout : le module appelle lui-même le webhook par l'adresse externe
 * (Nabu Casa), comme le ferait Brevo, et attend l'événement relayé par HA.
 */
export async function testHook(env, { timeoutMs = 8000, fetchImpl = fetch } = {}) {
  const hook = await ensureHook(env);
  if (!hook.baseUrl) throw new Error('Renseigne d’abord l’adresse externe de Home Assistant');
  const nonce = randomBytes(12).toString('hex');
  await env.STATE.put(HOOK_KEY, JSON.stringify({ ...hook, testNonce: nonce }));
  const res = await fetchImpl(`${hook.baseUrl}/api/webhook/${hook.id}?n=${nonce}&k=${sign(hook.secret, nonce)}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ msg_status: 'sent', messageId: '', description: 'test' }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Home Assistant a répondu HTTP ${res.status} : adresse externe ou automatisation à vérifier`);
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const cur = await loadHook(env);
    if (!cur?.testNonce && cur?.testOkAt) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}
