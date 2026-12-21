import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

type Position = { left: number; top: number };
type Snapshot = {
  position: Position;
  regions: Map<string, Position>;
  focus?: { key: string } | { id: string };
};

function capture(): Snapshot {
  const active = document.activeElement;
  const regions = new Map<string, Position>();
  for (const region of document.querySelectorAll<HTMLElement>('[data-scroll-key]')) {
    regions.set(region.dataset.scrollKey!, { left: region.scrollLeft, top: region.scrollTop });
  }
  const key = active?.getAttribute('data-focus-key');
  return {
    position: { left: window.scrollX, top: window.scrollY },
    regions,
    focus: key ? { key } : active?.id ? { id: active.id } : undefined,
  };
}

function restoreFocus(focus: Snapshot['focus']) {
  if (focus) {
    const target = 'id' in focus ? document.getElementById(focus.id)
      : Array.from(document.querySelectorAll<HTMLElement>('[data-focus-key]'))
        .find(element => element.dataset.focusKey === focus.key);
    if (target && !target.closest('[hidden], [inert], [aria-hidden="true"]')) {
      target.focus({ preventScroll: true });
      if (document.activeElement === target) return;
    }
  }
  document.getElementById('main')?.focus({ preventScroll: true });
}

function restore(snapshot?: Snapshot) {
  restoreFocus(snapshot?.focus);
  const { left = 0, top = 0 } = snapshot?.position ?? {};
  if (window.scrollX !== left || window.scrollY !== top) {
    window.scrollTo({ left, top, behavior: 'instant' });
  }
  for (const region of document.querySelectorAll<HTMLElement>('[data-scroll-key]')) {
    const saved = snapshot?.regions.get(region.dataset.scrollKey!);
    region.scrollLeft = saved?.left ?? 0;
    region.scrollTop = saved?.top ?? 0;
  }
}

/** Mount before the outlet so layout cleanup reads the departing DOM before React removes it.
 * Use stable, non-sensitive IDs or data-focus-key and data-scroll-key in the rendered page. */
export function RestoreNavigation() {
  const { key, pathname, hash } = useLocation();
  const action = useNavigationType();
  const entries = useRef(new Map<string, Snapshot>());
  const previous = useRef({ key, pathname });

  useLayoutEffect(() => {
    const original = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = original; };
  }, []);

  useLayoutEffect(() => {
    const snapshots = entries.current;
    const last = previous.current;
    if (last.key !== key) {
      const saved = action === 'POP' ? snapshots.get(key) : undefined;
      if (saved) {
        restore(saved);
      } else if (hash) {
        let id = hash.slice(1);
        try { id = decodeURIComponent(id); } catch { /* Keep malformed fragments literal. */ }
        const anchor = document.getElementById(id);
        if (anchor) {
          restoreFocus({ id });
          anchor.scrollIntoView({ behavior: 'instant' });
        } else {
          restore();
        }
      } else if (last.pathname !== pathname || action === 'POP') {
        // Updating filters in the current page should keep the active control and scroll.
        restore();
      }
      if (action === 'REPLACE') snapshots.delete(last.key);
      previous.current = { key, pathname };
    }

    return () => {
      snapshots.delete(key);
      snapshots.set(key, capture());
      if (snapshots.size > 100) snapshots.delete(snapshots.keys().next().value!);
    };
  }, [action, key, pathname, hash]);

  return null;
}
