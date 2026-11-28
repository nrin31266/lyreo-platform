import assert from 'node:assert/strict';
import test from 'node:test';
import { contrastRatio, lightSurfaceThemes, semanticThemes } from '../theme';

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
      ['input on background', colors.input, colors.background],
      ['input on surface', colors.input, colors.surface],
    ];

    for (const [label, foreground, background] of uiControlPairs) {
      const ratio = contrastRatio(foreground, background);
      assert.ok(ratio >= 3.0, `${name} ${label}: expected >= 3.0, got ${ratio.toFixed(2)}:1`);
    }
  });

  test(`${name} theme keeps surface elevation and muted tokens distinct`, () => {
    assert.notEqual(colors.background, colors.surface, `${name} background must differ from surface`);
    assert.notEqual(colors.secondary, colors.muted, `${name} secondary must differ from muted`);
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
