import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useState,
} from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';
type ResolvedTheme = Exclude<ThemeMode, 'system'>;

type Theme = {
  mode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
  preview: (mode: ThemeMode) => void;
  cancelPreview: () => void;
  commitPreview: () => void;
  isPreviewing: boolean;
};

const ThemeContext = createContext<Theme | null>(null);
// Keep the pre-paint script in index.html in sync with this preference.
const key = 'lyreo.learner.theme';
const query = '(prefers-color-scheme: dark)';

function readMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Storage may be disabled by browser policy.
  }
  return 'system';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState(readMode);
  const [draft, setDraft] = useState<ThemeMode | null>(null);
  const [media] = useState(() => window.matchMedia?.(query));
  const [dark, setDark] = useState(() => media?.matches ?? false);
  const mode = draft ?? saved;
  const resolvedTheme = mode === 'system' ? (dark ? 'dark' : 'light') : mode;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.classList.toggle('dark', resolvedTheme === 'dark');
  }, [resolvedTheme]);

  useLayoutEffect(() => {
    function syncSystem() {
      setDark(media?.matches ?? false);
    }
    function syncStorage(event: StorageEvent) {
      // Keep an active preview intact. Cancel restores the latest committed choice.
      if (event.key === key || event.key === null) setSaved(readMode());
    }
    media?.addEventListener('change', syncSystem);
    window.addEventListener('storage', syncStorage);
    syncSystem();
    return () => {
      media?.removeEventListener('change', syncSystem);
      window.removeEventListener('storage', syncStorage);
    };
  }, [media]);

  function setMode(next: ThemeMode) {
    setSaved(next);
    setDraft(null);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Retain the selection for the current tab even when persistence fails.
    }
  }

  return (
    <ThemeContext.Provider value={{
      mode,
      resolvedTheme,
      setMode,
      preview: setDraft,
      cancelPreview: () => setDraft(null),
      commitPreview: () => { if (draft !== null) setMode(draft); },
      isPreviewing: draft !== null,
    }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme requires ThemeProvider');
  return theme;
}
