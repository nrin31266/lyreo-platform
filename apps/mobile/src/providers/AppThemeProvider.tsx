import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SystemUI from 'expo-system-ui';
import {
  getSemanticTheme,
  type LightSurfacePreset,
  type ThemeColors,
  type ThemeMode,
  type ThemePreference,
} from '@/theme';
import { useColorScheme as useNativeWindColorScheme, vars } from 'nativewind';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useColorScheme, View } from 'react-native';

const STORAGE_KEY = 'lyreo.theme';
const LIGHT_PRESET_STORAGE_KEY = 'lyreo.theme.light-preset';

type ThemeContextValue = {
  preference: ThemePreference;
  mode: ThemeMode;
  lightPreset: LightSurfacePreset;
  colors: ThemeColors;
  hydrated: boolean;
  setPreference: (preference: ThemePreference) => Promise<void>;
  setLightPreset: (preset: LightSurfacePreset) => Promise<void>;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isThemePreference(value: string | null): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

function isLightSurfacePreset(value: string | null): value is LightSurfacePreset {
  return value === 'white' || value === 'softCanvas';
}

function themeVariables(colors: ThemeColors) {
  return vars({
    '--background': colors.background,
    '--foreground': colors.foreground,
    '--surface': colors.surface,
    '--surface-elevated': colors.surfaceElevated,
    '--primary': colors.primary,
    '--primary-foreground': colors.primaryForeground,
    '--primary-subtle': colors.primarySubtle,
    '--primary-subtle-foreground': colors.primarySubtleForeground,
    '--secondary': colors.secondary,
    '--secondary-foreground': colors.secondaryForeground,
    '--muted': colors.muted,
    '--muted-foreground': colors.mutedForeground,
    '--accent': colors.accent,
    '--accent-foreground': colors.accentForeground,
    '--accent-subtle': colors.accentSubtle,
    '--accent-subtle-foreground': colors.accentSubtleForeground,
    '--border': colors.border,
    '--input': colors.input,
    '--focus-ring': colors.focusRing,
    '--success': colors.success,
    '--success-foreground': colors.successForeground,
    '--success-subtle': colors.successSubtle,
    '--success-subtle-foreground': colors.successSubtleForeground,
    '--warning': colors.warning,
    '--warning-foreground': colors.warningForeground,
    '--warning-subtle': colors.warningSubtle,
    '--warning-subtle-foreground': colors.warningSubtleForeground,
    '--destructive': colors.destructive,
    '--destructive-foreground': colors.destructiveForeground,
    '--destructive-subtle': colors.destructiveSubtle,
    '--destructive-subtle-foreground': colors.destructiveSubtleForeground,
    '--info': colors.info,
    '--info-foreground': colors.infoForeground,
    '--info-subtle': colors.infoSubtle,
    '--info-subtle-foreground': colors.infoSubtleForeground,
    '--overlay': colors.overlay,
  });
}

export function AppThemeProvider({ children }: PropsWithChildren) {
  const systemScheme = useColorScheme();
  const { setColorScheme } = useNativeWindColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [lightPreset, setLightPresetState] = useState<LightSurfacePreset>('white');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      AsyncStorage.getItem(STORAGE_KEY),
      AsyncStorage.getItem(LIGHT_PRESET_STORAGE_KEY),
    ])
      .then(([savedPref, savedPreset]) => {
        if (!active) return;
        if (isThemePreference(savedPref)) setPreferenceState(savedPref);
        if (isLightSurfacePreset(savedPreset)) setLightPresetState(savedPreset);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const systemMode: ThemeMode = systemScheme === 'dark' ? 'dark' : 'light';
  const mode: ThemeMode = preference === 'system' ? systemMode : preference;
  const colors = useMemo(() => getSemanticTheme(mode, lightPreset), [mode, lightPreset]);
  const cssVars = useMemo(() => themeVariables(colors), [colors]);

  useEffect(() => {
    try {
      setColorScheme(mode);
    } catch {
      // Jest tests without Metro CSS compilation do not populate NativeWind's darkMode flag.
    }
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors.background, mode, setColorScheme]);

  const setPreference = useCallback(async (next: ThemePreference) => {
    setPreferenceState(next);
    await AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const setLightPreset = useCallback(async (next: LightSurfacePreset) => {
    setLightPresetState(next);
    await AsyncStorage.setItem(LIGHT_PRESET_STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      mode,
      lightPreset,
      colors,
      hydrated,
      setPreference,
      setLightPreset,
    }),
    [preference, mode, lightPreset, colors, hydrated, setPreference, setLightPreset],
  );

  return (
    <ThemeContext.Provider value={value}>
      <View className="flex-1 bg-background" style={cssVars}>
        {children}
      </View>
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useAppTheme must be used inside AppThemeProvider');
  return value;
}

export function useOptionalAppTheme(): Pick<ThemeContextValue, 'colors' | 'mode'> {
  const value = useContext(ThemeContext);
  if (value) return value;
  return {
    mode: 'light',
    colors: getSemanticTheme('light', 'white'),
  };
}
