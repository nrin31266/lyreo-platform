import AsyncStorage from '@react-native-async-storage/async-storage';
import { normalizeLocale, type SupportedLocale } from '@lyreo/i18n';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { deviceLocale } from '../i18n';

const STORAGE_KEY = 'lyreo.locale';

type LocaleContextValue = {
  locale: SupportedLocale;
  hydrated: boolean;
  setLocale: (locale: SupportedLocale) => Promise<void>;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: PropsWithChildren) {
  const { i18n } = useTranslation();
  const [locale, setLocaleState] = useState<SupportedLocale>(() => deviceLocale());
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => normalizeLocale(saved ?? deviceLocale()))
      .then(async (next) => {
        if (!active) return;
        setLocaleState(next);
        await i18n.changeLanguage(next).catch(() => undefined);
      })
      .catch(() => i18n.changeLanguage(deviceLocale()).catch(() => undefined))
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [i18n]);

  const setLocale = useCallback(
    async (next: SupportedLocale) => {
      setLocaleState(next);
      await AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
      await i18n.changeLanguage(next).catch(() => undefined);
    },
    [i18n],
  );

  const value = useMemo<LocaleContextValue>(
    () => ({ locale, hydrated, setLocale }),
    [locale, hydrated, setLocale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useAppLocale() {
  const value = useContext(LocaleContext);
  if (!value) throw new Error('useAppLocale must be used inside LocaleProvider');
  return value;
}
