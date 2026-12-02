import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_THEMES,
  CLEAN_THEMES,
  DEFAULT_THEME_ID,
  MIXED_THEMES,
  computeContrastRatio,
  getThemeById,
  isValidThemeId,
  resolveThemeId,
} from './themeCatalog';

test('catalog defines exactly 10 curated themes: 5 clean and 5 mixed-color', () => {
  assert.equal(APP_THEMES.length, 10);
  assert.equal(CLEAN_THEMES.length, 5);
  assert.equal(MIXED_THEMES.length, 5);

  const ids = new Set(APP_THEMES.map((t) => t.id));
  assert.equal(ids.size, 10);

  assert.deepEqual(
    CLEAN_THEMES.map((t) => t.id),
    ['pure-white', 'sky-blue', 'lavender', 'mint-green', 'warm-cream']
  );
  assert.deepEqual(
    MIXED_THEMES.map((t) => t.id),
    ['aurora-dreams', 'royal-galaxy', 'ocean-symphony', 'sunset-paradise', 'emerald-royale']
  );
});

test('default theme is pure-white with exact #FFFFFF canvas and #FFFFFF card surface', () => {
  assert.equal(DEFAULT_THEME_ID, 'pure-white');
  const def = getThemeById(undefined);
  assert.equal(def.id, 'pure-white');
  assert.equal(def.bgHex, '#FFFFFF');
  assert.equal(def.bgImage, 'none');
  assert.equal(def.surfaceHex, '#FFFFFF');
  assert.equal(def.isDark, false);
});

test('every theme passes WCAG AA contrast (>= 4.5:1) for primary text, buttons, active nav, and adaptive round logo', () => {
  for (const theme of APP_THEMES) {
    const primaryOnBg = computeContrastRatio(theme.textPrimary, theme.bgHex);
    assert.ok(
      primaryOnBg >= 4.5,
      `${theme.id}: textPrimary on bgHex contrast is ${primaryOnBg} (expected >= 4.5)`
    );

    const primaryOnSurface = computeContrastRatio(theme.textPrimary, theme.surfaceHex);
    assert.ok(
      primaryOnSurface >= 4.5,
      `${theme.id}: textPrimary on surfaceHex contrast is ${primaryOnSurface} (expected >= 4.5)`
    );

    const secondaryOnSurface = computeContrastRatio(theme.textSecondary, theme.surfaceHex);
    assert.ok(
      secondaryOnSurface >= 4.5,
      `${theme.id}: textSecondary on surfaceHex contrast is ${secondaryOnSurface} (expected >= 4.5)`
    );

    const btnTextOnBtn = computeContrastRatio(theme.buttonText, theme.buttonPrimary);
    assert.ok(
      btnTextOnBtn >= 4.5,
      `${theme.id}: buttonText on buttonPrimary contrast is ${btnTextOnBtn} (expected >= 4.5)`
    );

    const navTextOnActive = computeContrastRatio(theme.activeNavText, theme.activeNavBg);
    assert.ok(
      navTextOnActive >= 4.5,
      `${theme.id}: activeNavText on activeNavBg contrast is ${navTextOnActive} (expected >= 4.5)`
    );

    const wordmarkOnSurface = computeContrastRatio(theme.logo.wordmark, theme.surfaceHex);
    assert.ok(
      wordmarkOnSurface >= 4.5,
      `${theme.id}: logo wordmark on surface contrast is ${wordmarkOnSurface} (expected >= 4.5)`
    );

    const starOnEmblem = computeContrastRatio(theme.logo.starLight, theme.logo.emblemBg);
    assert.ok(
      starOnEmblem >= 4.5,
      `${theme.id}: logo starLight on emblemBg contrast is ${starOnEmblem} (expected >= 4.5)`
    );
  }
});

test('theme validation and legacy fallback resolution work safely', () => {
  assert.equal(isValidThemeId('pure-white'), true);
  assert.equal(isValidThemeId('emerald-royale'), true);
  assert.equal(isValidThemeId('non-existent'), false);
  assert.equal(resolveThemeId('non-existent'), 'pure-white');
  assert.equal(resolveThemeId(undefined, 'dark'), 'royal-galaxy');
  assert.equal(resolveThemeId(undefined, 'light'), 'pure-white');
  assert.equal(resolveThemeId('sunset-paradise', 'dark'), 'sunset-paradise');
});
