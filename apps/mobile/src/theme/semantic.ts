import { primitiveColors } from './primitives';

export type ThemeMode = 'light' | 'dark';
export type ThemePreference = 'system' | ThemeMode;
export type LightSurfacePreset = 'white' | 'softCanvas';

export type ThemeColors = {
  background: string;
  foreground: string;
  surface: string;
  surfaceElevated: string;
  primary: string;
  primaryForeground: string;
  primarySubtle: string;
  primarySubtleForeground: string;
  secondary: string;
  secondaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  accentSubtle: string;
  accentSubtleForeground: string;
  border: string;
  input: string;
  focusRing: string;
  success: string;
  successForeground: string;
  successSubtle: string;
  successSubtleForeground: string;
  warning: string;
  warningForeground: string;
  warningSubtle: string;
  warningSubtleForeground: string;
  destructive: string;
  destructiveForeground: string;
  destructiveSubtle: string;
  destructiveSubtleForeground: string;
  info: string;
  infoForeground: string;
  infoSubtle: string;
  infoSubtleForeground: string;
  overlay: string;
};

const lightWhiteTheme: ThemeColors = {
  background: primitiveColors.white,
  foreground: primitiveColors.inkTextLight,
  surface: primitiveColors.ink100,
  surfaceElevated: primitiveColors.white,
  primary: primitiveColors.zincPrimaryLight,
  primaryForeground: primitiveColors.inkTextDark,
  primarySubtle: primitiveColors.zincPrimarySubtle,
  primarySubtleForeground: primitiveColors.zincPrimaryLight,
  secondary: primitiveColors.ink200,
  secondaryForeground: primitiveColors.inkTextLight,
  muted: primitiveColors.ink150,
  mutedForeground: primitiveColors.ink600,
  accent: primitiveColors.amber700,
  accentForeground: primitiveColors.white,
  accentSubtle: primitiveColors.amber100,
  accentSubtleForeground: primitiveColors.amber800,
  border: primitiveColors.ink250,
  input: primitiveColors.ink500,
  focusRing: primitiveColors.zincPrimaryLight,
  success: primitiveColors.emerald700,
  successForeground: primitiveColors.white,
  successSubtle: primitiveColors.emerald100,
  successSubtleForeground: primitiveColors.emerald800,
  warning: primitiveColors.orange700,
  warningForeground: primitiveColors.white,
  warningSubtle: primitiveColors.orange100,
  warningSubtleForeground: primitiveColors.orange800,
  destructive: primitiveColors.red700,
  destructiveForeground: primitiveColors.white,
  destructiveSubtle: primitiveColors.red100,
  destructiveSubtleForeground: primitiveColors.red800,
  info: primitiveColors.sky700,
  infoForeground: primitiveColors.white,
  infoSubtle: primitiveColors.sky100,
  infoSubtleForeground: primitiveColors.sky800,
  overlay: primitiveColors.overlayLight,
};

const lightSoftCanvasTheme: ThemeColors = {
  ...lightWhiteTheme,
  background: primitiveColors.ink50,
  surface: primitiveColors.white,
  surfaceElevated: primitiveColors.white,
};

const darkTheme: ThemeColors = {
  background: primitiveColors.ink950,
  foreground: primitiveColors.inkTextDark,
  surface: primitiveColors.ink900,
  surfaceElevated: primitiveColors.ink800,
  primary: primitiveColors.inkTextDark,
  primaryForeground: primitiveColors.ink950,
  primarySubtle: primitiveColors.ink750,
  primarySubtleForeground: primitiveColors.inkTextDark,
  secondary: primitiveColors.ink750,
  secondaryForeground: primitiveColors.inkTextDark,
  muted: primitiveColors.ink850,
  mutedForeground: primitiveColors.inkMutedDark,
  accent: primitiveColors.amber400,
  accentForeground: primitiveColors.ink950,
  accentSubtle: primitiveColors.amber950,
  accentSubtleForeground: primitiveColors.amber200,
  border: primitiveColors.ink700,
  input: primitiveColors.ink450,
  focusRing: primitiveColors.inkTextDark,
  success: primitiveColors.emerald400,
  successForeground: primitiveColors.emerald950,
  successSubtle: primitiveColors.emerald900,
  successSubtleForeground: primitiveColors.emerald200,
  warning: primitiveColors.orange400,
  warningForeground: primitiveColors.orange950,
  warningSubtle: primitiveColors.orange950,
  warningSubtleForeground: primitiveColors.orange200,
  destructive: primitiveColors.red400,
  destructiveForeground: primitiveColors.red950,
  destructiveSubtle: primitiveColors.red950,
  destructiveSubtleForeground: primitiveColors.red200,
  info: primitiveColors.sky400,
  infoForeground: primitiveColors.sky950,
  infoSubtle: primitiveColors.sky900,
  infoSubtleForeground: primitiveColors.sky200,
  overlay: primitiveColors.overlayDark,
};

export const lightSurfaceThemes: Record<LightSurfacePreset, ThemeColors> = {
  white: lightWhiteTheme,
  softCanvas: lightSoftCanvasTheme,
};

export const semanticThemes: Record<ThemeMode, ThemeColors> = {
  light: lightSoftCanvasTheme,
  dark: darkTheme,
};

export function getSemanticTheme(
  mode: ThemeMode,
  lightPreset: LightSurfacePreset = 'softCanvas',
): ThemeColors {
  return mode === 'dark' ? darkTheme : lightSurfaceThemes[lightPreset];
}

export function themeCssVariables(colors: ThemeColors): Record<string, string> {
  const { overlay, ...solidColors } = colors;
  const channels = Object.entries(solidColors).map(([role, hex]) => {
    const variable = `--${role.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
    const rgb = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
    return [variable, rgb.join(' ')];
  });
  // The scrim already includes a theme-specific alpha. Keep it as a complete color.
  return { ...Object.fromEntries(channels), '--overlay': overlay };
}
