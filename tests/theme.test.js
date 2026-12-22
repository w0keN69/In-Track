// Colour themes: every theme in ui/theme.js has its styles and preview in
// ui/styles.css, and its main text colours stay readable on its surfaces.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {THEMES, THEME_FAMILIES, DEFAULT_THEME, normalizeTheme} from '../ui/theme.js';

const css = readFileSync(new URL('../ui/styles.css', import.meta.url), 'utf8');

/** The --tokens set by one CSS rule, e.g. readTokens('html[data-theme="noir"]'). */
function readTokens(selector) {
  const start = css.indexOf('\n' + selector + ' {');
  if (start < 0) return {};
  const body = css.slice(start, css.indexOf('\n}', start)).replace(/\/\*[\s\S]*?\*\//g, '');
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
}

/** All tokens a theme ends up with: base, then its family's shared block, then its own. */
function themeTokens(id) {
  const family = id.match(/^(white|dark)-/);
  return {
    ...readTokens(':root'),
    ...(family ? readTokens(`html[data-theme^="${family[0]}"]`) : {}),
    ...readTokens(`html[data-theme="${id}"]`)
  };
}

/** Follow var(--x) to its #RRGGBB value (null when it is not a plain colour). */
function hex(tokens, name) {
  let value = tokens[name];
  for (let i = 0; i < 5 && value?.startsWith('var('); i++) value = tokens[value.slice(4, -1)];
  return /^#[0-9A-F]{6}$/i.test(value || '') ? value : null;
}

/** WCAG contrast ratio between two #RRGGBB colours. */
function contrast(a, b) {
  const light = c => [1, 3, 5]
    .map(i => parseInt(c.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('normalizeTheme keeps every listed theme and falls back to ember', () => {
  assert.equal(DEFAULT_THEME, 'ember');
  for (const t of THEMES) assert.equal(normalizeTheme(t.id), t.id);
  assert.equal(normalizeTheme('light'), 'ember');
  assert.equal(normalizeTheme(null), 'ember');
});

test('theme ids are unique and the original five are still there', () => {
  const ids = THEMES.map(t => t.id);
  assert.equal(new Set(ids).size, ids.length);
  // People have these saved on their phones: never rename or remove them.
  for (const id of ['ember', 'crimson', 'glow', 'blaze', 'noir']) assert.ok(ids.includes(id), id);
});

test('every theme belongs to a picker family, has a preview and a matching bar colour', () => {
  for (const t of THEMES) {
    assert.ok(THEME_FAMILIES.some(f => f.id === t.family), t.id);
    assert.ok(css.includes(`.swatch-${t.id} {`), `${t.id} preview`);
    assert.equal(t.bar, hex(themeTokens(t.id), '--bg'), `${t.id} bar colour is its page colour`);
  }
});

test('text is readable (4.5:1 or better) on every surface of every theme', () => {
  for (const {id} of THEMES) {
    const tokens = themeTokens(id);
    for (const ink of ['--text', '--muted', '--accent-ink']) {
      for (const surface of ['--bg', '--card', '--card-2', '--sheet-bg']) {
        const a = hex(tokens, ink), b = hex(tokens, surface);
        assert.ok(a, `${id} ${ink} is a plain colour`);
        if (!b) continue;   // Glow glass uses see-through cards
        const ratio = contrast(a, b);
        assert.ok(ratio >= 4.5, `${id}: ${ink} on ${surface} is ${ratio.toFixed(2)}:1`);
      }
    }
  }
});
