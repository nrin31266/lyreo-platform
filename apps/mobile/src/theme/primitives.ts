import foundation from './foundation.json';

export const lyreoBrand = {
  name: 'Lyreo',
  mascot: 'Lyrebird',
  tagline: 'Listen. Notice. Speak.',
} as const;

/**
 * Brand/primitive palette values are implementation details of the design system.
 * Feature code must consume semantic theme roles instead of referencing these names.
 */
export const primitiveColors = {
  white: '#FFFFFF',
  zinc50: '#FAFAFA',
  zinc100: '#F6F6F8',
  zinc150: '#F1F1F4',
  zinc200: '#ECECF0',
  zinc250: '#E4E4E7',
  zinc300: '#D4D4D8',
  zinc500: '#71717A',
  zinc600: '#52525B',
  zinc700: '#2E2E33',
  zinc750: '#27272D',
  zinc800: '#1C1C22',
  zinc850: '#1D1D22',
  zinc900: '#131317',
  zinc950: '#09090B',
  zincTextLight: '#18181B',
  zincTextDark: '#F4F4F5',
  zincMutedDark: '#A1A1AA',

  indigo50: '#EEF2FF',
  indigo200: '#C7D2FE',
  indigo400: '#818CF8',
  indigo600: '#4F46E5',
  indigo700: '#4338CA',
  indigo950: '#1E1B4B',

  amber100: '#FEF3C7',
  amber200: '#FDE68A',
  amber400: '#FBBF24',
  amber700: '#B45309',
  amber800: '#92400E',
  amber950: '#451A03',

  emerald100: '#D1FAE5',
  emerald200: '#A7F3D0',
  emerald400: '#34D399',
  emerald700: '#047857',
  emerald800: '#065F46',
  emerald900: '#064E3B',
  emerald950: '#052E16',

  orange100: '#FFEDD5',
  orange200: '#FED7AA',
  orange400: '#FB923C',
  orange700: '#C2410C',
  orange800: '#9A3412',
  orange950: '#431407',

  red100: '#FEE2E2',
  red200: '#FECACA',
  red400: '#F87171',
  red700: '#B91C1C',
  red800: '#991B1B',
  red950: '#450A0A',

  sky100: '#E0F2FE',
  sky200: '#BAE6FD',
  sky400: '#38BDF8',
  sky700: '#0369A1',
  sky800: '#075985',
  sky900: '#0C4A6E',
  sky950: '#082F49',

  overlayLight: 'rgba(24, 24, 27, 0.45)',
  overlayDark: 'rgba(0, 0, 0, 0.72)',
} as const;

export const spacing = Object.freeze(foundation.spacing);
export const radius = Object.freeze(foundation.radius);
export const motion = Object.freeze(foundation.motion);
export const typography = Object.freeze(foundation.typography);
