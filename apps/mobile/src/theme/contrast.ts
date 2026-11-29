function parseChannel(hex: string, offset: number): number {
  const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/**
 * Computes WCAG 2.1 relative luminance for a 6-digit sRGB hex color.
 */
export function relativeLuminance(hex: string): number {
  const normalized = hex.startsWith('#') ? hex.slice(1) : hex;
  if (normalized.length < 6) return 0;
  const r = parseChannel(normalized, 0);
  const g = parseChannel(normalized, 2);
  const b = parseChannel(normalized, 4);
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

/**
 * Computes WCAG 2.1 contrast ratio between two 6-digit hex colors (range 1..21).
 */
export function contrastRatio(foreground: string, background: string): number {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
