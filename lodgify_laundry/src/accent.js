// Couleur dominante de l'interface, au choix. Toutes les nuances (boutons, liens, fonds teintés,
// clair et sombre) sont calculées depuis la couleur choisie, en gardant des textes lisibles.
// Clé du magasin : ui:settings.

const KEY = 'ui:settings';
const HEX = /^#[0-9a-f]{6}$/;

export const DEFAULT_ACCENT = '#0b5d4e';
export const ACCENTS = {
  '#1f5fbf': 'Bleu', '#4b4fc4': 'Indigo', '#7a3fb0': 'Violet', '#b02a62': 'Framboise', '#b5442a': 'Terre cuite', '#8a6100': 'Ocre', '#4a5560': 'Ardoise', [DEFAULT_ACCENT]: 'Vert',
};

export async function loadAccent(env) {
  const s = await env.STATE.get(KEY, 'json').catch(() => null);
  return HEX.test(s?.accent ?? '') ? s.accent : DEFAULT_ACCENT;
}
export async function saveAccent(env, value) {
  const accent = String(value ?? '').trim().toLowerCase();
  if (!HEX.test(accent)) throw new Error('Couleur invalide');
  await env.STATE.put(KEY, JSON.stringify({ accent }));
  return accent;
}

const rgb = (h) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
const hex = (c) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
/** Mélange : part `k` de `a` dans `b`. */
const mix = (a, b, k) => hex(rgb(a).map((v, i) => v * k + rgb(b)[i] * (1 - k)));
const lum = (h) => rgb(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/** Rapproche `c` du blanc ou du noir jusqu'au contraste voulu sur `bg`. */
function until(c, toward, bg, min) {
  for (let k = 1; k > 0; k -= 0.02) { const m = mix(c, toward, k); if (contrast(m, bg) >= min) return m; }
  return toward;
}

export function palette(accent) {
  const grey = '#808080';
  const calm = mix(accent, grey, 0.35); // neutres à peine teintés
  const lightBg = mix(accent, '#ffffff', 0.12);
  const light = until(accent, '#000000', lightBg, 5);
  const card = mix(calm, '#141414', 0.06);
  const raised = mix(calm, '#1a1a1a', 0.1);
  const darkBg = mix(accent, card, 0.2);
  const dark = until(accent, '#ffffff', darkBg, 6.5);
  const hero = until(mix(accent, '#000000', 0.75), '#000000', '#ffffff', 8);
  return {
    light: { accent: light, 'accent-text': light, on: '#ffffff', tint: lightBg, hero: light, 'hero-m': mix(accent, '#ffffff', 0.12), mark: mix(accent, '#ffffff', 0.28), line: mix(calm, '#ffffff', 0.18), soft: mix(calm, '#ffffff', 0.1) },
    dark: { accent: dark, 'accent-text': dark, on: '#101010', tint: darkBg, hero, 'hero-m': mix(accent, '#ffffff', 0.2), mark: until(mix(accent, card, 0.55), '#000000', '#e8efec', 5), bg: mix(calm, '#0f0f0f', 0.03), card, raised, line: mix(calm, '#262626', 0.18), soft: mix(calm, '#1c1c1c', 0.12) },
  };
}

/** Variables CSS à ajouter après le thème ; rien pour la couleur d'origine. */
export function accentCss(accent) {
  if (!accent || accent === DEFAULT_ACCENT) return '';
  const p = palette(accent);
  const vars = (o) => Object.entries(o).map(([k, v]) => `--ll-${k}:${v}`).join(';');
  return `:root{${vars(p.light)}}:root[data-theme=dark]{${vars(p.dark)}}@media (prefers-color-scheme:dark){:root:not([data-theme=light]){${vars(p.dark)}}}`;
}
