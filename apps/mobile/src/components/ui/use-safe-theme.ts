import * as AppTheme from '../../providers/AppThemeProvider';
import { getSemanticTheme, type ThemeColors } from '../../theme';

const fallbackColors = getSemanticTheme('light', 'white');

/**
 * Resolves semantic theme colors safely even when components render outside
 * AppThemeProvider or inside tests with partial provider mocks.
 */
export function useSafeThemeColors(): ThemeColors {
  const resolver =
    typeof AppTheme.useOptionalAppTheme === 'function'
      ? AppTheme.useOptionalAppTheme
      : typeof AppTheme.useAppTheme === 'function'
        ? AppTheme.useAppTheme
        : () => ({ colors: fallbackColors });
  const result = resolver();
  return result?.colors?.foreground ? result.colors : fallbackColors;
}
