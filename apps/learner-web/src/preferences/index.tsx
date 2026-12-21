import { RiBookOpenLine, RiHeadphoneLine, RiLightbulbLine } from '@remixicon/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { aids, displayDefaults, notes, timings, useStudyPreferences, type StudyPreferences } from './use-study-preferences';
import './study.css';

export function Component() {
  const { t, i18n } = useTranslation();
  const settings = useStudyPreferences();
  const [scope, setScope] = useState<'account' | 'session'>('account');
  const temporary = scope === 'session';
  const values = temporary ? settings.preferences : settings.account;
  const speeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const locale = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 3 });
  const title = t('studyPreferences.title');

  function change(patch: Partial<StudyPreferences>) {
    if (temporary) settings.override(patch);
    else void settings.updateAccount(patch);
  }

  return (
    <div className="study-settings">
      <title>{title + ' · Lyreo'}</title>
      <header className="page-heading">
        <h1>{title}</h1>
        <p>{t('studyPreferences.description')}</p>
      </header>
      {settings.loading ? (
        <div role="status"><p>{t('studyPreferences.loading')}</p><Skeleton className="mt-4 h-48" /></div>
      ) : settings.loadError ? (
        <RequestError error={settings.loadError} retry={() => void settings.reload()} />
      ) : values && <>
        <div className="study-settings-toolbar">
          <fieldset aria-label={t('studyPreferences.scope')}>
            {(['account', 'session'] as const).map(option => (
              <label key={option}>
                <input type="radio" name="scope" value={option} checked={scope === option}
                  onChange={() => setScope(option)} />
                {t(`studyPreferences.${option}`)}
              </label>
            ))}
          </fieldset>
          {!temporary && (
            <span role="status" data-error={!!settings.saveError}>
              {settings.saving ? t('studyPreferences.saving') : settings.saveError
                ? t('studyPreferences.unsynced') : t('studyPreferences.saved')}
            </span>
          )}
        </div>
        <p className="text-muted mt-3">{t(`studyPreferences.${scope}Hint`)}</p>
        {settings.hasOverrides && (
          <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-sm">
            <span>{t('studyPreferences.overrides')}</span>
            <Button variant="link" onClick={settings.clearOverrides}>{t('studyPreferences.clear')}</Button>
          </div>
        )}
        {!!settings.saveError && !temporary && (
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <RequestError error={settings.saveError} retry={settings.retry} />
            <Button variant="outline" onClick={() => void settings.reload()}>{t('studyPreferences.reload')}</Button>
          </div>
        )}
        <fieldset aria-label={title} disabled={!temporary && !!settings.saveError && !settings.retry}>
          <section>
            <h2><RiHeadphoneLine aria-hidden />{t('studyPreferences.audio')}</h2>
            <label>
              {t('studyPreferences.preferredAccent')}
              <select value={values.preferredAccent} onChange={event => change({ preferredAccent: event.target.value })}>
                {!['US', 'UK'].includes(values.preferredAccent) && <option>{values.preferredAccent}</option>}
                <option value="US">{t('studyPreferences.US')}</option>
                <option value="UK">{t('studyPreferences.UK')}</option>
              </select>
            </label>
            <label>
              {t('studyPreferences.defaultPlaybackSpeed')}
              <select value={values.defaultPlaybackSpeed}
                onChange={event => change({ defaultPlaybackSpeed: Number(event.target.value) })}>
                {Array.from(new Set([...speeds, values.defaultPlaybackSpeed])).sort((a, b) => a - b)
                  .map(speed => <option key={speed} value={speed}>{locale.format(speed)}×</option>)}
              </select>
            </label>
          </section>
          <section>
            <h2><RiBookOpenLine aria-hidden />{t('studyPreferences.display')}</h2>
            {notes.map(field => <label key={field}>
              {t(`studyPreferences.${field}`)}
              <select value={values[field]} onChange={event => change({ [field]: event.target.value })}>
                {timings.map(value => <option key={value} value={value}>{t(`studyPreferences.${value}`)}</option>)}
              </select>
            </label>)}
          </section>
          <section>
            <h2><RiLightbulbLine aria-hidden />{t('studyPreferences.aids')}</h2>
            {aids.map(field => <label key={field}>
              {t(`studyPreferences.${field}`)}
              <input type="checkbox" role="switch" checked={values[field]}
                onChange={event => change({ [field]: event.target.checked })} />
            </label>)}
          </section>
          <Dialog>
            <DialogTrigger asChild><Button variant="outline">{t('studyPreferences.reset')}</Button></DialogTrigger>
            <DialogContent>
              <DialogTitle>{t('studyPreferences.reset')}</DialogTitle>
              <DialogDescription>{t('studyPreferences.resetHint')}</DialogDescription>
              <DialogFooter>
                <DialogClose asChild><Button variant="outline">{t('studyPreferences.cancel')}</Button></DialogClose>
                <DialogClose asChild>
                  <Button onClick={() => change(displayDefaults)}>{t('studyPreferences.confirm')}</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </fieldset>
      </>}
    </div>
  );
}
