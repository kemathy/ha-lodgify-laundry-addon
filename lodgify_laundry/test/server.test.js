import { afterEach, describe, expect, it } from 'vitest';
import { CONFIG_KEY } from '../src/config.js';
import { ingressBase, ingressServer, withIngressPath } from '../src/server.js';
import { FileStore } from '../src/store.js';
import { config } from './fixtures.js';

const BASE = '/api/hassio_ingress/abc123';
let server;

async function start(opts) {
  const STATE = new FileStore();
  await STATE.put(CONFIG_KEY, JSON.stringify(config()));
  server = ingressServer({ STATE, TZ: 'Europe/Paris' }, opts);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { STATE, url: `http://127.0.0.1:${server.address().port}` };
}

afterEach(() => new Promise((r) => (server ? server.close(r) : r())));

describe('serveur Ingress', () => {
  it('préfixe les liens absolus, pas les liens externes', () => {
    const html = '<a href="/stock">S</a><form action="/lieux"><a href="https://x.fr/">X</a><a href="//cdn">C</a>';
    expect(withIngressPath(html, BASE)).toBe(`<a href="${BASE}/stock">S</a><form action="${BASE}/lieux"><a href="https://x.fr/">X</a><a href="//cdn">C</a>`);
  });

  it('préfixe aussi formaction et src', () => {
    const html = '<button formaction="/reglages/ha/test">T</button><img src="/logo.png">';
    expect(withIngressPath(html, BASE)).toBe(`<button formaction="${BASE}/reglages/ha/test">T</button><img src="${BASE}/logo.png">`);
  });

  it('lit le préfixe dans l’ancien puis le nouvel en-tête, et ignore une valeur inattendue', () => {
    expect(ingressBase({ 'x-ingress-path': `${BASE}/` })).toBe(BASE);
    expect(ingressBase({ 'x-forwarded-prefix': `${BASE}/` })).toBe(BASE);
    expect(ingressBase({ 'x-ingress-path': BASE, 'x-forwarded-prefix': '/api/hassio_ingress/autre' })).toBe(BASE);
    expect(ingressBase({ 'x-forwarded-prefix': '//exemple.fr' })).toBe('');
    expect(ingressBase({ 'x-ingress-path': '/x"><script>' })).toBe('');
    expect(ingressBase({})).toBe('');
  });

  it('sert l’interface avec le seul X-Forwarded-Prefix (Home Assistant 2027.12)', async () => {
    const { url } = await start({ allowAnyPeer: true });
    const html = await (await fetch(`${url}/reglages`, { headers: { 'x-forwarded-prefix': `${BASE}/` } })).text();
    expect(html).toContain(`href="${BASE}/stock"`);
  });

  it('refuse les requêtes qui ne viennent pas de Home Assistant', async () => {
    const { url } = await start();
    expect((await fetch(`${url}/`)).status).toBe(403);
  });

  it('sert l’interface sous le préfixe Ingress, avec l’utilisateur Home Assistant', async () => {
    const { url, STATE } = await start({ allowAnyPeer: true });
    const headers = { 'x-ingress-path': BASE, 'x-remote-user-display-name': encodeURIComponent('Hôte'), 'sec-fetch-site': 'same-origin' };
    const html = await (await fetch(`${url}/reglages`, { headers })).text();
    expect(html).toContain(`href="${BASE}/stock"`);
    expect(html).toContain(`action="${BASE}/reglages"`);
    expect(html).toContain('Connecté : Hôte');
    const res = await fetch(`${url}/reglages`, {
      method: 'POST', headers, redirect: 'manual',
      body: new URLSearchParams({ mailFrom: 'contact@exemple.fr', sendFrom: '9', sendUntil: '19' }),
    });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toMatch(new RegExp(`^${BASE}/reglages\\?ok=`));
    expect((await STATE.get(CONFIG_KEY, 'json')).general.mailFrom).toBe('contact@exemple.fr');
  });
});
