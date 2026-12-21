import { useId, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import './split-pane.css';

type SplitPaneProps = {
  id: string;
  label: string;
  first: ReactNode;
  second: ReactNode;
  initialPercent?: number;
};

const minimum = 30;
const maximum = 70;

function clamp(value: number) {
  return Number.isFinite(value) ? Math.max(minimum, Math.min(maximum, Math.round(value))) : 50;
}

function remember(key: string, value: number) {
  try {
    sessionStorage.setItem(key, String(value));
  } catch {
    // Private browsing or a full quota must not disable resizing.
  }
}

function restore(entry: string, preference: string, initial: number) {
  try {
    const saved = sessionStorage.getItem(entry) ?? sessionStorage.getItem(preference);
    if (saved && Number.isFinite(Number(saved))) return clamp(Number(saved));
  } catch {
    // Storage may be blocked.
  }
  return initial;
}

export function SplitPane({ id, label, first, second, initialPercent = 50 }: SplitPaneProps) {
  const { key } = useLocation();
  const preference = `lyreo.split.${id}`;
  const entry = `lyreo.split.entry.${key}.${id}`;
  const primary = useId();
  const initial = clamp(initialPercent);
  const [{ entry: previous, percent }, setSize] = useState(() => ({
    entry, percent: restore(entry, preference, initial),
  }));
  const drag = useRef<{ pointer: number; x: number; width: number; start: number } | null>(null);

  // Preserve both panels' child state across history changes.
  if (entry !== previous) {
    setSize({ entry, percent: restore(entry, preference, initial) });
  }

  useEffect(() => {
    // Capture even an untouched entry so Back restores its original layout.
    remember(entry, percent);
  }, [entry, percent]);

  function resize(value: number) {
    const next = clamp(value);
    setSize({ entry, percent: next });
    remember(preference, next);
  }

  return (
    <div className="split-pane">
      <div className="split-pane-grid" style={{ gridTemplateColumns: `${percent}fr 44px ${100 - percent}fr` }}>
        <div className="split-pane-panel" id={primary}>{first}</div>
        <div
          className="split-pane-handle"
          role="separator"
          tabIndex={0}
          aria-label={label}
          aria-controls={primary}
          aria-orientation="vertical"
          aria-valuemin={minimum}
          aria-valuemax={maximum}
          aria-valuenow={percent}
          aria-valuetext={`${percent}%`}
          onKeyDown={event => {
            const target = new Map([
              ['ArrowLeft', percent - 5], ['ArrowRight', percent + 5],
              ['Home', minimum], ['End', maximum],
            ]).get(event.key);
            if (target === undefined) return;
            event.preventDefault();
            resize(target);
          }}
          onDoubleClick={() => resize(initial)}
          onPointerDown={event => {
            const handle = event.currentTarget;
            if (event.button !== 0 || drag.current || !handle.parentElement) return;
            const width = handle.parentElement.clientWidth - handle.offsetWidth;
            if (width <= 0) return;
            handle.focus();
            handle.setPointerCapture(event.pointerId);
            drag.current = { pointer: event.pointerId, x: event.clientX, width, start: percent };
          }}
          onPointerMove={event => {
            const active = drag.current;
            if (!active || active.pointer !== event.pointerId) return;
            const next = clamp(active.start + (event.clientX - active.x) * 100 / active.width);
            if (next !== percent) resize(next);
          }}
          onLostPointerCapture={() => { drag.current = null; }}
        />
        <div className="split-pane-panel">{second}</div>
      </div>
    </div>
  );
}
