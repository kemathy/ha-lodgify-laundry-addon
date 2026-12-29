import { describe, expect, it } from 'vitest';
import { ACCENTS, DEFAULT_ACCENT, accentCss, contrast, loadAccent, palette, saveAccent } from '../src/accent.js';
import { FileStore } from '../src/store.js';

describe('couleur dominante', () => {
  it('reste lisible en clair et en sombre, même avec une couleur extrême', () => {
    for (const c of [...Object.keys(ACCENTS), '#ffff00', '#ffffff', '#000000', '#00ff88', '#ff0000', '#0000ff']) {
      const { light: l, dark: d } = palette(c);
      for (const [a, b] of [[l.accent, '#ffffff'], [l.accent, l.tint], [l['hero-m'], l.hero], [d.accent, d.card], [d.accent, d.tint], [d.accent, d.on], ['#ffffff', d.hero], [d['hero-m'], d.hero], ['#a3b2ad', d.raised], ['#17211e', l.mark], ['#e8efec', d.mark]]) {
        expect(contrast(a, b), `${c} : ${a} sur ${b}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('garde le thème d’origine par défaut et refuse une valeur invalide', async () => {
    const env = { STATE: new FileStore() };
    expect(await loadAccent(env)).toBe(DEFAULT_ACCENT);
    expect(accentCss(DEFAULT_ACCENT)).toBe('');
    await expect(saveAccent(env, 'red;}</style>')).rejects.toThrow('invalide');
    await saveAccent(env, '#1F5FBF');
    expect(await loadAccent(env)).toBe('#1f5fbf');
  });
});
