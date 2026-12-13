// Explicit allowlist of signed-in browsing screens. Never infer "safe to help" from the
// absence of a timer: a resumed test can mount before its mode or questions are known.
const browsingScreens = new Set([
  '(tabs)', '(tabs)/index', '(tabs)/learn', '(tabs)/vocabulary', '(tabs)/practice',
  'curriculum', 'curriculum/index', 'curriculum/[pathId]',
  'lessons', 'lessons/index', 'lessons/[lessonId]', 'lessons/[lessonId]/index',
  'vocabulary-pack', 'vocabulary-unit', 'vocabulary-entry', 'vocabulary-collection',
  'vocabulary-history', 'grammar-catalog', 'grammar-history',
  'toeic-collection', 'toeic-history',
]);

export function isStudyToolsRoute(segments: readonly string[]) {
  return segments[0] === '(app)' && browsingScreens.has(segments.slice(1).join('/'));
}

export function studyToolsPlacement(segments: readonly string[]) {
  if (!isStudyToolsRoute(segments)) return null;
  // Both catalog index shapes have a fixed navigation row. No overlay should
  // intercept a path's chevron, even after scrolling or restoring a saved side.
  return segments[1] === 'curriculum' && (segments.length === 2 || segments[2] === 'index')
    ? 'header' : 'dock';
}

export type DockPosition = { side: 'left' | 'right'; fraction: number };
export const defaultPosition: DockPosition = { side: 'right', fraction: 0.66 };
export const handleSize = 48;
export const dockPreferenceKey = 'lyreo:study-tools:position:v1';

export function readPosition(raw: string | null): DockPosition {
  if (raw) {
    try {
      const value = JSON.parse(raw);
      if ((value?.side === 'left' || value?.side === 'right') &&
          Number.isFinite(value.fraction) && value.fraction >= 0 && value.fraction <= 1) {
        return { side: value.side, fraction: value.fraction };
      }
    } catch { /* A missing or corrupt device preference should never block navigation. */ }
  }
  return defaultPosition;
}

export function dockBounds(width: number, height: number, insets: {
  left: number; right: number; top: number; bottom: number;
}, tabHeight: number) {
  // Safe-area insets can be zero at the back-swipe edges. Leave an additional gesture gutter.
  const left = insets.left + 24;
  const right = width - insets.right - 24 - handleSize;
  const top = insets.top + 64;
  const bottom = height - Math.max(insets.bottom + 80, tabHeight + 16) - handleSize;
  if (bottom < top || right - left < 160) return null;
  return { left, right, top, bottom, viewportWidth: width };
}

export type DockBounds = NonNullable<ReturnType<typeof dockBounds>>;

// Extend the tab right through any lateral inset. The 48dp drag and accessibility
// handle stays in the safe rectangle, separate from the tap-only outer lip.
export const tabWidth = 24;
export const tabHeight = 40;

export function edgeFill(bounds: DockBounds, side: DockPosition['side']) {
  const gap = side === 'left' ? bounds.left : bounds.viewportWidth - bounds.right - handleSize;
  return { [side]: 0, width: gap + tabWidth / 2 };
}

export function menuFrame(bounds: DockBounds, position: DockPosition, height: number) {
  const maxHeight = bounds.bottom - bounds.top + handleSize;
  const center = bounds.top + (bounds.bottom - bounds.top) * position.fraction + handleSize / 2;
  const size = Math.min(maxHeight, height);
  const top = Math.max(bounds.top, Math.min(center - size / 2, bounds.top + maxHeight - size));
  const width = Math.min(224, bounds.right - bounds.left - 8);
  const left = position.side === 'left' ? bounds.left + handleSize + 8 : bounds.right - width - 8;
  return { left, width, top, maxHeight };
}

export function snapPosition(x: number, y: number, bounds: DockBounds): DockPosition {
  'worklet';
  const fraction = (y - bounds.top) / Math.max(1, bounds.bottom - bounds.top);
  return {
    side: x < (bounds.left + bounds.right) / 2 ? 'left' : 'right',
    fraction: Math.max(0, Math.min(fraction, 1)),
  };
}

export function shiftPosition(position: DockPosition, action: 'flip' | 'up' | 'down'): DockPosition {
  if (action === 'flip') return { ...position, side: position.side === 'left' ? 'right' : 'left' };
  return { ...position, fraction: Math.max(0, Math.min(1, position.fraction + (action === 'up' ? -0.2 : 0.2))) };
}
