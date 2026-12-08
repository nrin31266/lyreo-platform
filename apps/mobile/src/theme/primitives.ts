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
  ink50: '#F6F7F6',
  ink100: '#F1F3F2',
  ink150: '#ECEFED',
  ink200: '#E3E8E6',
  ink250: '#DCE2DF',
  ink450: '#7B8785',
  ink500: '#6C7775',
  ink600: '#525C5A',
  ink700: '#2C3837',
  ink750: '#283333',
  ink800: '#202A2A',
  ink850: '#1C2424',
  ink900: '#161D1D',
  ink950: '#0E1313',
  inkTextLight: '#141918',
  inkTextDark: '#F2F6F5',
  inkMutedDark: '#9EAAA8',

  teal50: '#EBF7F5',
  teal200: '#99F6E4',
  teal300: '#2DD4BF',
  teal600: '#0F766E',
  teal700: '#115E59',
  teal950: '#112D2B',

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

  overlayLight: 'rgba(20, 25, 24, 0.5)',
  overlayDark: 'rgba(0, 0, 0, 0.72)',
} as const;

export const spacing = Object.freeze(foundation.spacing);
export const layout = Object.freeze(foundation.layout);
export const iconSize = Object.freeze(foundation.iconSize);
export const radius = Object.freeze(foundation.radius);
export const motion = Object.freeze(foundation.motion);
export const typography = Object.freeze(foundation.typography);
