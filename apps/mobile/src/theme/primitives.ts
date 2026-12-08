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
  ink50: '#F4F4F5',
  ink100: '#F4F4F5',
  ink150: '#ECECEF',
  ink200: '#E4E4E7',
  ink250: '#E4E4E7',
  ink450: '#7B7B85',
  ink500: '#6F6F78',
  ink600: '#52525B',
  ink700: '#2E2E33',
  ink750: '#27272A',
  ink800: '#222226',
  ink850: '#1D1D21',
  ink900: '#141417',
  ink950: '#09090B',
  inkTextLight: '#09090B',
  inkTextDark: '#FAFAFA',
  inkMutedDark: '#A1A1AA',

  zincPrimarySubtle: '#F1F1F4',
  zincPrimaryLight: '#18181B',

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

  overlayLight: 'rgba(9, 9, 11, 0.5)',
  overlayDark: 'rgba(0, 0, 0, 0.72)',
} as const;

export const spacing = Object.freeze(foundation.spacing);
export const layout = Object.freeze(foundation.layout);
export const iconSize = Object.freeze(foundation.iconSize);
export const radius = Object.freeze(foundation.radius);
export const motion = Object.freeze(foundation.motion);
export const typography = Object.freeze(foundation.typography);
