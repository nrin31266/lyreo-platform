import { layout, spacing } from './primitives';

export function screenGutter(width: number) {
  return width >= layout.wideWidth ? spacing.lg : spacing.md;
}

export function catalogColumns(contentWidth: number, fontScale: number) {
  if (fontScale >= layout.largeTextScale) return 1;
  return Math.max(1, Math.min(3, Math.floor((contentWidth + spacing.control) / (148 + spacing.control))));
}
