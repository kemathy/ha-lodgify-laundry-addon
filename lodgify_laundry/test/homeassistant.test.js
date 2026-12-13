import { afterEach, describe, expect, it } from 'vitest';
import { listenActions, panelUrl, resolvePanelUrl } from '../src/homeassistant.js';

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
