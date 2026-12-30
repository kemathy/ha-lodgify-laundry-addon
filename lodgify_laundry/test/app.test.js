import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG_KEY, normalizeConfig } from '../src/config.js';
import { handleIngress, handleNotificationAction, loadLog, loadState, runPipeline, runScheduled, saveHookEvents } from '../src/app.js';
import { handleHookEvent, loadHook, saveHook } from '../src/brevoHook.js';
import { AUTO_WAIT } from '../src/uiHook.js';
import { parseAction } from '../src/homeassistant.js';
import { config, property, site } from './fixtures.js';
import { raw } from './helpers.js';

// --- Doublures -------------------------------------------------------------------

class MemoryKV {
  constructor() { this.data = new Map(); }
  async get(key, type) { const v = this.data.get(key); return v == null ? null : (type === 'json' ? JSON.parse(v) : v); }
  async put(key, value) { this.data.set(key, value); }
  async delete(key) { this.data.delete(key); }
  async list({ prefix }) {
    return { keys: [...this.data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
  }
}

let bookings;
let calls;
let throttle = 0; // nombre de réponses 429 à renvoyer avant de répondre normalement
let timeouts = 0; // nombre d'appels Lodgify qui expirent (TimeoutError) avant de répondre
const LODGIFY_TODAY = '2026-12-03';

function fakeFetch(input, init = {}) {
  const url = new URL(String(input));
  calls.push({ url, init });
  if (url.hostname === 'api.lodgify.com' && timeouts > 0) {
    timeouts -= 1;
    return Promise.reject(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
  }
  if (url.hostname === 'api.lodgify.com' && throttle > 0) {
    throttle -= 1;
    return Promise.resolve(new Response('Too Many Requests', { status: 429 }));
  }
  if (url.hostname === 'api.lodgify.com' && url.pathname === '/v2/properties') {
    return Promise.resolve(new Response(JSON.stringify({ items: [{ id: 10, name: 'Gîte Test' }, { id: 11, name: 'Studio' }, { id: 12, name: 'Maison' }] })));
  }
  if (url.hostname === 'api.lodgify.com') {
    const filter = url.searchParams.get('stayFilter');
    const list = bookings.filter((b) => {
      if (filter === 'Current') return b.arrival <= LODGIFY_TODAY && b.departure > LODGIFY_TODAY;
      if (filter === 'Upcoming') return b.arrival > LODGIFY_TODAY;
      if (filter === 'DepartureDate') return b.departure === url.searchParams.get('stayFilterDate');
      return false;
    });
    return Promise.resolve(new Response(JSON.stringify({ items: list })));
  }
  if (url.hostname === 'exemple.ui.nabu.casa' && haRelay) {
    // Simule HA : le webhook déclenche l'automatisation qui relaie l'événement au module
    const q = url.searchParams;
    return handleHookEvent(haRelay, { n: q.get('n'), k: q.get('k'), ...JSON.parse(init?.body || '{}') }, { loadLog, saveStatus: saveHookEvents })
      .then(() => new Response('', { status: 200 }));
  }
  if (url.hostname === 'supervisor') {
    if (url.pathname.startsWith('/core/api/config/automation/config/')) return Promise.resolve(new Response(automationRefused ? '{"message":"Unauthorized"}' : '{"result":"ok"}', { status: automationRefused ? 401 : 200 }));
    if (url.pathname === '/core/api/services') return Promise.resolve(new Response(JSON.stringify([{ domain: 'notify', services: { mobile_app_iphone: {}, notify: {}, send_message: {} } }, { domain: 'light', services: {} }])));
    return Promise.resolve(new Response('[]'));
  }
  if (url.hostname === 'api.brevo.com' && brevoDown > 0) { brevoDown -= 1; return Promise.resolve(new Response('upstream connect error or disconnect/reset before headers. reset reason: overflow', { status: 503 })); }
  if (url.hostname === 'api.brevo.com' && brevoFail) return Promise.resolve(new Response('{"code":"unauthorized","message":"Key not found"}', { status: 401 }));
  if (url.pathname === '/v3/account') return Promise.resolve(new Response(JSON.stringify({ email: 'hote@exemple.fr', companyName: 'Gîte Test', plan: [{ type: 'free', credits: 300, creditsType: 'sendLimit' }] })));
  if (url.pathname === '/v3/senders') return Promise.resolve(new Response(JSON.stringify({ senders: [{ email: 'hote@exemple.fr', active: true }] })));
  if (url.pathname === '/v3/senders/domains') return Promise.resolve(new Response(JSON.stringify({ domains: [{ domain_name: 'exemple.fr', authenticated: true }] })));
  if (url.pathname === '/v3/transactionalSMS/sms' && smsFail) return Promise.resolve(new Response('{"code":"not_enough_credits","message":"Not enough credits"}', { status: 402 }));
  if (url.pathname === '/v3/smtp/statistics/events') {
    const id = url.searchParams.get('messageId');
    return Promise.resolve(new Response(JSON.stringify({ events: [
      { email: 'blanchisserie@exemple.fr', event: 'requests', date: '2026-12-03T09:00:01Z', messageId: id },
      { email: 'blanchisserie@exemple.fr', event: 'delivered', date: '2026-12-03T09:00:03Z', messageId: id },
      { email: 'hote@exemple.fr', event: 'delivered', date: '2026-12-03T09:00:02Z', messageId: id },
      { email: 'hote@exemple.fr', event: 'opened', date: '2026-12-03T09:10:00Z', messageId: id },
    ] })));
  }
  if (url.pathname === '/v3/transactionalSMS/statistics/events') {
    if (smsPhoneFilterBroken && url.searchParams.get('phoneNumber')) return Promise.resolve(new Response('{"events":[]}'));
    return Promise.resolve(new Response(JSON.stringify({ events: [
      { phoneNumber: '33600000000', event: 'sent', date: '2026-12-03T09:00:01Z', messageId: 7982308064527319 },
      { phoneNumber: '33600000000', event: 'delivered', date: '2026-12-03T09:00:05Z', messageId: 7982308064527319 },
      { phoneNumber: '33600000000', event: 'delivered', date: '2026-12-02T09:00:05Z', messageId: 1 },
    ] })));
  }
  if (url.pathname === '/v3/transactionalSMS/sms' && !smsFail) return Promise.resolve(new Response('{"reference":"ab","messageId":7982308064527319,"smsCount":1,"usedCredits":1,"remainingCredits":99}', { status: 201 }));
  if (url.pathname === '/v3/smtp/email') return Promise.resolve(new Response('{"messageId":"<abc@smtp-relay.brevo.com>"}', { status: 201 }));
  return Promise.resolve(new Response('{}', { status: 201 }));
}
let brevoFail = false;
let smsFail = false;
let smsPhoneFilterBroken = false;
let haRelay = null;
let automationRefused = false;
let brevoDown = 0; // nombre de réponses 503 de Brevo avant de répondre normalement

function makeEnv(cfg = config()) {
  const STATE = new MemoryKV();
  STATE.data.set(CONFIG_KEY, JSON.stringify(cfg));
  return { STATE, LODGIFY_RETRY_MS: '1', BREVO_RETRY_MS: '1', LODGIFY_API_KEY: 'k', BREVO_API_KEY: 'b', HC_PING_URL: 'https://hc-ping.com/uuid' };
}

const THURSDAY_9H = new Date('2026-12-03T08:00:00Z');
const at = (iso) => new Date(iso);
const haCalls = (prefix = '') => calls.filter((c) => c.url.hostname === 'supervisor' && c.url.pathname.startsWith(`/core/api${prefix}`) && c.init.method !== 'GET')
  .map((c) => ({ path: c.url.pathname.replace('/core/api', ''), body: JSON.parse(c.init.body) }));
const withHa = (e, ha = {}) => {
  const cfg = JSON.parse(e.STATE.data.get('config'));
  cfg.general.ha = { service: 'notify.mobile_app_iphone', notify: { alert: true, correction: true, announce: true, cancel: true, returnToday: true, runFailed: true }, actions: true, events: true, sensors: true, ...ha };
  e.STATE.data.set('config', JSON.stringify(cfg));
  e.SUPERVISOR_TOKEN = 'tok';
  e.ADDON_SLUG = 'abc_lodgify_laundry';
  return e;
};
const mails = () => calls.filter((c) => c.url.pathname === '/v3/smtp/email').map((c) => JSON.parse(c.init.body));
const pings = () => calls.filter((c) => c.url.hostname === 'hc-ping.com').map((c) => c.url.pathname);
const pickupKeys = (e) => [...e.STATE.data.keys()].filter((k) => k.startsWith('pickup:'));
const storedConfig = (e) => normalizeConfig(JSON.parse(e.STATE.data.get(CONFIG_KEY)));

beforeEach(() => {
  calls = [];
  throttle = 0;
  timeouts = 0;
  brevoFail = false;
  smsFail = false;
  brevoDown = 0;
  bookings = [
    raw(1, '2026-11-30', '2026-12-04', { adults: 4 }),
    raw(2, '2026-12-04', '2026-12-06', { adults: 2, children: 2 }),
    raw(3, '2026-12-11', '2026-12-13', { adults: 6 }),
  ];
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// --- Traitement ------------------------------------------------------------------

describe('traitement horaire', () => {
  it('annonce le ramassage groupé le jeudi à 9 h, une seule fois', async () => {
    const e = makeEnv();
    const report = await runScheduled(e, THURSDAY_9H);
    expect(report.sites[0].announced).toEqual(['2026-12-07']);
    const [mail] = mails();
    expect(mail.sender).toEqual({ email: 'hote@exemple.fr', name: 'Gîte Test' });
    expect(mail.to).toEqual([{ email: 'blanchisserie@exemple.fr' }]);
    expect(mail.cc).toEqual([{ email: 'hote@exemple.fr' }]);
    expect(mail.subject).toBe('Gîte Test – linge : ramassage du lundi 7 décembre');
    expect(pings()).toEqual(['/uuid/start', '/uuid']);
    expect(pickupKeys(e)).toEqual(['pickup:pins:2026-12-07']);

    calls = [];
    const again = await runScheduled(e, at('2026-12-03T09:00:00Z'));
    expect(again.sites[0].announced).toEqual([]);
    expect(mails()).toHaveLength(0);
  });

  it('n’annonce pas hors de la plage d’envoi ni le week-end', async () => {
    expect((await runPipeline(makeEnv(), { now: at('2026-12-03T06:00:00Z') })).sites[0].announced).toEqual([]); // 7 h
    expect((await runPipeline(makeEnv(), { now: at('2026-12-05T10:00:00Z') })).sites[0].announced).toEqual([]); // samedi
    expect((await runPipeline(makeEnv(), { now: at('2026-12-03T06:00:00Z'), force: true })).sites[0].announced).toEqual(['2026-12-07']);
  });

  it('retient correctifs et annulations hors de la plage d’envoi', async () => {
    const e = makeEnv();
    await runScheduled(e, THURSDAY_9H);
    calls = [];
    bookings[1] = raw(2, '2026-12-04', '2026-12-06', { adults: 6 });
    expect((await runPipeline(e, { now: at('2026-12-03T21:00:00Z') })).sites[0].corrected).toEqual([]); // 22 h
    expect(mails()).toHaveLength(0);
    expect((await runPipeline(e, { now: at('2026-12-04T08:00:00Z') })).sites[0].corrected).toEqual(['2026-12-07']); // 9 h
    bookings[0].status = 'Declined'; bookings[1].status = 'Declined'; calls = [];
    expect((await runPipeline(e, { now: at('2026-12-04T18:00:00Z') })).sites[0].cancelled).toEqual([]); // 19 h
    expect(pickupKeys(e)).toEqual(['pickup:pins:2026-12-07']);
    expect((await runPipeline(e, { now: at('2026-12-04T18:30:00Z'), force: true })).sites[0].cancelled).toEqual(['2026-12-07']);
    expect(mails()[0].subject.startsWith('ANNULATION')).toBe(true);
  });

  it('envoie un correctif puis une annulation dans l’heure', async () => {
    const e = makeEnv();
    await runScheduled(e, THURSDAY_9H);
    calls = [];
    bookings[1] = raw(2, '2026-12-04', '2026-12-06', { adults: 6 });
    const r1 = await runPipeline(e, { now: at('2026-12-03T15:00:00Z') });
    expect(r1.sites[0].corrected).toEqual(['2026-12-07']);
    expect(mails()[0].subject.startsWith('CORRECTIF')).toBe(true);

    bookings[0].status = 'Declined';
    bookings[1].status = 'Declined';
    calls = [];
    const r2 = await runPipeline(e, { now: at('2026-12-03T16:00:00Z') });
    expect(r2.sites[0].cancelled).toEqual(['2026-12-07']);
    expect(mails()[0].subject.startsWith('ANNULATION')).toBe(true);
    expect(pickupKeys(e)).toEqual([]);
  });

  it('n’envoie rien pour un ramassage géré à la main', async () => {
    const e = makeEnv();
    e.STATE.data.set('adjust:pins', JSON.stringify({ merges: [], overrides: { 1: { skip: true, at: 'x' } } }));
    const r = await runPipeline(e, { now: THURSDAY_9H });
    expect(r.sites[0].announced).toEqual([]);
    expect(mails()).toHaveLength(0);
  });

  it('envoie un correctif après un ajustement manuel d’un ramassage annoncé', async () => {
    const e = makeEnv();
    await runScheduled(e, THURSDAY_9H);
    calls = [];
    e.STATE.data.set('adjust:pins', JSON.stringify({ merges: [], overrides: { 1: { mailNote: 'Passer avant 11 h.', at: '2026-12-03T10:00:00Z' } } }));
    const r = await runPipeline(e, { now: at('2026-12-03T10:00:00Z') });
    expect(r.sites[0].corrected).toEqual(['2026-12-07']);
    expect(mails()[0].textContent).toContain('Passer avant 11 h.');
    calls = [];
    expect((await runPipeline(e, { now: at('2026-12-03T11:00:00Z') })).sites[0].corrected).toEqual([]);
  });

  it('annonce pendant une fermeture, avec le préavis avancé', async () => {
    const cfg = config({ sites: [site('pins', { closures: [{ from: '2026-12-01', to: '2026-12-04', label: 'Congés' }] })] });
    const r = await runPipeline(makeEnv(cfg), { now: THURSDAY_9H });
    expect(r.sites[0].announced).toEqual(['2026-12-07']);
  });

  it('notifie Home Assistant, publie les capteurs et ne renotifie pas une alerte', async () => {
    const e = withHa(makeEnv(config({ sites: [site('pins', { closures: [{ from: '2026-12-07', to: '2026-12-11', label: 'Congés' }] })] })));
    await runPipeline(e, { now: THURSDAY_9H });
    const notes = haCalls('/services/notify');
    expect(notes.some((n) => n.body.title === 'Blanchisserie : annonce envoyée')).toBe(true);
    const alert = notes.find((n) => n.body.title.startsWith('Blanchisserie : alerte'));
    expect(alert.body.data.actions.map((a) => a.title)).toEqual(['Gérer à la main', 'Acquitter', 'Ouvrir']);
    expect(alert.body.data.actions[0].action).toMatch(/^LL\|MANUAL\|pins\|/);
    expect(alert.body.data.url).toBe('/hassio/ingress/abc_lodgify_laundry');
    expect(haCalls('/events/lodgify_laundry_announced').length).toBeGreaterThanOrEqual(1);
    expect(haCalls('/states').map((c) => c.path)).toEqual(expect.arrayContaining(['/states/sensor.blanchisserie_prochain_ramassage', '/states/sensor.blanchisserie_alertes', '/states/sensor.blanchisserie_stock_marge']));
    calls = [];
    await runPipeline(e, { now: at('2026-12-03T10:00:00Z') });
    expect(haCalls('/services/notify').filter((n) => n.body.title.startsWith('Blanchisserie : alerte'))).toHaveLength(0);
  });

  it('exécute les boutons des notifications', async () => {
    const e = withHa(makeEnv());
    e.STATE.data.set('pickup:pins:2026-12-01', JSON.stringify({ siteId: 'pins', date: '2026-12-01', departures: ['9'], items: { torchon: 3 }, returnBy: '2026-12-08' }));
    expect(parseAction('LL|RETURNED|pins|2026-12-01')).toEqual({ cmd: 'RETURNED', args: ['pins', '2026-12-01'] });
    expect(parseAction('LL|RM|x')).toBeNull();
    expect(parseAction('autre')).toBeNull();
    await handleNotificationAction(e, parseAction('LL|DELAY|pins|2026-12-01'), THURSDAY_9H);
    expect(JSON.parse(e.STATE.data.get('pickup:pins:2026-12-01')).returnDelayTo).toBe('2026-12-09');
    await handleNotificationAction(e, parseAction('LL|RETURNED|pins|2026-12-01'), THURSDAY_9H);
    expect(JSON.parse(e.STATE.data.get('pickup:pins:2026-12-01')).returnedAt).toBe('2026-12-03');
    await handleNotificationAction(e, parseAction('LL|ACK|0a1b2c3d'), THURSDAY_9H);
    expect(e.STATE.data.has('ack:0a1b2c3d')).toBe(true);
    calls = [];
    await handleNotificationAction(e, parseAction('LL|SEND|pins|3'), THURSDAY_9H);
    expect(mails()[0].subject).toContain('ramassage du lundi 14 décembre');
    expect(haCalls('/services/notify')[0].body.title).toBe('✓ Annonce envoyée');
    await handleNotificationAction(e, parseAction('LL|MANUAL|pins|1'), THURSDAY_9H);
    expect(JSON.parse(e.STATE.data.get('adjust:pins')).overrides['1'].skip).toBe(true);
  });

  it('règle l’intégration Home Assistant et envoie une notification de test', async () => {
    const get = async (env, path) => handleIngress(new Request(`http://ingress${path}`), env, { user: 'Hôte' });
    const post = async (env, path, fields) => handleIngress(new Request(`http://ingress${path}`, { method: 'POST', body: new URLSearchParams(fields) }), env, { user: 'Hôte' });
    const storedConfig = (env) => JSON.parse(env.STATE.data.get('config'));
    const e = withHa(makeEnv(), { service: '' });
    let html = await (await get(e, '/reglages')).text();
    expect(html).toContain('<option value="notify.mobile_app_iphone"');
    expect(html).not.toContain('notify.send_message');
    await post(e, '/reglages/ha', { service: 'notify.mobile_app_iphone', n_alert: 'on', actions: 'on', sensors: 'on' });
    expect(storedConfig(e).general.ha).toMatchObject({ service: 'notify.mobile_app_iphone', notify: { alert: true, announce: false }, actions: true, events: false, sensors: true });
    calls = [];
    html = await (await post(e, '/reglages/ha/test', {})).text();
    expect(html).toContain('Notification envoyée via notify.mobile_app_iphone');
    expect(haCalls('/services/notify/mobile_app_iphone')[0].body.title).toBe('Blanchisserie : test');
    const plain = makeEnv();
    expect(await (await get(plain, '/reglages')).text()).toContain('API Home Assistant indisponible');
  });

  it('traite chaque lieu séparément', async () => {
    const cfg = config({
      sites: [site('pins'), site('mer', { name: 'Maison de la mer', laundry: { to: ['autre@exemple.fr'] } })],
      properties: { 10: property('10'), 12: property('12', { siteId: 'mer', bedsDouble: 1, bedsSingle: 2 }) },
    });
    bookings.push(raw(7, '2026-12-01', '2026-12-05', { adults: 2, property: 12 }));
    const report = await runScheduled(makeEnv(cfg), THURSDAY_9H);
    expect(report.sites.map((s) => [s.site, s.announced])).toEqual([['pins', ['2026-12-07']], ['mer', ['2026-12-07']]]);
    expect(mails().filter((m) => !m.subject.startsWith('⚠️')).map((m) => [m.to[0].email, m.subject])).toEqual([
      ['blanchisserie@exemple.fr', 'Gîte Test – linge : ramassage du lundi 7 décembre'],
      ['autre@exemple.fr', 'Maison de la mer – linge : ramassage du lundi 7 décembre'],
    ]);
  });

  it('n’envoie rien sans adresse de blanchisserie et le signale une seule fois', async () => {
    const e = makeEnv(config({ sites: [site('pins', { laundry: { to: [] } })] }));
    const r = await runScheduled(e, THURSDAY_9H);
    expect(r.sites[0].announced).toEqual([]);
    expect(r.warnings.join()).toContain('aucune adresse de blanchisserie');
    expect(mails().map((m) => m.subject)).toEqual(['⚠️ Blanchisserie : point à vérifier (jeudi 3 décembre)']);
    calls = [];
    await runScheduled(e, at('2026-12-03T09:00:00Z'));
    expect(mails()).toHaveLength(0); // même alerte : pas de nouveau mail
  });

  it('signale l’échec à healthchecks et l’affiche', async () => {
    const e = makeEnv();
    vi.stubGlobal('fetch', vi.fn((input, init) => {
      const url = new URL(String(input));
      calls.push({ url, init });
      return Promise.resolve(url.hostname === 'api.lodgify.com' ? new Response('non', { status: 401 }) : new Response('{}'));
    }));
    await expect(runScheduled(e, THURSDAY_9H)).rejects.toThrow('HTTP 401');
    expect(pings()).toEqual(['/uuid/start', '/uuid/fail']);
    expect(JSON.parse(e.STATE.data.get('meta:lastRun'))).toMatchObject({ ok: false });
  });
});

describe('SMS', () => {
  const smsCfg = () => config({ sites: [site('pins', { laundry: { smsTo: '+33600000000', smsSender: 'GiteTest' } })] });
  const smsCalls = () => calls.filter((c) => c.url.pathname === '/v3/transactionalSMS/sms');

  it('envoie un SMS en plus du mail et le note au journal', async () => {
    const e = makeEnv(smsCfg());
    const report = await runScheduled(e, THURSDAY_9H);
    expect(report.sites[0].announced).toEqual(['2026-12-07']);
    expect(smsCalls()).toHaveLength(1);
    expect(JSON.parse(smsCalls()[0].init.body)).toMatchObject({ recipient: '+33600000000', sender: 'GiteTest' });
    const log = [...e.STATE.data.entries()].filter(([k]) => k.startsWith('log:')).map(([, v]) => JSON.parse(v));
    expect(log.some((l) => l.subject === 'SMS · annonce du ramassage')).toBe(true);
  });

  it('notifie Home Assistant de chaque SMS envoyé', async () => {
    const e = withHa(makeEnv(smsCfg()), { notify: { smsSent: true } });
    await runScheduled(e, THURSDAY_9H);
    const n = haCalls('/services/notify').find((x) => x.body.title.startsWith('SMS envoyé'));
    expect(n.body.title).toBe('SMS envoyé · Blanchisserie · Gîte Test');
    expect(n.body.message).toContain('annonce du ramassage');
    const off = withHa(makeEnv(smsCfg()), { notify: { smsSent: false } });
    calls = [];
    await runScheduled(off, THURSDAY_9H);
    expect(haCalls('/services/notify').some((x) => x.body.title.startsWith('SMS envoyé'))).toBe(false);
  });

  it('suit la remise du mail et du SMS (journal et détail)', async () => {
    const e = makeEnv(smsCfg());
    await runScheduled(e, THURSDAY_9H); // met aussi à jour l'état des envois récents
    const ui = (path) => handleIngress(new Request(`http://ingress${path}`), e, { user: 'Hôte' }).then((r) => r.text());
    const journal = await ui('/journal');
    expect(journal).toContain('/journal/suivi?k=');
    expect(journal).toContain('Délivré');
    const keys = [...e.STATE.data.keys()].filter((k) => k.startsWith('log:'));
    const smsKey = keys.find((k) => JSON.parse(e.STATE.data.get(k)).channel === 'sms');
    const mailKey = keys.find((k) => JSON.parse(e.STATE.data.get(k)).channel === 'email');
    const smsPage = await ui(`/journal/suivi?k=${encodeURIComponent(smsKey)}`);
    expect(smsPage).toContain('Envoyé');
    expect((smsPage.match(/<b>Délivré<\/b>/g) || []).length).toBe(1); // seuls les événements de ce SMS
    expect(smsPage).toContain('crédits restants après l’envoi : 99');
    // État du mail : celui de la blanchisserie (délivré), pas de la copie ouverte par l'hôte
    expect(JSON.parse(e.STATE.data.get(mailKey)).status).toMatchObject({ label: 'Délivré' });
    expect(JSON.parse(e.STATE.data.get(smsKey)).status).toMatchObject({ label: 'Délivré' });
    const mailPage = await ui(`/journal/suivi?k=${encodeURIComponent(mailKey)}`);
    // Un envoi non remis remonte sur Aujourd'hui
    e.STATE.data.set(mailKey, JSON.stringify({ ...JSON.parse(e.STATE.data.get(mailKey)), at: new Date().toISOString(), status: { tone: 'bad', label: 'Rejeté', event: 'hardBounces' } }));
    expect(await ui('/')).toContain('Mail non remis : rejeté');
    expect(mailPage).toContain('blanchisserie@exemple.fr');
    expect(mailPage).toContain('Accepté par Brevo');
    expect(mailPage).toContain('<b>Ouvert</b>');
  });

  it('suivi SMS : retrouve les événements même si le filtre par numéro de Brevo ne renvoie rien', async () => {
    const e = makeEnv(smsCfg());
    smsPhoneFilterBroken = true;
    try {
      await runScheduled(e, THURSDAY_9H);
      const smsKey = [...e.STATE.data.keys()].find((k) => k.startsWith('log:') && JSON.parse(e.STATE.data.get(k)).channel === 'sms');
      expect(JSON.parse(e.STATE.data.get(smsKey)).status).toMatchObject({ label: 'Délivré' });
      const q = calls.filter((c) => c.url.pathname === '/v3/transactionalSMS/statistics/events').map((c) => c.url.searchParams);
      expect(q.some((p) => !p.get('phoneNumber') && p.get('startDate'))).toBe(true);
      expect(q.every((p) => !p.get('endDate') || p.get('endDate') <= new Date().toISOString().slice(0, 10))).toBe(true);
    } finally {
      smsPhoneFilterBroken = false;
    }
  });

  it('suivi SMS : identifiant différent côté événements → retrouvé par numéro et heure', async () => {
    const e = makeEnv(smsCfg());
    await runScheduled(e, THURSDAY_9H);
    const smsKey = [...e.STATE.data.keys()].find((k) => k.startsWith('log:') && JSON.parse(e.STATE.data.get(k)).channel === 'sms');
    const entry = JSON.parse(e.STATE.data.get(smsKey));
    e.STATE.data.set(smsKey, JSON.stringify({ ...entry, messageId: '1234', status: undefined, at: '2026-12-03T09:00:00Z' }));
    const html = await handleIngress(new Request(`http://ingress/journal/suivi?k=${encodeURIComponent(smsKey)}`), e, { user: 'Hôte' }).then((r) => r.text());
    expect(html).toContain('<b>Délivré</b>');
    expect(html).toContain('Retrouvé par numéro et heure');
  });

  it('suivi en direct (webhook) : SMS signé, événement vérifié, faux événements ignorés', async () => {
    const e = makeEnv(smsCfg());
    await saveHook(e, { baseUrl: 'https://exemple.ui.nabu.casa', enabled: true });
    await runScheduled(e, THURSDAY_9H);
    const body = JSON.parse(smsCalls()[0].init.body);
    const u = new URL(body.webUrl);
    const hook = await loadHook(e);
    expect(u.origin).toBe('https://exemple.ui.nabu.casa');
    expect(u.pathname).toBe(`/api/webhook/${hook.id}`);
    const n = u.searchParams.get('n');
    const k = u.searchParams.get('k');
    const deps = { loadLog, saveStatus: saveHookEvents };
    // Signature fausse, nonce inconnu, identifiant différent : ignorés
    expect((await handleHookEvent(e, { n, k: '0'.repeat(64), msg_status: 'delivered' }, deps)).ok).toBe(false);
    expect((await handleHookEvent(e, { n: 'a'.repeat(24), k, msg_status: 'delivered' }, deps)).ok).toBe(false);
    expect((await handleHookEvent(e, { n, k, msg_status: 'delivered', messageId: '1111111111111111' }, deps)).reason).toBe('identifiant différent');
    expect((await handleHookEvent(e, { n, k, msg_status: 'rm -rf' }, deps)).ok).toBe(false);
    // Vrais événements
    expect((await handleHookEvent(e, { n, k, msg_status: 'sent', messageId: '7982308064527319', ts_event: '1764752400' }, deps)).ok).toBe(true);
    expect((await handleHookEvent(e, { n, k, msg_status: 'delivered', messageId: '7982308064527319', ts_event: '1764752405' }, deps)).ok).toBe(true);
    const key = [...e.STATE.data.keys()].find((x) => x.startsWith('log:') && JSON.parse(e.STATE.data.get(x)).channel === 'sms');
    const entry = JSON.parse(e.STATE.data.get(key));
    expect(entry.status).toMatchObject({ label: 'Délivré' });
    expect(entry.hookEvents.map((x) => x.event)).toEqual(['sent', 'delivered']);
    expect(JSON.stringify(entry)).not.toContain(k); // la signature n'est pas gardée
    const before = calls.length;
    const html = await handleIngress(new Request(`http://ingress/journal/suivi?k=${encodeURIComponent(key)}`), e, { user: 'Hôte' }).then((r) => r.text());
    expect(html).toContain('Reçu en direct de Brevo');
    expect(calls.slice(before).some((c) => c.url.pathname.includes('statistics'))).toBe(false);
  });

  it('suivi en direct : désactivé, aucun webUrl n’est envoyé', async () => {
    const e = makeEnv(smsCfg());
    await saveHook(e, { baseUrl: 'https://exemple.ui.nabu.casa', enabled: false });
    await runScheduled(e, THURSDAY_9H);
    expect(JSON.parse(smsCalls()[0].init.body).webUrl).toBeUndefined();
    const html = await handleIngress(new Request('http://ingress/configuration/suivi-sms'), e, { user: 'Hôte' }).then((r) => r.text());
    expect(html).toContain('webhook_id: lodgify_laundry_');
    expect(html).toContain('local_only: false');
    const bad = await handleIngress(new Request('http://ingress/configuration/suivi-sms', { method: 'POST', body: new URLSearchParams({ action: 'url', baseUrl: 'http://exemple.fr/x' }) }), e, { user: 'Hôte' });
    expect(decodeURIComponent(bad.headers.get('location'))).toContain('Adresse invalide');
  });

  it('suivi en direct : configuration automatique (adresse Nabu Casa, automatisation, test, activation)', async () => {
    const e = withHa(makeEnv(smsCfg()));
    AUTO_WAIT.ms = 0;
    class CloudWS {
      constructor() { this.h = {}; setTimeout(() => this.emit({ type: 'auth_required' }), 0); }
      addEventListener(t, f) { (this.h[t] ??= []).push(f); }
      emit(m) { for (const f of this.h.message ?? []) f({ data: JSON.stringify(m) }); }
      send(raw) {
        const m = JSON.parse(raw);
        if (m.type === 'auth') setTimeout(() => this.emit({ type: 'auth_ok' }), 0);
        if (m.type === 'cloud/status') setTimeout(() => this.emit({ id: m.id, type: 'result', success: true, result: { logged_in: true, remote_enabled: true, remote_domain: 'exemple.ui.nabu.casa' } }), 0);
      }
      close() {}
    }
    const prevWS = globalThis.WebSocket;
    globalThis.WebSocket = CloudWS;
    haRelay = e;
    try {
      const post = (body) => handleIngress(new Request('http://ingress/configuration/suivi-sms', { method: 'POST', body: new URLSearchParams(body) }), e, { user: 'Hôte' });
      automationRefused = true;
      let res = await post({ action: 'auto' });
      expect(decodeURIComponent(res.headers.get('location'))).toContain('refusé la création');
      automationRefused = false;
      res = await post({ action: 'auto' });
      expect(decodeURIComponent(res.headers.get('location'))).toContain('configuré et activé');
      const auto = calls.filter((c) => c.url.pathname === '/core/api/config/automation/config/lodgify_laundry_suivi_sms').at(-1);
      const cfg = JSON.parse(auto.init.body);
      const hook = await loadHook(e);
      expect(cfg.triggers[0]).toEqual({ trigger: 'webhook', webhook_id: hook.id, allowed_methods: ['POST'], local_only: false });
      expect(cfg.actions[0].event).toBe('lodgify_laundry_brevo_sms');
      expect(hook).toMatchObject({ baseUrl: 'https://exemple.ui.nabu.casa', enabled: true, autoConfigured: true });
      expect(JSON.stringify(cfg)).not.toContain(hook.secret);
    } finally {
      globalThis.WebSocket = prevWS;
      haRelay = null;
      automationRefused = false;
    }
  });

  it('un SMS refusé ne fait pas échouer le passage ni renvoyer le mail', async () => {
    const e = makeEnv(smsCfg());
    smsFail = true;
    const report = await runScheduled(e, THURSDAY_9H);
    expect(report.sites[0].announced).toEqual(['2026-12-07']);
    expect(pings()).toEqual(['/uuid/start', '/uuid']);
    await runScheduled(e, at('2026-12-03T09:00:00Z'));
    expect(mails()).toHaveLength(1);
    const log = [...e.STATE.data.entries()].filter(([k]) => k.startsWith('log:')).map(([, v]) => JSON.parse(v));
    expect(log.some((l) => l.failed && /SMS non envoyé/.test(l.subject))).toBe(true);
  });
});

describe('Brevo momentanément indisponible', () => {
  it('réessaie un envoi refusé en 503', async () => {
    brevoDown = 2;
    const report = await runScheduled(makeEnv(), THURSDAY_9H);
    expect(report.sites[0].announced).toEqual(['2026-12-07']);
    expect(mails()).toHaveLength(3); // 2 refus + 1 envoi
  });

  it('refait le passage plus tard si Brevo reste indisponible, sans doublon', async () => {
    const e = { ...makeEnv(), RUN_RETRY_MS: '1' };
    brevoDown = 3; // le premier passage échoue (3 essais), le second envoie
    const report = await runScheduled(e, THURSDAY_9H);
    expect(report.sites[0].announced).toEqual(['2026-12-07']);
    expect(mails()).toHaveLength(4); // 3 refus + 1 envoi, aucun doublon
    expect(pings()).toEqual(['/uuid/start', '/uuid']);
  });

  it('explique l’incident passager sur Aujourd’hui', async () => {
    const e = { ...makeEnv(), RUN_RETRY_MS: '1' };
    brevoDown = 100;
    await expect(runScheduled(e, THURSDAY_9H)).rejects.toThrow('HTTP 503');
    brevoDown = 0;
    const html = await (await handleIngress(new Request('http://ingress/'), e, { user: 'Hôte' })).text();
    expect(html).toContain('Brevo est momentanément indisponible');
    expect(html).toContain('Incident passager');
  });
});

describe('Lodgify lent ou injoignable', () => {
  it('réessaie un appel qui expire', async () => {
    timeouts = 2;
    const report = await runScheduled(makeEnv(), THURSDAY_9H);
    expect(report.sites[0].announced).toEqual(['2026-12-07']);
    expect(pings()).toEqual(['/uuid/start', '/uuid']);
  });

  it('refait le passage plus tard avant de signaler un échec', async () => {
    const e = { ...makeEnv(), RUN_RETRY_MS: '1' };
    timeouts = 4; // le premier passage échoue (4 essais), le second réussit
    const report = await runScheduled(e, THURSDAY_9H);
    expect(report.sites[0].announced).toEqual(['2026-12-07']);
    expect(pings()).toEqual(['/uuid/start', '/uuid']);
    expect(JSON.parse(e.STATE.data.get('meta:lastRun'))).toMatchObject({ ok: true });
  });

  it('signale l’échec s’il persiste, avec un message lisible', async () => {
    const e = { ...makeEnv(), RUN_RETRY_MS: '1' };
    timeouts = 100;
    await expect(runScheduled(e, THURSDAY_9H)).rejects.toThrow(/pas de réponse en 30 s après 4 essais/);
    expect(pings()).toEqual(['/uuid/start', '/uuid/fail']);
  });
});

// --- Interface -------------------------------------------------------------------

describe('interface', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(THURSDAY_9H);
  });
  const USER = { user: 'Hôte' };
  const get = async (e, path) => handleIngress(new Request(`http://ingress${path}`), e, USER);
  const post = async (e, path, fields, site = 'same-origin') => handleIngress(new Request(`http://ingress${path}`, {
    method: 'POST', headers: { 'sec-fetch-site': site }, body: new URLSearchParams(fields),
  }), e, USER);

  it('répond au contrôle de santé', async () => {
    expect(await (await get(makeEnv(), '/health')).text()).toBe('ok');
  });

  it('refuse un formulaire venant d’un autre site', async () => {
    expect((await post(makeEnv(), '/reglages', {}, 'cross-site')).status).toBe(403);
  });

  it('affiche l’état avec le contenu des mails', async () => {
    const html = await (await get(makeEnv(), '/')).text();
    expect(html).toContain('<h1>Aujourd’hui</h1>');
    expect(html).toContain('Annonce à envoyer : ramassage du lundi 7 décembre');
    expect(html).toContain('Envoyer maintenant');
    expect(html).toContain('id="a-traiter"'); // section À traiter (sans bandeau en doublon)
    expect(html).not.toContain('choses à traiter');
    expect(html).toContain('À traiter maintenant');
    expect(html).toContain('Stock le plus bas sur 14 jours');
    const ag = await (await get(makeEnv(), '/planning')).text(); // agenda par défaut
    expect(ag).toContain('À annoncer');
    expect(ag).toContain('Ramassage · linge de 2 départs');
    expect(ag).toContain('Détail, date, linge…');
    expect(ag).toContain('Commentaire…');
    expect(ag).toContain('Retour prévu');
    expect(ag).toContain('lot du lundi 7 décembre (pas encore enlevé)');
    expect(ag).not.toContain('pièces');
    expect(ag).toContain('Détails du stock');
    expect(ag).toContain('Lits possibles');
    expect(ag).toContain('href="/ramassage?site=pins&anchor=1&back=%2Fplanning%3Fvue%3Dagenda" data-drawer');
    expect(ag).toContain('>Annoncer</button>');
    // Une action depuis l'agenda revient sur l'agenda
    const back = await post(makeEnv(), '/actions/envoyer?site=pins&anchor=1&back=%2Fplanning', {});
    expect(decodeURIComponent(back.headers.get('location'))).toMatch(/^\/planning\?ok=Annonce envoyée/);
    // Une seule vue : les anciennes redirigent
    expect((await get(makeEnv(), '/planning?vue=stock')).headers.get('location')).toBe('/stock');
    expect((await get(makeEnv(), '/planning?vue=frise')).headers.get('location')).toBe('/planning');
    expect(ag).not.toContain('Autres vues');
    expect(html).toContain('href="https://github.com/kemathy/ha-lodgify-laundry-addon/blob/main/lodgify_laundry/DOCS.md"');
    const detail = await (await get(makeEnv(), '/ramassage?site=pins&anchor=1&partial=1')).text();
    expect(detail.startsWith('<!DOCTYPE')).toBe(false); // fragment pour le panneau latéral
    expect(detail).toContain('Aperçu du mail');
    expect(detail).toContain('linge des départs du');
  });

  it('guide la première configuration', async () => {
    const html = await (await get(makeEnv(normalizeConfig({})), '/')).text();
    expect(html).toContain('Bienvenue');
  });

  it('modifie le stock et garde la trace', async () => {
    const e = makeEnv();
    expect(await (await get(e, '/stock')).text()).toContain('Torchon');
    const res = await post(e, '/stock?site=pins', { q_torchon: '18', q_grande: '32', reason: 'Achat de 6 torchons' });
    expect(res.status).toBe(303);
    expect(storedConfig(e).sites[0].stock.torchon).toBe(18);
    const journal = await (await get(e, '/journal')).text();
    expect(journal).toContain('Torchon : 12 → 18');
    expect(journal).toContain('Achat de 6 torchons');
    expect(journal).toContain('Hôte');
  });

  it('liste les logements Lodgify et les rattache à un lieu', async () => {
    const e = makeEnv();
    const html = await (await get(e, '/logements')).text();
    expect(html).toContain('Studio');
    expect(html).toContain('Maison');
    await post(e, '/logements?id=11', { name: 'Studio', siteId: 'pins', enabled: 'on', bedsDouble: '1', bedsSingle: '0', q_main: '1' });
    expect(storedConfig(e).properties['11']).toMatchObject({ siteId: 'pins', enabled: true, bedsDouble: 1, bedsSingle: 0, qty: { main: 1 } });
  });

  it('crée, modifie et supprime un lieu', async () => {
    const e = makeEnv();
    await post(e, '/lieux/nouveau', { name: 'Maison de la mer' });
    expect(storedConfig(e).sites.map((s) => s.id)).toEqual(['pins', 'maison-de-la-mer']);
    await post(e, '/lieux?id=maison-de-la-mer', {
      name: 'Maison de la mer', to: 'mer@exemple.fr', cc: '', greeting: 'Bonjour,', signature: 'S', smsTo: '', smsSender: '',
      wd_1: 'on', wd_3: 'on', publicHolidays: 'on', noticeDays: '1', dirtyMaxDays: '2', reserveSets: '0',
    });
    expect(storedConfig(e).sites[1]).toMatchObject({ workdays: [1, 3], noticeDays: 1, dirtyMaxDays: 2, reserveSets: 0, laundry: { to: ['mer@exemple.fr'] } });
    expect((await post(e, '/lieux/supprimer?id=pins', {})).headers.get('location')).toContain('err=');
    await post(e, '/lieux/supprimer?id=maison-de-la-mer', {});
    expect(storedConfig(e).sites.map((s) => s.id)).toEqual(['pins']);
  });

  it('ajoute et retire des articles', async () => {
    const e = makeEnv();
    await post(e, '/articles', { new_label: 'Serviette de plage', new_basis: 'guest', new_qty: '1', del_taie: 'on' });
    const keys = storedConfig(e).items.map((i) => i.key);
    expect(keys).toContain('serviette-de-plage');
    expect(keys).not.toContain('taie');
  });

  it('enregistre les réglages généraux', async () => {
    const e = makeEnv();
    await post(e, '/reglages', { mailFrom: 'contact@exemple.fr', mailFromName: 'X', alertTo: 'a@b.fr', sendFrom: '8', sendUntil: '20' });
    expect(storedConfig(e).general).toMatchObject({ mailFrom: 'contact@exemple.fr', sendFrom: 8, sendUntil: 20, alertTo: ['a@b.fr'] });
  });

  it('règle les calculs et simule la répartition', async () => {
    const e = makeEnv();
    let html = await (await get(e, '/calculs?logement=10&a=2&e=2&b=0')).text();
    expect(html).toContain('1 double + 2 simples');
    await post(e, '/calculs', { fillOrder: 'doubles', infants: 'towels', unknownGuests: '4', pairAdults: 'on' });
    expect(storedConfig(e).calc).toEqual({ pairAdults: true, smallGroupOneDouble: false, fillOrder: 'doubles', infants: 'towels', unknownGuests: 4, mixedSharing: false, soloAdultDouble: false, childrenSingles: false });
    html = await (await get(e, '/calculs?logement=10&a=2&e=2')).text();
    expect(html).toContain('2 doubles');
    await post(e, '/calculs', { reset: '1' });
    expect(storedConfig(e).calc).toMatchObject({ pairAdults: true, smallGroupOneDouble: true, fillOrder: 'singles', unknownGuests: 0, soloAdultDouble: false, childrenSingles: true });
  });

  it('envoie une annonce tout de suite depuis l’interface', async () => {
    const e = makeEnv();
    const res = await post(e, '/actions/envoyer?site=pins&anchor=3', {});
    expect(res.headers.get('location')).toMatch(/^\/\?ok=Annonce/);
    expect(mails()[0].subject).toBe('Gîte Test – linge : ramassage du lundi 14 décembre');
    expect(pickupKeys(e)).toEqual(['pickup:pins:2026-12-14']);
  });

  it('attend la validation des correctifs en mode « à valider »', async () => {
    const e = makeEnv(config({ general: { mailFrom: 'hote@exemple.fr', mailFromName: 'Gîte Test', alertTo: ['hote@exemple.fr'], correctionMode: 'review' } }));
    await runScheduled(e, THURSDAY_9H);
    calls = [];
    bookings[1] = raw(2, '2026-12-04', '2026-12-06', { adults: 6 });
    const r = await runPipeline(e, { now: at('2026-12-03T10:00:00Z') });
    expect(r.sites[0].corrected).toEqual([]);
    expect(r.pending).toEqual([{ site: 'pins', date: '2026-12-07' }]);
    expect(mails()).toHaveLength(0);
    expect(await (await get(e, '/')).text()).toContain('Correctif à envoyer : ramassage du lundi 7 décembre');
    await post(e, '/actions/envoyer?site=pins&anchor=1', {});
    expect(mails()[0].subject.startsWith('CORRECTIF')).toBe(true);
    calls = [];
    expect((await runPipeline(e, { now: at('2026-12-03T11:00:00Z') })).pending).toEqual([]);
  });

  it('correctifs désactivés : rien ne part, le stock suit, envoi possible à la main', async () => {
    const e = makeEnv(config({ general: { mailFrom: 'hote@exemple.fr', mailFromName: 'Gîte Test', alertTo: ['hote@exemple.fr'], correctionMode: 'off' } }));
    await runScheduled(e, THURSDAY_9H);
    expect(mails().length).toBeGreaterThan(0); // l'annonce part toujours
    const reg = () => JSON.parse(e.STATE.data.get('pickup:pins:2026-12-07'));
    const before = reg().items;
    calls = [];
    bookings[1] = raw(2, '2026-12-04', '2026-12-06', { adults: 6 });
    const home = async () => (await get(e, '/')).text();
    expect(await home()).not.toContain('Correctif à envoyer');
    const r = await runPipeline(e, { now: at('2026-12-03T10:00:00Z') });
    expect(r.sites[0].corrected).toEqual([]);
    expect(r.pending).toEqual([]);
    expect(mails()).toHaveLength(0);
    expect(reg().unsent).toBe(true);
    expect(reg().items).not.toEqual(before);
    const page = await (await get(e, '/ramassage?site=pins&anchor=1')).text();
    expect(page).toContain('Modifié, non signalé');
    expect(page).toContain('Envoyer un correctif');
    // Réactivés : l'ancien changement ne part pas tout seul
    const c = storedConfig(e); c.general.correctionMode = 'auto'; e.STATE.data.set(CONFIG_KEY, JSON.stringify(c));
    await runPipeline(e, { now: at('2026-12-03T11:00:00Z') });
    expect(mails()).toHaveLength(0);
    // À la main
    await post(e, '/actions/envoyer?site=pins&anchor=1', {});
    expect(mails()[0].subject.startsWith('CORRECTIF')).toBe(true);
    expect(reg().unsent).toBeUndefined();
    // Une annulation part toujours
    c.general.correctionMode = 'off'; e.STATE.data.set(CONFIG_KEY, JSON.stringify(c));
    calls = []; bookings.splice(0, 2);
    await runPipeline(e, { now: at('2026-12-03T12:00:00Z') });
    expect(mails()).toHaveLength(1);
    expect(e.STATE.data.has('pickup:pins:2026-12-07')).toBe(false);
  });

  it('refuse une plage d’envoi vide', async () => {
    const e = makeEnv();
    const r = await post(e, '/reglages', { mailFrom: 'hote@exemple.fr', sendFrom: '19', sendUntil: '9' });
    expect(decodeURIComponent(r.headers.get('location'))).toContain('la fin doit être après');
    expect(storedConfig(e).general.sendUntil).not.toBe(9);
  });

  it('enregistrer les mails garde les notifications Home Assistant', async () => {
    const e = makeEnv(config({ general: { mailFrom: 'hote@exemple.fr', alertTo: ['hote@exemple.fr'], ha: { service: 'notify.mobile_app_iphone', notify: { announce: false } } } }));
    await post(e, '/reglages', { mailFrom: 'hote@exemple.fr', alertTo: 'hote@exemple.fr', sendFrom: '9', sendUntil: '19', correctionMode: 'off' });
    expect(storedConfig(e).general).toMatchObject({ correctionMode: 'off', ha: { service: 'notify.mobile_app_iphone', notify: { announce: false } } });
  });

  it('vérifie Brevo et envoie un mail de test', async () => {
    const e = makeEnv();
    let html = await (await post(e, '/reglages/brevo/verifier', {})).text();
    expect(html).toContain('Clé Brevo valide');
    expect(html).toContain('free · 300 envois');
    expect(html).toContain('authentifié (DKIM)');
    expect(mails()).toHaveLength(0);
    html = await (await post(e, '/reglages/brevo/test', { to: 'moi@exemple.fr' })).text();
    expect(html).toContain('Mail de test accepté par Brevo');
    expect(html).toContain('&lt;abc@smtp-relay.brevo.com&gt;');
    expect(mails()[0]).toMatchObject({ to: [{ email: 'moi@exemple.fr' }], subject: 'Test – Lodgify Laundry' });
    expect(await (await get(e, '/journal')).text()).toContain('Test – Lodgify Laundry');
    brevoFail = true;
    html = await (await post(e, '/reglages/brevo/test', { to: 'moi@exemple.fr' })).text();
    expect(html).toContain('Mail de test refusé');
    expect(html).toContain('Clé API Brevo refusée');
  });

  it('vue Lots : réservations, retour accepté d’office, « Pas reçu » avec nouvelle date', async () => {
    const e = makeEnv();
    bookings[0].guest = { name: 'Jeanne Test' };
    const stay = { id: '9', guestName: 'Paul Essai', propertyName: 'Gîte Test', arrival: '2026-11-27', departure: '2026-11-29', setup: { guests: 3, adults: 2, children: 1, infants: 0, doubles: 1, singles: 1, sofa: 0, assumed: false } };
    e.STATE.data.set('pickup:pins:2026-12-01', JSON.stringify({ siteId: 'pins', date: '2026-12-01', departures: ['9'], stays: [stay], items: { torchon: 3 }, returnBy: '2026-12-08', notifiedAt: '2026-11-27T09:00:00Z' }));
    e.STATE.data.set('pickup:pins:2026-11-20', JSON.stringify({ siteId: 'pins', date: '2026-11-20', departures: ['8'], items: { torchon: 2 }, returnBy: '2026-11-25', notifiedAt: '2026-11-18T09:00:00Z' }));
    expect((await get(e, '/planning?vue=lots')).headers.get('location')).toBe('/stock?vue=lots');
    let html = await (await get(e, '/stock?vue=lots')).text();
    expect(html).toContain('À la blanchisserie');
    expect(html).toContain('Paul Essai');
    expect(html).toContain('2 adultes, 1 enfant · 1 lit double, 1 lit simple');
    expect(html).toContain('Retour prévu le <b>mardi 8 décembre</b>');
    expect(html).toContain('Jeanne Test');
    expect(html).toContain('Reçu le <b>mercredi 25 novembre</b> <span class="mut">(date prévue, non confirmé)</span>');
    // Finalement pas reçu : nouvelle date, retour sur la vue Lots
    const res = await post(e, '/retour?site=pins&date=2026-11-20&back=%2Fstock%3Fvue%3Dlots', { mode: 'reporter', to: 'custom', custom: '2026-12-04' });
    expect(res.headers.get('location')).toMatch(/^\/stock\?vue=lots&ok=/);
    expect(JSON.parse(e.STATE.data.get('pickup:pins:2026-11-20')).returnDelayTo).toBe('2026-12-04');
    html = await (await get(e, '/stock?vue=lots')).text();
    expect(html).toContain('Retour reporté au <b>vendredi 4 décembre</b>');
    // Retour à une date précise (dépôt annoncé par la blanchisserie), commentaire
    await post(e, '/retour?site=pins&date=2026-12-01&back=%2Fstock%3Fvue%3Dlots', { mode: 'revenu', date: '2026-12-02' });
    expect(JSON.parse(e.STATE.data.get('pickup:pins:2026-12-01')).returnedAt).toBe('2026-12-02');
    await post(e, '/lot/note?site=pins&date=2026-12-01', { text: '2 draps tachés' });
    html = await (await get(e, '/stock?vue=lots')).text();
    expect(html).toContain('2 draps tachés');
    expect(html).toContain('1 j de traitement');
    expect(html).toContain('Enlèvement réalisé');
    expect(html).toContain('Enlèvement considéré comme fait');
    // Enlèvement confirmé (fait le lendemain) : durée calculée depuis la vraie date
    await post(e, '/lot/enleve?site=pins&date=2026-12-01&back=%2Fstock%3Fvue%3Dlots', { mode: 'ok', date: '2026-12-02' });
    expect(JSON.parse(e.STATE.data.get('pickup:pins:2026-12-01')).pickedUpOn).toBe('2026-12-02');
    html = await (await get(e, '/stock?vue=lots')).text();
    expect(html).toContain('Enlèvement confirmé le <b>mercredi 2 décembre</b>');
    expect(html).toContain('0 j de traitement');
    const lot = await (await get(e, '/lot?site=pins&date=2026-12-01')).text();
    expect(lot).toContain('id="enlevement"');
    expect(JSON.parse(e.STATE.data.get('pickup:pins:2026-12-01')).events.map((x) => x.text)).toContain('Enlèvement confirmé (fait le mercredi 2 décembre)');
    expect(lot).toContain('2 draps tachés');
    // Confirmé longtemps après : enlevé 4 jours avant la date prévue, accepté ; trop loin, refusé
    await post(e, '/lot/enleve?site=pins&date=2026-12-01', { mode: 'ok', date: '2026-11-27' });
    expect(JSON.parse(e.STATE.data.get('pickup:pins:2026-12-01')).pickedUpOn).toBe('2026-11-27');
    const far = await post(e, '/lot/enleve?site=pins&date=2026-12-01', { mode: 'ok', date: '2026-09-01' });
    expect(decodeURIComponent(far.headers.get('location'))).toContain('trop éloignée');
    const bad = await post(e, '/lot/enleve?site=pins&date=2026-12-01', { mode: 'ok', date: '2027-01-01' });
    expect(decodeURIComponent(bad.headers.get('location'))).toContain('à l’avance');
    // Statistiques : archive et durée de traitement
    html = await (await get(e, '/stock?vue=stats')).text();
    expect(html).toContain('Enlèvements par mois');
    expect(e.STATE.data.has('lotarch:pins:2026-12-01')).toBe(true);
    expect(html).toContain('Retours confirmés');
    await post(e, '/lot/note?site=pins&date=2026-12-01', { text: '' });
    expect(e.STATE.data.has('lotnote:pins:2026-12-01')).toBe(false);
  });

  it('saisit les lessives d’un lot et rapproche la facture mensuelle', async () => {
    const e = makeEnv();
    e.STATE.data.set('pickup:pins:2026-11-20', JSON.stringify({ siteId: 'pins', date: '2026-11-20', departures: ['8'], items: { torchon: 2 }, returnBy: '2026-11-25', notifiedAt: '2026-11-18T09:00:00Z' }));
    // Tarifs : prestations par défaut (18 et 23 kg) à compléter, plus une nouvelle
    let html = await (await get(e, '/lieux')).text();
    expect(html).toContain('tarifs de la blanchisserie');
    expect(html).toContain('Machine 18 kg (prix à renseigner)');
    await post(e, '/lieux/tarifs?id=pins', { sid_0: 'm18', slabel_0: 'Machine 18 kg', sprice_0: '12,50', sid_1: 'm23', slabel_1: 'Machine 23 kg', sprice_1: '15', sid_2: '', slabel_2: 'Séchage', sprice_2: '4', sid_3: '', slabel_3: '', sprice_3: '' });
    const cfg = JSON.parse(e.STATE.data.get('config'));
    expect(cfg.sites[0].services).toEqual([{ id: 'm18', label: 'Machine 18 kg', price: 12.5 }, { id: 'm23', label: 'Machine 23 kg', price: 15 }, { id: 'sechage', label: 'Séchage', price: 4 }]);
    // Lot revenu sans saisie : invitation à saisir
    html = await (await get(e, '/stock?vue=lots')).text();
    expect(html).toContain('Saisir les lessives du ticket');
    let lot = await (await get(e, '/lot?site=pins&date=2026-11-20')).text();
    expect(lot).toContain('id="lessives"');
    expect(lot).toContain('name="q_m23"');
    const r = await post(e, '/lot/lessives?site=pins&date=2026-11-20&back=%2Fstock%3Fvue%3Dlots', { q_m18: '2', q_m23: '1', q_sechage: '0', on: '2026-11-25' });
    expect(decodeURIComponent(r.headers.get('location'))).toMatch(/^\/stock\?vue=lots&ok=3 lessives enregistrées/);
    const w = JSON.parse(e.STATE.data.get('lotwash:pins:2026-11-20'));
    expect(w).toMatchObject({ count: 3, total: 40, on: '2026-11-25' });
    // Un tarif qui change ne réécrit pas le lot déjà saisi
    await post(e, '/lieux/tarifs?id=pins', { sid_0: 'm18', slabel_0: 'Machine 18 kg', sprice_0: '20', sid_1: 'm23', slabel_1: 'Machine 23 kg', sprice_1: '15' });
    lot = await (await get(e, '/lot?site=pins&date=2026-11-20')).text();
    expect(lot).toContain('3 lessives');
    expect(lot).toContain('12,50');
    html = await (await get(e, '/stock?vue=lots')).text();
    expect(html).toContain('2 × Machine 18 kg, 1 × Machine 23 kg');
    // Statistiques : coût, facture et écart
    html = await (await get(e, '/stock?vue=stats')).text();
    expect(html).toContain('Coûts de la blanchisserie');
    expect(html).toMatch(/40,00\s€/);
    await post(e, '/stock/facture?site=pins&mois=2026-11', { amount: '42,50' });
    html = await (await get(e, '/stock?vue=stats')).text();
    expect(html).toMatch(/\+2,50\s€/);
    expect(JSON.parse(e.STATE.data.get('invoice:pins:2026-11')).amount).toBe(42.5);
    // Réglage : facture par date d'enlèvement
    expect(JSON.parse(e.STATE.data.get('config')).sites[0].billingBasis).toBe('ticket');
    await post(e, '/lieux/tarifs?id=pins', { billingBasis: 'pickup', sid_0: 'm18', slabel_0: 'Machine 18 kg', sprice_0: '20' });
    expect(JSON.parse(e.STATE.data.get('config')).sites[0].billingBasis).toBe('pickup');
    expect(await (await get(e, '/stock?vue=stats')).text()).toContain('date d’enlèvement du lot');
    // Effacer
    await post(e, '/lot/lessives?site=pins&date=2026-11-20', { clear: '1' });
    expect(e.STATE.data.has('lotwash:pins:2026-11-20')).toBe(false);
  });

  it('marque un retour comme revenu ou le reporte', async () => {
    const e = makeEnv();
    e.STATE.data.set('pickup:pins:2026-12-01', JSON.stringify({ siteId: 'pins', date: '2026-12-01', departures: ['9'], items: { torchon: 3 }, returnBy: '2026-12-08', notifiedAt: '2026-11-27T09:00:00Z' }));
    let html = await (await get(e, '/planning')).text();
    expect(html).toContain('Retour du linge');
    expect(html).toContain('lot du mardi 1 décembre');
    html = await (await get(e, '/retour?site=pins&date=2026-12-01')).text();
    expect(html).toContain('Attendu le mardi 8 décembre');
    expect(html).toContain('Marquer comme revenu');
    await post(e, '/retour?site=pins&date=2026-12-01', { mode: 'reporter', to: '2026-12-10' });
    expect(JSON.parse(e.STATE.data.get('pickup:pins:2026-12-01')).returnDelayTo).toBe('2026-12-10');
    expect(await (await get(e, '/planning')).text()).toContain('Reporté');
    await post(e, '/retour?site=pins&date=2026-12-01', { mode: 'revenu', date: '2026-12-03' });
    const entry = JSON.parse(e.STATE.data.get('pickup:pins:2026-12-01'));
    expect(entry.returnedAt).toBe('2026-12-03');
    expect(entry.returnDelayTo).toBeUndefined();
    expect(await (await get(e, '/')).text()).not.toContain('Retours attendus');
  });

  it('affiche le stock projeté et la configuration', async () => {
    const e = makeEnv();
    const stock = await (await get(e, '/stock')).text();
    expect(stock).toContain('Rupture prévue');
    expect(stock).toContain('Min. 30 j');
    expect(stock).toContain('Explorer dans le temps');
    const json = stock.match(/<script type="application\/json" class="sx-data">([^<]*)<\/script>/);
    const data = JSON.parse(json[1]);
    expect(data.days).toHaveLength(60);
    expect(data.days[0].c).toHaveLength(data.keys.length);
    expect(data.keys).toContain('torchon');
    const jour = await (await get(e, '/stock?jour=2026-12-10')).text();
    expect(jour).toContain('"day":"2026-12-10"');
    const hub = await (await get(e, '/configuration')).text();
    expect(hub).toContain('Lieux et blanchisseries');
    expect(hub).toContain('Règles de calcul');
  });

  it('explique dans le mail d’alerte et l’app pourquoi le linge est nécessaire à cette date', async () => {
    const cfg = () => config({ sites: [site('pins', { returnDays: 5 })] });
    bookings.push(raw(4, '2026-12-08', '2026-12-10', { adults: 8 }));
    const r = await runPipeline(makeEnv(cfg()), { now: THURSDAY_9H });
    const m = mails().find((x) => x.subject.includes('point à vérifier'));
    expect(m.textContent).toContain('délai de retour convenu');
    expect(m.textContent).toMatch(/· Arrivée le .+ : /);
    expect(m.htmlContent).toContain('Pourquoi cette date ?');
    expect(m.htmlContent).toMatch(/il en faut \d+, il en restera/);
    const html = await (await get(makeEnv(cfg()), '/')).text();
    expect(html).toContain('Pourquoi cette date ?');
    expect(html).toContain('À préparer :');
    // Planning : les alertes du ramassage sont repliées sur sa ligne, sans ligne d'alerte en double
    const ag = await (await get(makeEnv(cfg()), '/planning')).text();
    const fold = ag.match(/<details class="ag-al">[\s\S]*?<\/details>/)[0];
    expect(fold).toMatch(/\d alertes?<\/span><em>Voir<\/em>/);
    expect(fold).toContain('Délai de retour convenu');
    expect(ag.replace(/<details class="ag-al">[\s\S]*?<\/details>/g, '')).not.toContain('Délai de retour convenu');
  });

  it('propose des actions et permet d’acquitter une alerte', async () => {
    const cfg = () => config({ sites: [site('pins', { closures: [{ from: '2026-12-07', to: '2026-12-11', label: 'Congés' }] })] });
    const text = 'blanchisserie indisponible (Congés) : le linge du départ du dimanche 6 décembre attendra le ramassage du lundi 14 décembre';
    // Sans acquittement, l'alerte part par mail
    await runPipeline(makeEnv(cfg()), { now: THURSDAY_9H });
    expect(mails().some((m) => m.subject.includes('point à vérifier') && m.textContent.includes(text))).toBe(true);
    calls = [];
    const e = makeEnv(cfg());
    let html = await (await get(e, '/')).text();
    expect(html).toContain('Blanchisserie indisponible (Congés) : le linge du départ du dimanche 6 décembre');
    expect(html).toContain('le linge sale attendra sa réouverture');
    expect(html).toContain('/ramassage/manuel?site=pins&amp;anchor=2'.replace('&amp;', '&'));
    expect(html).toContain('Voir les indisponibilités');
    const id = html.match(/name="id" value="([0-9a-f]{8})"/)[1];
    await post(e, '/alertes/acquitter', { id, site: 'pins', text });
    html = await (await get(e, '/')).text();
    expect(html).toContain('Alertes ignorées ou reportées (1)');
    expect(html).toContain('Ignorée le');
    expect(html).toContain('Réactiver');
    // « Plus tard » : masquée jusqu'à demain matin
    await post(e, '/alertes/reactiver', { id });
    await post(e, '/alertes/plus-tard', { id, site: 'pins', text });
    expect(JSON.parse(e.STATE.data.get(`ack:${id}`)).until).toBeTruthy();
    expect(await (await get(e, '/')).text()).toContain('Reportée à demain');
    await runPipeline(e, { now: THURSDAY_9H });
    expect(mails().some((m) => m.textContent?.includes(text))).toBe(false);
    await post(e, '/alertes/reactiver', { id });
    expect(e.STATE.data.has(`ack:${id}`)).toBe(false);
  });

  it('gère les indisponibilités de la blanchisserie', async () => {
    const e = makeEnv();
    await post(e, '/lieux/fermeture/ajouter?id=pins', { from: '2026-12-11', to: '2026-12-07', label: 'Congés' });
    expect(storedConfig(e).sites[0].closures).toEqual([{ from: '2026-12-07', to: '2026-12-11', label: 'Congés' }]);
    const html = await (await get(e, '/')).text();
    expect(html).toContain('Blanchisserie indisponible du lundi 7 décembre au vendredi 11 décembre');
    expect(html).toContain('Annonce à envoyer : ramassage du vendredi 4 décembre');
    expect(await (await get(e, '/lieux')).text()).toContain('indisponibilités de la blanchisserie');
    expect(await (await get(e, '/planning')).text()).toContain('Blanchisserie fermée jusqu’au vendredi 11 décembre');
    await post(e, '/lieux/fermeture/supprimer?id=pins&i=0', {});
    expect(storedConfig(e).sites[0].closures).toEqual([]);
  });

  it('Aujourd’hui : annonce blanchisserie prévue, envoyée ou aucune', async () => {
    const e = makeEnv();
    let html = await (await get(e, '/')).text();
    expect(html).toMatch(/Annonce prévue[^<]*· <a[^>]*>ramassage du lundi 7 décembre/);
    expect(html).toContain('Pas d’annonce blanchisserie'); // demain
    await runScheduled(e, THURSDAY_9H);
    html = await (await get(e, '/')).text();
    expect(html).toMatch(/Annonce envoyée à \d\d:\d\d · <a[^>]*>ramassage du lundi 7 décembre/);
  });

  it('affiche la chronologie', async () => {
    expect((await get(makeEnv(), '/chronologie')).status).toBe(200);
    const lots = await (await get(makeEnv(), '/stock?vue=lots')).text();
    expect(lots).toContain('Enlèvement le lun. 7 déc.');
    expect(lots).toContain('À enlever');
    expect(lots).toMatch(/4 adultes · \d+ lits? /);
    expect(lots).toContain('href="/ramassage?site=pins&anchor=1" data-drawer');
  });


  it('change la date d’un ramassage à la main, et la rétablit', async () => {
    const e = makeEnv();
    await post(e, '/ramassage/date?site=pins&anchor=1', { date: '2026-12-08', back: '/planning' });
    expect(JSON.parse(e.STATE.data.get('adjust:pins')).overrides['1']).toMatchObject({ date: '2026-12-08', originalDate: '2026-12-07' });
    let html = await (await get(e, '/ramassage?site=pins&anchor=1')).text();
    expect(html).toContain('Ramassage du mardi 8 décembre');
    expect(html).toContain('prévu initialement le lundi 7 décembre');
    html = await (await get(e, '/planning')).text();
    expect(html).toContain('Date modifiée');
    // Les autres ajustements gardent la date
    await post(e, '/ramassage?site=pins&anchor=1', { q_torchon: '2', ret: 'auto' });
    expect(JSON.parse(e.STATE.data.get('adjust:pins')).overrides['1']).toMatchObject({ date: '2026-12-08', items: { torchon: 2 } });
    // Avant le départ : refusé
    const res = await post(e, '/ramassage/date?site=pins&anchor=1', { date: '2026-12-05' });
    expect(decodeURIComponent(res.headers.get('location'))).toContain('ne peut pas partir avant');
    // Retour à la date calculée
    await post(e, '/ramassage/date?site=pins&anchor=1', { date: '' });
    expect(JSON.parse(e.STATE.data.get('adjust:pins')).overrides['1'].date).toBeUndefined();
    html = await (await get(e, '/ramassage?site=pins&anchor=1')).text();
    expect(html).toContain('Ramassage du lundi 7 décembre');
  });

  it('déplace un ramassage déjà annoncé : l’annonce suit, un correctif est à envoyer', async () => {
    const e = makeEnv();
    await runScheduled(e, THURSDAY_9H);
    expect(pickupKeys(e)).toEqual(['pickup:pins:2026-12-07']);
    await post(e, '/ramassage/date?site=pins&anchor=1', { date: '2026-12-09' });
    expect(pickupKeys(e)).toEqual(['pickup:pins:2026-12-09']);
    expect(JSON.parse(e.STATE.data.get('pickup:pins:2026-12-09')).movedFrom).toBe('2026-12-07');
    const html = await (await get(e, '/ramassage?site=pins&anchor=1')).text();
    expect(html).toContain('Ramassage du mercredi 9 décembre');
    expect(html).toContain('prévu initialement le lundi 7 décembre');
    expect(html).toContain('Envoyer le correctif');
    // Retour sur le panneau du ramassage après une action d'enlèvement, trace dans l'historique
    const res = await post(e, `/lot/enleve?site=pins&date=2026-12-09&back=${encodeURIComponent('/ramassage?site=pins&anchor=1')}`, { mode: 'annuler' });
    expect(res.headers.get('location')).toMatch(/^\/ramassage\?site=pins&anchor=1&ok=/);
    const panel = await (await get(e, '/ramassage?site=pins&anchor=1')).text();
    expect(panel).toContain('Confirmation d’enlèvement annulée');
  });

  it('corrige le stock par valeur (total, propre, sorti, réserve) sans casser les calculs', async () => {
    const e = makeEnv();
    const now = new Date('2026-12-05T10:00:00Z'); // linge sale des départs du 4 en attente du ramassage du 7
    const st = async () => (await loadState(e, now, { fresh: true })).plans.find((p) => p.site.id === 'pins');
    vi.setSystemTime(now);
    try {
      let plan = await st();
      const out0 = plan.stockNow.out.torchon;
      const clean0 = plan.stockNow.clean.torchon;
      const total0 = plan.stockNow.total.torchon;
      // Propre compté au placard : le total s'ajuste, le sorti ne bouge pas
      let res = await post(e, '/stock/corriger', { site: 'pins', key: 'torchon', field: 'propre', value: String(clean0 - 2), reason: 'inventaire' });
      expect(decodeURIComponent(res.headers.get('location'))).toContain('propre au placard');
      plan = await st();
      expect(plan.stockNow.total.torchon).toBe(total0 - 2);
      expect(plan.stockNow.out.torchon).toBe(out0);
      // Sorti : +3 rattachés au linge sale du prochain ramassage, total inchangé, revient propre avec le lot
      res = await post(e, '/stock/corriger', { site: 'pins', key: 'torchon', field: 'sorti', value: String(out0 + 3) });
      expect(decodeURIComponent(res.headers.get('location'))).toContain('ramassage du lundi 7 décembre');
      plan = await st();
      expect(plan.stockNow.out.torchon).toBe(out0 + 3);
      expect(plan.stockNow.clean.torchon).toBe(clean0 - 2 - 3);
      const ret = plan.projection.find((x) => x.kind === 'return' && x.pickup?.date === '2026-12-07');
      expect(ret.items.torchon).toBe(plan.pickups.find((p) => p.date === '2026-12-07').items.torchon + 3);
      // Réserve fixée à la main, puis automatique
      await post(e, '/stock/corriger', { site: 'pins', key: 'torchon', field: 'reserve', value: '9' });
      expect((await st()).stockNow.reserve.torchon).toBe(9);
      await post(e, '/stock/corriger', { site: 'pins', key: 'torchon', field: 'reserve', auto: '1' });
      expect((await st()).stockNow.reserve.torchon).not.toBe(9);
      const html = await (await get(e, '/stock')).text();
      expect(html).toContain('class="stepv"');
      expect(html).toContain('id="stepsheet"');
    } finally {
      vi.useRealTimers();
    }
  });

  it('inventaire pas à pas : récapitulatif, écarts corrigés, journalisé', async () => {
    const e = makeEnv();
    let html = await (await get(e, '/stock/inventaire?site=pins')).text();
    expect(html).toContain('Article 1 sur');
    const state = await loadState(e);
    const plan = state.plans.find((p) => p.site.id === 'pins');
    const [a, b] = state.config.items;
    const q = new URLSearchParams({ site: 'pins', i: String(state.config.items.length), [`c_${a.key}`]: String(plan.stockNow.clean[a.key] + 1), [`c_${b.key}`]: String(plan.stockNow.clean[b.key]) });
    html = await (await get(e, `/stock/inventaire?${q}`)).text();
    expect(html).toContain('Récapitulatif');
    expect(html).toContain('1 écart');
    const res = await post(e, '/stock/inventaire', Object.fromEntries([...q].filter(([k]) => k !== 'i')));
    expect(decodeURIComponent(res.headers.get('location'))).toContain('1 écart corrigé');
    const invs = JSON.parse(e.STATE.data.get('inventory:pins'));
    expect(invs[0]).toMatchObject({ counted: 2, diffs: 1 });
    const after = (await loadState(e, new Date(), { fresh: true })).plans.find((p) => p.site.id === 'pins');
    expect(after.stockNow.clean[a.key]).toBe(plan.stockNow.clean[a.key] + 1);
    html = await (await get(e, '/stock')).text();
    expect(html).toContain('dernier inventaire le');
    html = await (await get(e, '/journal')).text();
    expect(html).toMatch(/Inventaire [^:<]+ : 2 article\(s\) compté\(s\), 1 écart\(s\)/);
  });

  it('ajuste un ramassage depuis sa page', async () => {
    const e = makeEnv();
    const html = await (await get(e, '/ramassage?site=pins&anchor=1')).text();
    expect(html).toContain('Ramassage du lundi 7 décembre');
    expect(html).toContain('name="q_torchon" value="6"');
    expect(html).toContain('J+3 ouvrés');
    expect(html).toContain('stock suffisant');
    await post(e, '/ramassage?site=pins&anchor=1', { q_torchon: '2', q_grande: '8', ret: 'd3', mailNote: 'Code 1234' });
    const adj = JSON.parse(e.STATE.data.get('adjust:pins'));
    expect(adj.overrides['1']).toMatchObject({ items: { torchon: 2 }, returnMode: 'days', returnDays: 3, mailNote: 'Code 1234', skip: false, by: 'Hôte' });
    const state = await (await get(e, '/planning')).text();
    expect(state).toContain('Ajusté');
    const detail = await (await get(e, '/ramassage?site=pins&anchor=1')).text();
    expect(detail).toContain('name="q_torchon" value="2"');
    expect(detail).toContain('Code 1234');
    await post(e, '/ramassage/retablir?site=pins&anchor=1', {});
    expect(JSON.parse(e.STATE.data.get('adjust:pins')).overrides).toEqual({});
  });

  it('fusionne, sépare et passe un ramassage en gestion manuelle', async () => {
    const e = makeEnv();
    let html = await (await get(e, '/ramassage?site=pins&anchor=1')).text();
    expect(html).toContain('Fusionner avec le lundi 14 décembre');
    await post(e, '/ramassage/fusionner?site=pins&anchor=1&with=3', {});
    html = await (await get(e, '/planning')).text();
    expect(html).toContain('Fusionné');
    expect(await (await get(e, '/')).text()).not.toContain('ramassage du lundi 7 décembre');
    const id = JSON.parse(e.STATE.data.get('adjust:pins')).merges[0].id;
    await post(e, `/ramassage/separer?site=pins&merge=${id}`, {});
    expect((await (await get(e, '/')).text())).toContain('ramassage du lundi 7 décembre');
    await post(e, '/ramassage/manuel?site=pins&anchor=1', {});
    html = await (await get(e, '/planning')).text();
    expect(html).toContain('Géré à la main');
    expect(await (await get(e, '/ramassage?site=pins&anchor=1')).text()).toContain('Reprendre l’envoi auto');
  });

  it('enregistre le délai de retour et le modèle de mail d’un lieu', async () => {
    const e = makeEnv();
    await post(e, '/lieux?id=pins', { name: 'Gîte Test', to: 'b@exemple.fr', wd_1: 'on', wd_2: 'on', noticeDays: '2', dirtyMaxDays: '3', reserveSets: '1', returnDays: '4',
      m_format: 'short', m_subject: 'Linge {date}', m_intro: '', m_block: '', m_outro: 'Merci' });
    const site = storedConfig(e).sites[0];
    expect(site.returnDays).toBe(4);
    expect(site.mail).toMatchObject({ format: 'short', subject: 'Linge {date}', outro: 'Merci' });
  });

  it('réessaie quand Lodgify limite le débit, et réutilise le cache', async () => {
    const e = makeEnv();
    throttle = 2;
    let html = await (await get(e, '/')).text();
    expect(html).toContain('Stock le plus bas');
    const lodgifyCalls = () => calls.filter((c) => c.url.hostname === 'api.lodgify.com').length;
    const before = lodgifyCalls();
    html = await (await get(e, '/')).text();
    expect(lodgifyCalls()).toBe(before); // cache de moins de 5 min
    // cache périmé + Lodgify qui refuse : dernières données, signalées
    const cached = JSON.parse(e.STATE.data.get('cache:lodgify'));
    e.STATE.data.set('cache:lodgify', JSON.stringify({ ...cached, fetchedAt: new Date(Date.now() - 3600e3).toISOString() }));
    throttle = 100;
    html = await (await get(e, '/')).text();
    expect(html).toContain('dernières données connues');
    expect(html).toContain('Stock le plus bas');
  });

  it('explique le refus de Lodgify sans données en cache', async () => {
    const e = makeEnv();
    throttle = 100;
    const html = await (await get(e, '/')).text();
    expect(html).toContain('Lodgify limite le nombre d');
  });

  it('lance un passage et permet d’oublier une annonce', async () => {
    const e = makeEnv();
    const res = await post(e, '/actions/run', {});
    expect(decodeURIComponent(res.headers.get('location'))).toContain('1 envoi(s) effectué(s)');
    expect(pickupKeys(e)).toEqual(['pickup:pins:2026-12-07']);
    const html = await (await get(e, '/planning')).text();
    expect(html).toContain('Annoncé');
    expect(await (await get(e, '/journal')).text()).toContain('Gîte Test – linge : ramassage du lundi 7 décembre');
    await post(e, '/actions/forget', { key: 'pins:2026-12-07' });
    expect(pickupKeys(e)).toEqual([]);
  });

  it('actualise les données Lodgify sans rien envoyer, malgré le cache récent', async () => {
    const e = makeEnv();
    await get(e, '/planning');
    calls = [];
    const res = await post(e, '/actions/actualiser', { back: '/planning' });
    const loc = decodeURIComponent(res.headers.get('location'));
    expect(loc).toMatch(/^\/planning\?ok=Données Lodgify actualisées/);
    expect(calls.some((c) => c.url.hostname === 'api.lodgify.com')).toBe(true);
    expect(mails()).toEqual([]);
    expect(pickupKeys(e)).toEqual([]);
    expect(await (await get(e, '/')).text()).toContain('/actions/actualiser');
  });

  it('actualiser : retour limité aux pages connues, erreur Lodgify expliquée', async () => {
    const e = makeEnv();
    throttle = 100;
    const res = await post(e, '/actions/actualiser', { back: 'https://evil.example/' });
    const loc = decodeURIComponent(res.headers.get('location'));
    expect(loc).toMatch(/^\/\?err=Lodgify limite/);
  });

  it('renvoie le plan en JSON', async () => {
    const body = await (await get(makeEnv(), '/api/plan')).json();
    expect(body.sites[0].site).toBe('pins');
  });
});

// --- Ménage ---------------------------------------------------------------------------

describe('ménage : rappels SMS et alertes', () => {
  // Numéros fictifs (plage réservée à la fiction)
  const HOLDER = { id: 'a', name: 'Alice Fictive', phone: '+33639980011', sites: { pins: { role: 'holder' } } };
  const BACKUP = { id: 'b', name: 'Bruno Fictif', phone: '+33639980012', sites: { pins: { role: 'backup', order: 1 } } };
  /** Plage d'envoi du module (par défaut toute la journée). */
  const allDay = (e, from = 0, until = 24) => { const c = storedConfig(e); Object.assign(c.general, { sendFrom: from, sendUntil: until }); e.STATE.data.set(CONFIG_KEY, JSON.stringify(c)); return e; };
  const cleanEnv = (cleaning = {}, staff = [HOLDER, BACKUP]) => {
    const e = makeEnv(config({ cleaning: { mode: 'live', managerPhone: '+33639980001', sender: 'GiteTest', ...cleaning } }));
    e.STATE.data.set('cleaning:staff', JSON.stringify(staff));
    e.HC_CLEANING_URL = 'https://hc-ping.com/menage';
    return e;
  };
  const sms = () => calls.filter((c) => c.url.pathname === '/v3/transactionalSMS/sms').map((c) => JSON.parse(c.init.body));
  const PARIS_18H05 = at('2026-12-03T17:05:00Z');
  let processCleaning;
  beforeEach(async () => { ({ processCleaning } = await import('../src/cleaningRun.js')); });

  it('n’envoie rien avant l’heure réglée, puis le rappel du lendemain à 18 h, une seule fois', async () => {
    const e = cleanEnv();
    await processCleaning(e, THURSDAY_9H);
    expect(sms()).toEqual([]);
    const out = await processCleaning(e, PARIS_18H05);
    expect(out.sent).toHaveLength(1);
    expect(sms()).toHaveLength(1);
    expect(sms()[0]).toMatchObject({ recipient: '+33639980011', sender: 'GiteTest', tag: 'menage' });
    expect(sms()[0].content).toMatch(/^Rappel menage demain 04\/12 : Gite Test - depart 11h\./);
    expect(sms()[0].content).toMatch(/Arrivee 16h \(4 pers\./);
    expect(sms()[0].content).toMatch(/Questions : 06 39 98 00 01$/);
    await processCleaning(e, at('2026-12-03T17:25:00Z'));
    expect(sms()).toHaveLength(1); // idempotent
    expect(pings()).toContain('/menage');
    // Journal : numéro masqué
    const log = [...e.STATE.data.entries()].filter(([k]) => k.startsWith('log:')).map(([, v]) => JSON.parse(v));
    expect(log.find((l) => l.kind === 'menage-reminder').to).toEqual(['+33 6 •• •• •• 11']);
  });

  it('envoie tout de suite une rotation qui apparaît après l’heure, et un changement après envoi', async () => {
    const e = allDay(cleanEnv());
    await processCleaning(e, PARIS_18H05);
    bookings[1] = raw(2, '2026-12-04', '2026-12-06', { adults: 6 }); // l'arrivée du jour change
    await runPipeline(e, { now: at('2026-12-03T17:40:00Z'), dryRun: true }).catch(() => {});
    await processCleaning(e, at('2026-12-03T19:10:00Z'));
    expect(sms()).toHaveLength(2);
    expect(sms()[1].content).toMatch(/^Changement menage demain 04\/12/);
    expect(sms()[1].content).toMatch(/6 pers\./);
  });

  it('annule le rappel si la réservation est annulée après l’envoi', async () => {
    const e = allDay(cleanEnv());
    await processCleaning(e, PARIS_18H05);
    bookings.splice(0, 1);
    await processCleaning(e, at('2026-12-03T19:30:00Z'));
    expect(sms()).toHaveLength(2);
    expect(sms()[1].content).toMatch(/^Annulation : menage du 04\/12 annule/);
  });

  it('rodage : tout part vers le gérant, préfixé', async () => {
    const e = cleanEnv({ mode: 'test' });
    await processCleaning(e, PARIS_18H05);
    expect(sms()[0].recipient).toBe('+33639980001');
    expect(sms()[0].content).toMatch(/^\[TEST Alice Fictive\] Rappel menage/);
  });

  it('remplaçant si le titulaire est absent ; non couverte sinon, alerte une seule fois', async () => {
    const e = cleanEnv();
    e.STATE.data.set('cleaning:unavail', JSON.stringify([{ staffId: 'a', from: '2026-12-01', to: '2026-12-31' }]));
    await processCleaning(e, PARIS_18H05);
    expect(sms()[0].recipient).toBe('+33639980012');
    const e2 = cleanEnv({}, [HOLDER]);
    e2.STATE.data.set('cleaning:unavail', JSON.stringify([{ staffId: 'a', from: '2026-12-01', to: '2026-12-31' }]));
    calls.length = 0;
    const out = await processCleaning(e2, THURSDAY_9H);
    expect(out.uncovered.length).toBe(3);
    const alert = mails().find((m) => /Ménage/.test(m.subject));
    expect(alert.textContent).toMatch(/Personne pour le ménage du vendredi 4 décembre/);
    calls.length = 0;
    await processCleaning(e2, at('2026-12-03T09:00:00Z'));
    expect(mails()).toEqual([]); // déjà signalé
  });

  it('3 essais espacés de 10 minutes, puis alerte et ping d’échec', async () => {
    const e = cleanEnv();
    smsFail = true;
    await processCleaning(e, PARIS_18H05);
    await processCleaning(e, at('2026-12-03T17:08:00Z')); // trop tôt pour réessayer
    expect(sms()).toHaveLength(1);
    await processCleaning(e, at('2026-12-03T17:16:00Z'));
    const out = await processCleaning(e, at('2026-12-03T17:27:00Z'));
    expect(sms()).toHaveLength(3);
    expect(out.failed).toHaveLength(1);
    expect(mails().some((m) => /SMS de rappel non envoyé à Alice Fictive/.test(m.textContent))).toBe(true);
    expect(pings()).toContain('/menage/fail');
  });

  it('suit la remise du SMS chez Brevo et alerte s’il n’est pas délivré', async () => {
    const e = cleanEnv();
    await processCleaning(e, PARIS_18H05);
    const recKey = [...e.STATE.data.keys()].find((k) => k.startsWith('cleaning:rem:'));
    const rec = JSON.parse(e.STATE.data.get(recKey));
    expect(rec.logKey).toMatch(/^log:/);
    // Brevo remonte « délivré » (même identifiant de message que l'envoi simulé)
    const { cleaningView } = await import('../src/cleaningRun.js');
    const { loadState } = await import('../src/app.js');
    const { deliveryEvents } = await import('../src/app.js');
    const ev = await deliveryEvents(e, rec.logKey);
    expect(ev.status.label).toBe('Délivré');
    let view = await cleaningView(e, await loadState(e, PARIS_18H05));
    expect(view.rotations.find((r) => r.date === '2026-12-04').sms).toMatchObject({ short: 'délivré' });
    // Puis un rejet : alerte au gérant, une seule fois
    const entry = JSON.parse(e.STATE.data.get(rec.logKey));
    e.STATE.data.set(rec.logKey, JSON.stringify({ ...entry, status: { tone: 'bad', label: 'Non délivré', event: 'hardBounces' }, statusFinal: true }));
    view = await cleaningView(e, await loadState(e, PARIS_18H05));
    expect(view.rotations.find((r) => r.date === '2026-12-04').sms).toMatchObject({ short: 'non délivré' });
    calls.length = 0;
    await processCleaning(e, at('2026-12-03T17:40:00Z'));
    expect(mails().some((m) => /SMS de rappel non délivré à Alice Fictive/.test(m.textContent))).toBe(true);
    calls.length = 0;
    await processCleaning(e, at('2026-12-03T17:50:00Z'));
    expect(mails().some((m) => /non délivré/.test(m.textContent))).toBe(false);
  });

  it('jamais de nouvel SMS après un redémarrage, une mise à jour ou un changement de réglage', async () => {
    const { FileStore } = await import('../src/store.js');
    const file = `/tmp/ll-restart-${process.pid}-${Date.now()}.json`;
    const base = allDay(cleanEnv());
    let st = new FileStore(file, { delayMs: 1 });
    for (const [k, v] of base.STATE.data) await st.put(k, v);
    await processCleaning({ ...base, STATE: st }, at('2026-12-04T06:00:00Z')); // matin de la rotation
    st.flush();
    expect(sms()).toHaveLength(1);
    for (let i = 0; i < 3; i += 1) { // redémarrages
      st = new FileStore(file, { delayMs: 1 });
      await processCleaning({ ...base, STATE: st }, at(`2026-12-04T0${7 + i}:00:00Z`));
      st.flush();
    }
    expect(sms()).toHaveLength(1);
    // Ancienne version du module : empreinte d'un autre format, pas de numéro mémorisé
    const recKey = [...st.data.keys()].find((k) => k.startsWith('cleaning:rem:'));
    const rec = await st.get(recKey, 'json');
    await st.put(recKey, JSON.stringify({ ...rec, hash: 'ancienne', hashV: undefined, phone: undefined }));
    await processCleaning({ ...base, STATE: st }, at('2026-12-04T09:30:00Z'));
    expect(sms()).toHaveLength(1);
    // Réglages : horaires et libellés modifiés
    const cfg = JSON.parse(await st.get('config'));
    cfg.cleaning = { ...cfg.cleaning, sites: { pins: { departTime: '10h', arriveTime: '17h' } }, labels: { 10: 'Autre nom' } };
    await st.put('config', JSON.stringify(cfg));
    await processCleaning({ ...base, STATE: st }, at('2026-12-04T10:00:00Z'));
    expect(sms()).toHaveLength(1);
  });

  it('intervenant recréé avec le même numéro : pas de nouvel SMS', async () => {
    const e = cleanEnv();
    await processCleaning(e, PARIS_18H05);
    e.STATE.data.set('cleaning:staff', JSON.stringify([{ ...HOLDER, id: 'nouveau' }, BACKUP]));
    await processCleaning(e, at('2026-12-03T17:30:00Z'));
    expect(sms()).toHaveLength(1);
  });

  it('traitements simultanés : un seul SMS', async () => {
    const e = cleanEnv();
    await Promise.all([processCleaning(e, PARIS_18H05), processCleaning(e, PARIS_18H05), processCleaning(e, PARIS_18H05)]);
    expect(sms()).toHaveLength(1);
  });

  it('changements en rafale : au plus un SMS par heure, 3 par jour, puis alerte', async () => {
    const e = allDay(cleanEnv());
    await processCleaning(e, PARIS_18H05);
    const bump = async (adults, iso) => {
      bookings[1] = raw(2, '2026-12-04', '2026-12-06', { adults });
      await runPipeline(e, { now: at(iso), dryRun: true }).catch(() => {});
      return processCleaning(e, at(iso));
    };
    await bump(5, '2026-12-03T17:20:00Z'); // moins d'une heure après le rappel : attend
    expect(sms()).toHaveLength(1);
    await bump(5, '2026-12-03T19:10:00Z');
    expect(sms()).toHaveLength(2);
    await bump(6, '2026-12-03T20:15:00Z');
    expect(sms()).toHaveLength(3);
    calls.length = 0;
    await bump(7, '2026-12-03T21:20:00Z'); // 4e : bloqué, gérant prévenu
    expect(sms()).toHaveLength(0);
    expect(mails().some((m) => /3 SMS lui ont déjà été envoyés/.test(m.textContent))).toBe(true);
  });

  it('plage d’envoi : rappel à son heure, changements retenus jusqu’à l’ouverture', async () => {
    const e = allDay(cleanEnv(), 9, 17); // plage fermée à l'heure du rappel (18 h)
    await processCleaning(e, PARIS_18H05);
    expect(sms()).toHaveLength(1);
    const pass = async (iso) => { await runPipeline(e, { now: at(iso), dryRun: true }).catch(() => {}); return processCleaning(e, at(iso)); };
    bookings[1] = raw(2, '2026-12-04', '2026-12-06', { adults: 5 });
    await pass('2026-12-03T21:00:00Z');
    await pass('2026-12-04T06:00:00Z'); // 7 h
    expect(sms()).toHaveLength(1);
    await pass('2026-12-04T08:05:00Z'); // 9 h 05
    expect(sms()).toHaveLength(2);
  });

  it('plage d’envoi : un ménage du jour avant l’ouverture est signalé tout de suite', async () => {
    const e = allDay(cleanEnv(), 14, 19);
    await processCleaning(e, at('2026-12-04T07:00:00Z'));
    expect(sms()).toHaveLength(1);
  });

  it('mode désactivé : aucun SMS', async () => {
    const e = cleanEnv({ mode: 'off' });
    await processCleaning(e, PARIS_18H05);
    expect(sms()).toEqual([]);
  });
});

describe('ménage : interface', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(THURSDAY_9H);
  });
  afterEach(() => vi.useRealTimers());
  const USER = { user: 'Hôte' };
  const get = async (e, path) => handleIngress(new Request(`http://ingress${path}`), e, USER);
  const post = async (e, path, fields) => handleIngress(new Request(`http://ingress${path}`, {
    method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: new URLSearchParams(fields),
  }), e, USER);
  const loc = (res) => decodeURIComponent(res.headers.get('location') ?? '');
  const staffOf = (e) => JSON.parse(e.STATE.data.get('cleaning:staff') ?? '[]');

  it('parcours complet : intervenants, rotations, affectation manuelle, absence avec aperçu, réglages', async () => {
    const e = makeEnv(config({ cleaning: { mode: 'off', managerPhone: '+33639980001' } }));
    let html = await (await get(e, '/menage')).text();
    expect(html).toContain('Aucun intervenant');
    expect(html).toContain('Non couvertes');

    // Ajout de deux intervenants (téléphone saisi à la française)
    expect(loc(await post(e, '/menage/intervenants', { name: 'Alice Fictive', phone: '06 39 98 00 11', active: 'on', role_pins: 'holder', order_pins: '1' }))).toMatch(/Intervenant ajouté/);
    await post(e, '/menage/intervenants', { name: 'Bruno Fictif', phone: '+33639980012', active: 'on', role_pins: 'backup', order_pins: '1' });
    const bad = await (await post(e, '/menage/intervenants', { name: 'Xavier Fictif', phone: '12', role_pins: 'backup' })).text();
    expect(bad).toContain('Numéro non reconnu');
    expect(bad).toContain('value="Xavier Fictif"'); // la saisie est conservée
    expect(bad).toContain('value="12"');
    expect(staffOf(e)).toHaveLength(2);
    const [alice, bruno] = staffOf(e);
    expect(alice).toMatchObject({ phone: '+33639980011', sites: { pins: { role: 'holder' } } });
    html = await (await get(e, '/menage/intervenants')).text();
    expect(html).toContain('+33 6 •• •• •• 11');
    expect(html).not.toContain('+33639980011');

    html = await (await get(e, '/menage')).text();
    expect(html).not.toContain('Non couvertes');
    expect(html).toContain('Auto (Alice Fictive)');
    expect(html).toContain('arrivée 16h'); // départ et arrivée le même jour

    // Visibles aussi sur Aujourd'hui et dans le Planning (liste, semaine, frise)
    html = await (await get(e, '/')).text();
    expect(html).toMatch(/Ménage · G[iî]te Test · Alice/); // agenda Aujourd'hui / Demain
    html = await (await get(e, '/planning')).text();
    expect(html).toMatch(/Ménage · G[iî]te Test · Alice/);
    expect(await (await get(e, '/planning?flux=linge')).text()).not.toMatch(/Ménage · G[iî]te Test/);

    // Affectation manuelle puis retour en automatique
    await post(e, `/menage/affecter?key=${encodeURIComponent('1:2026-12-04')}`, { staff: bruno.id });
    expect(JSON.parse(e.STATE.data.get('cleaning:manual'))['1:2026-12-04'].staffId).toBe(bruno.id);
    html = await (await get(e, '/menage')).text();
    expect(html).toContain('manuel');
    await post(e, `/menage/affecter?key=${encodeURIComponent('1:2026-12-04')}`, { staff: 'auto' });
    expect(JSON.parse(e.STATE.data.get('cleaning:manual'))).toEqual({});

    // Heure changée à la main, date bornée par l'arrivée suivante (le jour même)
    let res = await post(e, `/menage/date?key=${encodeURIComponent('1:2026-12-04')}`, { date: '2026-12-05' });
    expect(decodeURIComponent(res.headers.get('location'))).toContain('précéder l’arrivée suivante');
    await post(e, `/menage/date?key=${encodeURIComponent('1:2026-12-04')}`, { date: '2026-12-04', time: '13h' });
    expect(JSON.parse(e.STATE.data.get('cleaning:manual'))['1:2026-12-04']).toMatchObject({ time: '13h' });
    html = await (await get(e, '/menage')).text();
    expect(html).toContain('prévu initialement le');
    await post(e, `/menage/affecter?key=${encodeURIComponent('1:2026-12-04')}`, { staff: bruno.id });
    expect(JSON.parse(e.STATE.data.get('cleaning:manual'))['1:2026-12-04']).toMatchObject({ time: '13h', staffId: bruno.id });
    await post(e, `/menage/affecter?key=${encodeURIComponent('1:2026-12-04')}`, { staff: 'auto' });
    res = await post(e, `/menage/date?key=${encodeURIComponent('1:2026-12-04')}`, { reset: '1' });
    expect(JSON.parse(e.STATE.data.get('cleaning:manual'))).toEqual({});

    // Absence d'Alice : aperçu avant validation
    html = await (await post(e, `/menage/absences/apercu?staff=${alice.id}`, { from: '2026-12-04', to: '2026-12-06', reason: 'Congés' })).text();
    expect(html).toContain('Alice Fictive → <b>Bruno Fictif</b>');
    expect(e.STATE.data.get('cleaning:unavail')).toBeUndefined(); // rien d'enregistré avant validation
    const hidden = Object.fromEntries([...html.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)">/g)].map((m) => [m[1], m[2]]));
    await post(e, '/menage/absences/ajouter', hidden);
    expect(JSON.parse(e.STATE.data.get('cleaning:unavail'))).toHaveLength(1);
    html = await (await get(e, '/menage')).text();
    expect(html).toContain('Auto (Bruno Fictif)');
    html = await (await get(e, `/menage/absences?staff=${alice.id}&mois=2026-12`)).text();
    expect(html).toContain('cal-d off');

    // Réglages
    await post(e, '/configuration/menage', { mode: 'test', sendAt: '19:30', alertDays: '60', managerPhone: '06 39 98 00 01', sender: 'Gite Test!', ascii: 'on', dep_pins: '11:00', arr_pins: '17h', label_10: 'Pins' });
    const cfg = JSON.parse(e.STATE.data.get('config')).cleaning;
    expect(cfg).toMatchObject({ mode: 'test', sendHour: 19, sendMinute: 30, alertDays: 60, managerPhone: '+33639980001', sender: 'GiteTest' });
    expect(cfg.sites.pins).toEqual({ departTime: '11h', arriveTime: '17h' });
    html = await (await get(e, '/configuration/menage')).text();
    expect(html).toContain('aria-label="Retour : Logement"'); // page de réglage : flèche retour, pas les onglets du Ménage
    expect(html).not.toContain('class="msub');
    expect(await (await get(e, '/menage')).text()).toContain('class="msub');
    expect(await (await get(e, '/logement')).text()).toMatch(/class="backbar root"[^>]* hidden>/); // onglet : pas de flèche
    expect(loc(await get(e, '/menage/reglages'))).toBe('/configuration/menage');
    expect(html).toContain('Rappel menage demain 12/01 : Logement - depart 11h. Arrivee 16h');

    // SMS de test, puis suppression : absences, numéro et historique effacés
    expect(loc(await post(e, `/menage/intervenants/test?id=${alice.id}`, {}))).toMatch(/SMS de test envoyé/);
    await post(e, `/menage/intervenants/supprimer?id=${alice.id}`, {});
    expect(staffOf(e).map((s) => s.name)).toEqual(['Bruno Fictif']);
    expect(JSON.parse(e.STATE.data.get('cleaning:unavail'))).toEqual([]);
    const logs = [...e.STATE.data.entries()].filter(([k]) => k.startsWith('log:')).map(([, v]) => v).join(' ');
    expect(logs).not.toContain('+33639980011');
    const configLog = [...e.STATE.data.entries()].filter(([k]) => k.startsWith('configlog:')).map(([, v]) => v).join(' ');
    expect(configLog).not.toContain('Alice');
  });
});

describe('SMS exceptionnel (assistant)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(THURSDAY_9H);
  });
  afterEach(() => vi.useRealTimers());
  const USER = { user: 'Hôte' };
  const get = async (e, path) => handleIngress(new Request(`http://ingress${path}`), e, USER);
  const post = async (e, path, fields) => handleIngress(new Request(`http://ingress${path}`, {
    method: 'POST', headers: { 'sec-fetch-site': 'same-origin' }, body: new URLSearchParams(fields),
  }), e, USER);
  const sms = () => calls.filter((c) => c.url.pathname === '/v3/transactionalSMS/sms').map((c) => JSON.parse(c.init.body));
  const env = () => {
    const e = makeEnv(config({
      cleaning: { mode: 'off', managerPhone: '+33639980001', sender: 'GiteTest' },
      sites: [site('pins', { laundry: { smsTo: '+33639980099', smsSender: 'Blanchi' } })],
    }));
    e.STATE.data.set('cleaning:staff', JSON.stringify([{ id: 'a', name: 'Alice Fictive', phone: '+33639980011', sites: { pins: { role: 'holder' } } }]));
    return e;
  };

  it('pas à pas : sujet, destinataire (numéro modifiable), message, confirmation, puis traces', async () => {
    const e = env();
    let html = await (await get(e, '/sms')).text();
    expect(html).toContain('À quel sujet ?');
    expect(html).toContain('value="m:1:2026-12-04"'); // rotation de ménage
    expect(html).toMatch(/value="p:pins:[^"]+"/); // ramassage
    expect(html).toContain('value="libre"');

    // Ménage : l'intervenant affecté est proposé en premier, avec son numéro
    html = await (await get(e, '/sms?etape=2&sujet=m%3A1%3A2026-12-04')).text();
    expect(html).toContain('À qui ?');
    expect(html).toMatch(/value="s:a" checked/);
    expect(html).toContain('value="06 39 98 00 11"');

    // Numéro modifié pour cet envoi seulement
    html = await (await get(e, '/sms?etape=3&sujet=m%3A1%3A2026-12-04&dest=s%3Aa&tel=06%2039%2098%2000%2022')).text();
    expect(html).toContain('Quel message ?');
    expect(html).toMatch(/Rappel menage demain 04\/12 : G[iî]te Test - depart 11h/);
    html = await (await get(e, '/sms?etape=4&sujet=m%3A1%3A2026-12-04&dest=s%3Aa&tel=%2B33639980022&texte=Coucou%20Alice')).text();
    expect(html).toContain('Tout est bon ?');
    expect(html).toContain('06 39 98 00 22');
    expect(html).toContain('numéro modifié pour cet envoi');

    const res = await post(e, '/sms', { sujet: 'm:1:2026-12-04', dest: 's:a', tel: '+33639980022', texte: 'Coucou Alice', retour: '/menage' });
    expect(decodeURIComponent(res.headers.get('location'))).toMatch(/^\/menage\?ok=SMS envoyé à Alice Fictive/);
    expect(sms()).toEqual([expect.objectContaining({ recipient: '+33639980022', content: 'Coucou Alice', sender: 'GiteTest', tag: 'manuel' })]);
    // La fiche n'est pas modifiée
    expect(JSON.parse(e.STATE.data.get('cleaning:staff'))[0].phone).toBe('+33639980011');

    // Traces : Journal, Planning, onglet Ménage, Aujourd'hui
    html = await (await get(e, '/journal')).text();
    expect(html).toContain('SMS manuel');
    expect(html).toContain('Alice Fictive · +33 6 •• •• •• 22 (numéro modifié pour cet envoi)');
    html = await (await get(e, '/planning')).text();
    expect(html).toContain('SMS manuel');
    html = await (await get(e, '/menage')).text();
    expect(html).toContain('SMS manuel envoyé à Alice Fictive');
    html = await (await get(e, '/')).text();
    expect(html).toContain('SMS manuel → Alice Fictive');
    expect(await (await get(e, '/planning')).text()).toContain('SMS manuel → Alice Fictive');
  });

  it('blanchisserie : propose le numéro SMS du lieu et son expéditeur ; message libre', async () => {
    const e = env();
    const sujets = (await (await get(e, '/sms')).text()).match(/value="(p:pins:[^"]+)"/);
    let html = await (await get(e, `/sms?etape=2&sujet=${encodeURIComponent(sujets[1])}`)).text();
    expect(html).toMatch(/value="l:pins" checked/);
    await post(e, '/sms', { sujet: sujets[1], dest: 'l:pins', tel: '+33639980099', texte: 'Ramassage confirmé ?' });
    expect(sms()[0]).toMatchObject({ recipient: '+33639980099', sender: 'Blanchi' });
    html = await (await get(e, '/sms?etape=4&sujet=libre&dest=autre&tel=12')).text();
    expect(html).toContain('Numéro non reconnu');
  });

  it('échec d’envoi : retour à la confirmation avec le message conservé', async () => {
    const e = env();
    smsFail = true;
    const res = await post(e, '/sms', { sujet: 'libre', dest: 'g', tel: '+33639980001', texte: 'Test' });
    const loc = decodeURIComponent(res.headers.get('location'));
    expect(loc).toMatch(/etape=4/);
    expect(loc).toMatch(/texte=Test/);
    expect(loc).toMatch(/err=SMS non envoyé/);
  });
});
