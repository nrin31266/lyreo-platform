import assert from 'node:assert/strict';
import test from 'node:test';
import { contrastRatio, getSemanticTheme, lightSurfaceThemes, radius, semanticThemes } from '../theme';
import { themeCssVariables } from '../theme/semantic';
import { catalogColumns, screenGutter } from '../theme/layout';

const themeVariants = [
  ['light.white', lightSurfaceThemes.white],
  ['light.softCanvas', lightSurfaceThemes.softCanvas],
  ['dark', semanticThemes.dark],
] as const;

for (const [name, colors] of themeVariants) {
  test(`${name} theme satisfies WCAG AA contrast for text and interactive surfaces`, () => {
    const textPairs: Array<[string, string, string]> = [
      ['foreground on background', colors.foreground, colors.background],
      ['foreground on surface', colors.foreground, colors.surface],
      ['foreground on surfaceElevated', colors.foreground, colors.surfaceElevated],
      ['mutedForeground on background', colors.mutedForeground, colors.background],
      ['mutedForeground on surface', colors.mutedForeground, colors.surface],
      ['mutedForeground on muted', colors.mutedForeground, colors.muted],
      ['primaryForeground on primary', colors.primaryForeground, colors.primary],
      ['primary on background', colors.primary, colors.background],
      ['primary on surface', colors.primary, colors.surface],
      ['primarySubtleForeground on primarySubtle', colors.primarySubtleForeground, colors.primarySubtle],
      ['primary on primarySubtle', colors.primary, colors.primarySubtle],
      ['secondaryForeground on secondary', colors.secondaryForeground, colors.secondary],
      ['accentForeground on accent', colors.accentForeground, colors.accent],
      ['accentSubtleForeground on accentSubtle', colors.accentSubtleForeground, colors.accentSubtle],
      ['successForeground on success', colors.successForeground, colors.success],
      ['successSubtleForeground on successSubtle', colors.successSubtleForeground, colors.successSubtle],
      ['warningForeground on warning', colors.warningForeground, colors.warning],
      ['warningSubtleForeground on warningSubtle', colors.warningSubtleForeground, colors.warningSubtle],
      ['destructiveForeground on destructive', colors.destructiveForeground, colors.destructive],
      [
        'destructiveSubtleForeground on destructiveSubtle',
        colors.destructiveSubtleForeground,
        colors.destructiveSubtle,
      ],
      ['infoForeground on info', colors.infoForeground, colors.info],
      ['infoSubtleForeground on infoSubtle', colors.infoSubtleForeground, colors.infoSubtle],
    ];

    for (const [label, foreground, background] of textPairs) {
      const ratio = contrastRatio(foreground, background);
      assert.ok(ratio >= 4.5, `${name} ${label}: expected >= 4.5, got ${ratio.toFixed(2)}:1`);
    }

    const uiControlPairs: Array<[string, string, string]> = [
      ['focus ring on background', colors.focusRing, colors.background],
      ['focus ring on surface', colors.focusRing, colors.surface],
      ['input outline on surface', colors.input, colors.surface],
      ['input outline on muted fill', colors.input, colors.muted],
      ['beginner icon', colors.success, colors.successSubtle],
      ['intermediate icon', colors.info, colors.infoSubtle],
      ['advanced icon', colors.warning, colors.warningSubtle],
    ];

    for (const [label, foreground, background] of uiControlPairs) {
      const ratio = contrastRatio(foreground, background);
      assert.ok(ratio >= 3.0, `${name} ${label}: expected >= 3.0, got ${ratio.toFixed(2)}:1`);
    }
  });

  test(`${name} theme keeps surface elevation and muted tokens distinct`, () => {
    assert.notEqual(colors.background, colors.surface, `${name} background must differ from surface`);
    assert.notEqual(colors.secondary, colors.muted, `${name} secondary must differ from muted`);
    assert.notEqual(colors.input, colors.surface);
    assert.notEqual(colors.input, colors.focusRing);
  });
}

test('dark theme maintains 3 distinct elevation layers', () => {
  const { background, surface, surfaceElevated } = semanticThemes.dark;
  assert.notEqual(background, surface);
  assert.notEqual(surface, surfaceElevated);
  assert.notEqual(background, surfaceElevated);
});

test('light surface presets swap canvas and surface roles distinctly', () => {
  assert.notEqual(lightSurfaceThemes.white.background, lightSurfaceThemes.softCanvas.background);
  assert.notEqual(lightSurfaceThemes.white.surface, lightSurfaceThemes.softCanvas.surface);
});

test('soft canvas is the default light theme and white remains selectable', () => {
  assert.equal(semanticThemes.light, lightSurfaceThemes.softCanvas);
  assert.equal(getSemanticTheme('light'), lightSurfaceThemes.softCanvas);
  assert.equal(getSemanticTheme('light', 'white'), lightSurfaceThemes.white);
});

test('CSS theme roles expose RGB channels and preserve the scrim alpha', () => {
  const dark = themeCssVariables(semanticThemes.dark);
  const light = themeCssVariables(semanticThemes.light);
  assert.equal(dark['--background'], '14 19 19');
  assert.equal(dark['--surface'], '22 29 29');
  assert.equal(dark['--surface-elevated'], '32 42 42');
  assert.equal(light['--background'], '246 247 246');
  assert.equal(light['--focus-ring'], '15 118 110');
  assert.equal(dark['--overlay'], semanticThemes.dark.overlay);
  assert.equal(light['--overlay'], semanticThemes.light.overlay);
});

test('adapts gutters and catalog columns for compact, regular and wide layouts', () => {
  assert.deepEqual([320, 375, 768].map(screenGutter), [16, 16, 24]);
  assert.equal(catalogColumns(288, 1), 1);
  assert.equal(catalogColumns(335, 1), 2);
  assert.equal(catalogColumns(704, 1), 3);
  assert.equal(catalogColumns(704, 2), 1);
});

test('common corners and full pill follow the foundation scale', () => {
  assert.equal(radius['2xl'], 24);
  assert.equal(radius.lg - radius.md, 4);
  assert.equal(radius.full, 9999);
});
