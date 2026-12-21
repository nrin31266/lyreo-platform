import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';

const key = 'lyreo.learner.display';
const defaults = { size: 100, reduced: false, blocked: false };

function readDisplay() {
  try {
    const saved = localStorage.getItem(key);
    if (saved) {
      const { size, reduced } = JSON.parse(saved);
      if ([90, 100, 110, 120, 130].includes(size) && typeof reduced === 'boolean') {
        return { size: Number(size), reduced, blocked: false };
      }
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) return { ...defaults, blocked: true };
  }
  return defaults;
}

const DisplaySettings = createContext({ ...defaults, update: (_size: number, _reduced: boolean) => {} });

export function DisplayProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(readDisplay);
  useLayoutEffect(() => {
    document.documentElement.style.fontSize = preferences.size + '%';
    document.documentElement.toggleAttribute('data-reduced-motion', preferences.reduced);
  }, [preferences]);

  function update(size: number, reduced: boolean) {
    let blocked = false;
    try { localStorage.setItem(key, JSON.stringify({ size, reduced })); } catch { blocked = true; }
    setPreferences({ size, reduced, blocked });
  }

  return <DisplaySettings.Provider value={{ ...preferences, update }}>{children}</DisplaySettings.Provider>;
}

export function useDisplay() { return useContext(DisplaySettings); }
