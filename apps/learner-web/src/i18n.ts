import { learnerI18nResources, normalizeLocale, type SupportedLocale } from '@lyreo/i18n';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'learner';
    resources: typeof learnerI18nResources.en;
  }
}

const key = 'lyreo.learner.locale';
function initialLocale() {
  try {
    return normalizeLocale(localStorage.getItem(key) ?? navigator.language);
  } catch {
    return normalizeLocale(navigator.language);
  }
}

export const i18n = i18next.createInstance();
i18n.on('languageChanged', language => { document.documentElement.lang = language; });
void i18n.use(initReactI18next).init({
  resources: learnerI18nResources,
  lng: initialLocale(),
  fallbackLng: 'en',
  ns: ['common', 'learner'],
  defaultNS: 'learner',
  interpolation: { escapeValue: false },
});

export function changeLocale(language: SupportedLocale) {
  try {
    localStorage.setItem(key, language);
  } catch {
    // Browsers can disable storage. Keep the choice for this page.
  }
  void i18n.changeLanguage(language);
}
