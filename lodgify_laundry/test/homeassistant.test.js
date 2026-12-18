import { afterEach, describe, expect, it } from 'vitest';
import { haState, listenActions, panelUrl, republishSensors, resolvePanelUrl } from '../src/homeassistant.js';

class FakeWS {
  static last = null;
  constructor(url) { this.url = url; this.sent = []; this.handlers = {}; FakeWS.last = this; }
  addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); }
  send(msg) { this.sent.push(JSON.parse(msg)); }
  close() { this.closed = true; }
  emit(type, data) { for (const fn of this.handlers[type] ?? []) fn({ data: JSON.stringify(data) }); }
}

describe('Home Assistant', () => {
  it('s’authentifie, s’abonne aux boutons des notifications et transmet les actions valides', async () => {
    const got = [];
    const stop = listenActions({ SUPERVISOR_TOKEN: 'tok' }, (a) => got.push(a), { WebSocketImpl: FakeWS });
    const ws = FakeWS.last;
    expect(ws.url).toBe('ws://supervisor/core/websocket');
    ws.emit('message', { type: 'auth_required' });
    expect(ws.sent[0]).toEqual({ type: 'auth', access_token: 'tok' });
    ws.emit('message', { type: 'auth_ok' });
    expect(ws.sent[1]).toEqual({ id: 1, type: 'subscribe_events', event_type: 'mobile_app_notification_action' });
    ws.emit('message', { type: 'event', event: { data: { action: 'LL|ACK|0a1b2c3d' } } });
    ws.emit('message', { type: 'event', event: { data: { action: 'AUTRE_APP' } } });
    ws.emit('message', { type: 'event', event: { data: { action: 'LL|SEND|pins|1;rm -rf' } } });
    await new Promise((r) => setTimeout(r, 0));
    expect(got).toEqual([{ cmd: 'ACK', args: ['0a1b2c3d'] }]);
    stop();
    expect(ws.closed).toBe(true);
  });

  it('s’abonne aussi aux événements SMS relayés par le webhook et les distingue des boutons', async () => {
    const got = [];
    const sms = [];
    listenActions({ SUPERVISOR_TOKEN: 'tok' }, (a) => got.push(a), { WebSocketImpl: FakeWS, onSmsEvent: (d) => sms.push(d) });
    const ws = FakeWS.last;
    ws.emit('message', { type: 'auth_ok' });
    expect(ws.sent).toContainEqual({ id: 2, type: 'subscribe_events', event_type: 'lodgify_laundry_brevo_sms' });
    ws.emit('message', { id: 2, type: 'event', event: { data: { n: 'x', msg_status: 'delivered' } } });
    ws.emit('message', { id: 1, type: 'event', event: { data: { action: 'LL|ACK|0a1b2c3d' } } });
    await new Promise((r) => setTimeout(r, 0));
    expect(sms).toEqual([{ n: 'x', msg_status: 'delivered' }]);
    expect(got).toEqual([{ cmd: 'ACK', args: ['0a1b2c3d'] }]);
  });

  it('ne fait rien sans jeton du Supervisor', () => {
    FakeWS.last = null;
    listenActions({}, () => {}, { WebSocketImpl: FakeWS });
    expect(FakeWS.last).toBeNull();
  });

  it('construit l’adresse du panneau', () => {
    expect(panelUrl({ ADDON_SLUG: 'a1b2_lodgify_laundry' })).toBe('/hassio/ingress/a1b2_lodgify_laundry');
  });
});

describe('adresse du panneau', () => {
  const stub = (data, ok = true) => { globalThis.fetch = async () => ({ ok, json: async () => ({ data }) }); };
  const real = globalThis.fetch;
  afterEach(() => { globalThis.fetch = real; });

  it('utilise le panneau de la barre latérale quand il est affiché', async () => {
    stub({ slug: 'abcd1234_lodgify_laundry', ingress_panel: true });
    expect(await resolvePanelUrl({ SUPERVISOR_TOKEN: 't' })).toBe('/abcd1234_lodgify_laundry');
  });

  it('sinon l’interface Ingress du module', async () => {
    stub({ slug: 'abcd1234_lodgify_laundry', ingress_panel: false });
    expect(await resolvePanelUrl({ SUPERVISOR_TOKEN: 't' })).toBe('/hassio/ingress/abcd1234_lodgify_laundry');
  });

  it('retombe sur l’adresse devinée si le Supervisor ne répond pas', async () => {
    stub({}, false);
    expect(await resolvePanelUrl({ SUPERVISOR_TOKEN: 't', ADDON_SLUG: 'x_lodgify_laundry' })).toBe('/hassio/ingress/x_lodgify_laundry');
  });
});

describe('capteurs après un redémarrage de Home Assistant', () => {
  const real = globalThis.fetch;
  afterEach(() => { globalThis.fetch = real; });
  const memory = () => {
    const m = new Map();
    return {
      put: async (k, v) => { m.set(k, v); },
      get: async (k) => m.get(k) ?? null,
      list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
    };
  };

  it('renvoie les dernières valeurs, même si la publication d’origine avait échoué', async () => {
    const env = { SUPERVISOR_TOKEN: 't', STATE: memory() };
    const calls = [];
    let ok = true;
    globalThis.fetch = async (url, opts) => {
      calls.push([url, JSON.parse(opts.body)]);
      return { ok, status: ok ? 200 : 502, text: async () => '{}' };
    };
    await haState(env, 'sensor.blanchisserie_alertes', 1, { icon: 'a' });
    await haState(env, 'sensor.blanchisserie_alertes', 2, { icon: 'b' });
    ok = false;
    await expect(haState(env, 'sensor.blanchisserie_a_annoncer', 4, {})).rejects.toThrow('502');
    ok = true;
    calls.length = 0;
    expect(await republishSensors(env)).toBe(2);
    expect(calls).toEqual([
      ['http://supervisor/core/api/states/sensor.blanchisserie_alertes', { state: '2', attributes: { icon: 'b' } }],
      ['http://supervisor/core/api/states/sensor.blanchisserie_a_annoncer', { state: '4', attributes: {} }],
    ]);
  });

  it('prévient à chaque connexion réussie', async () => {
    let n = 0;
    const stop = listenActions({ SUPERVISOR_TOKEN: 'tok' }, () => {}, { WebSocketImpl: FakeWS, onConnect: () => { n += 1; } });
    FakeWS.last.emit('message', { type: 'auth_required' });
    await new Promise((r) => setTimeout(r, 0));
    expect(n).toBe(0);
    FakeWS.last.emit('message', { type: 'auth_ok' });
    await new Promise((r) => setTimeout(r, 0));
    expect(n).toBe(1);
    stop();
  });
});
