/**
 * Augment i18next's CustomTypeOptions with the Mobile namespace resource types.
 *
 * This enables type-safe `t('key')` calls across the 'mobile' and 'common' namespaces,
 * with 'mobile' aligned as defaultNS to match src/i18n.ts and frontend.py checks.
 */
import type { mobileI18nResources } from '@lyreo/i18n';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'mobile';
    resources: (typeof mobileI18nResources)['en'];
  }
}
