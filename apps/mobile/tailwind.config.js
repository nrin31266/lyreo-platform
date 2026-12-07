const foundation = require('./src/theme/foundation.json');

const channelColor = (role) => `rgb(var(--${role}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      fontFamily: {
        sans: [foundation.typography.fontFamily.sans],
        display: [foundation.typography.fontFamily.display],
        comparison: [foundation.typography.fontFamily.comparison],
      },
      fontSize: Object.fromEntries(
        Object.entries(foundation.typography.fontSize).map(([name, [size, lineHeight]]) => [name, [`${size}px`, `${lineHeight}px`]]),
      ),
      colors: {
        background: channelColor('background'),
        foreground: channelColor('foreground'),
        surface: channelColor('surface'),
        'surface-elevated': channelColor('surface-elevated'),
        primary: channelColor('primary'),
        'primary-foreground': channelColor('primary-foreground'),
        'primary-subtle': channelColor('primary-subtle'),
        'primary-subtle-foreground': channelColor('primary-subtle-foreground'),
        secondary: channelColor('secondary'),
        'secondary-foreground': channelColor('secondary-foreground'),
        muted: channelColor('muted'),
        'muted-foreground': channelColor('muted-foreground'),
        accent: channelColor('accent'),
        'accent-foreground': channelColor('accent-foreground'),
        'accent-subtle': channelColor('accent-subtle'),
        'accent-subtle-foreground': channelColor('accent-subtle-foreground'),
        border: channelColor('border'),
        input: channelColor('input'),
        ring: channelColor('focus-ring'),
        success: channelColor('success'),
        'success-foreground': channelColor('success-foreground'),
        'success-subtle': channelColor('success-subtle'),
        'success-subtle-foreground': channelColor('success-subtle-foreground'),
        warning: channelColor('warning'),
        'warning-foreground': channelColor('warning-foreground'),
        'warning-subtle': channelColor('warning-subtle'),
        'warning-subtle-foreground': channelColor('warning-subtle-foreground'),
        destructive: channelColor('destructive'),
        'destructive-foreground': channelColor('destructive-foreground'),
        'destructive-subtle': channelColor('destructive-subtle'),
        'destructive-subtle-foreground': channelColor('destructive-subtle-foreground'),
        info: channelColor('info'),
        'info-foreground': channelColor('info-foreground'),
        'info-subtle': channelColor('info-subtle'),
        'info-subtle-foreground': channelColor('info-subtle-foreground'),
        overlay: 'var(--overlay)',
      },
      opacity: {
        8: '0.08',
        12: '0.12',
        15: '0.15',
        85: '0.85',
      },
      borderRadius: Object.fromEntries(
        Object.entries(foundation.radius).map(([name, value]) => [name, `${value}px`]),
      ),
    },
  },
  future: {
    hoverOnlyWhenSupported: true,
  },
  plugins: [require('tailwindcss-animate')],
};
