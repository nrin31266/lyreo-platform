import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { RequestError } from '@/api/request-error';
import type { StudyPreferences, useStudyPreferences } from '@/preferences/use-study-preferences';

export type WatchSettings = {
  autoNext: boolean;
  karaokeHighlighting: boolean;
  videoSubtitleOverlay: boolean;
  showTranslation: boolean;
  showIpa: boolean;
  thoughtGroups: boolean;
  showNotes: boolean;
  listen: boolean;
  tapWordAction: 'lookup' | 'seek';
};

const defaults: WatchSettings = {
  autoNext: true, karaokeHighlighting: true, videoSubtitleOverlay: true,
  showTranslation: true, showIpa: false, thoughtGroups: false, showNotes: true,
  listen: false, tapWordAction: 'lookup',
};

type Preferences = ReturnType<typeof useStudyPreferences>;
const switches = ['autoNext', 'videoSubtitleOverlay', 'karaokeHighlighting',
  'thoughtGroups', 'showTranslation', 'showIpa', 'showNotes'] as const;

export function initialWatch(key: string, prefs?: StudyPreferences) {
  const settings = { ...defaults };
  if (prefs) {
    settings.karaokeHighlighting = prefs.karaokeHighlighting;
    settings.thoughtGroups = prefs.thoughtGroups;
    settings.showTranslation = prefs.translation !== 'OFF' && prefs.translation !== 'TAP_TO_SHOW';
    settings.showIpa = prefs.sentenceIpa === 'ALWAYS';
    settings.showNotes = prefs.vocabularyNotes !== 'OFF' || prefs.grammarNotes !== 'OFF';
  }
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (typeof saved?.autoNext === 'boolean') settings.autoNext = saved.autoNext;
    if (typeof saved?.videoSubtitleOverlay === 'boolean') settings.videoSubtitleOverlay = saved.videoSubtitleOverlay;
    if (saved?.tapWordAction === 'seek') settings.tapWordAction = 'seek';
  } catch { /* Unavailable device settings leave account defaults intact. */ }
  return settings;
}

export function WatchOptions({ settings, changed, change, storageKey, preferences, rate }: {
  settings: WatchSettings; changed: Partial<WatchSettings>; change: (value: Partial<WatchSettings>) => void; storageKey: string;
  preferences: Preferences; rate?: number;
}) {
  const { t } = useTranslation();
  const [saveSpeed, includeSpeed] = useState(false);
  const [status, report] = useState<'saved' | 'deviceError'>();
  const { account, saveError, saving, loadError } = preferences;

  function save() {
    if (!account) return;
    const { autoNext, videoSubtitleOverlay, tapWordAction, karaokeHighlighting, thoughtGroups } = settings;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ autoNext, videoSubtitleOverlay, tapWordAction }));
      report('saved');
    } catch { report('deviceError'); }
    const original = initialWatch(storageKey, account);
    const patch: Partial<StudyPreferences> = {};
    if ('karaokeHighlighting' in changed) patch.karaokeHighlighting = karaokeHighlighting;
    if ('thoughtGroups' in changed) patch.thoughtGroups = thoughtGroups;
    if ('showTranslation' in changed && settings.showTranslation !== original.showTranslation) patch.translation = settings.showTranslation ? 'ALWAYS' : 'OFF';
    if ('showIpa' in changed && settings.showIpa !== original.showIpa) patch.sentenceIpa = settings.showIpa ? 'ALWAYS' : 'OFF';
    if ('showNotes' in changed && settings.showNotes !== original.showNotes) patch.vocabularyNotes = patch.grammarNotes = settings.showNotes ? 'ALWAYS' : 'OFF';
    if (saveSpeed && rate && rate >= .5 && rate <= 2) patch.defaultPlaybackSpeed = rate;
    void preferences.updateAccount(patch);
  }
  function edit(patch: Partial<WatchSettings>) {
    report(undefined);
    change({ ...changed, ...patch });
  }
  return <details className="rounded-xl border border-border bg-surface px-4 text-sm">
    <summary className="cursor-pointer py-3 font-semibold">{t('studio.settings')}</summary>
    <div className="grid gap-x-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr))]">
      {switches.map(key => <label key={key} className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={settings[key]}
          onChange={event => edit({ [key]: event.target.checked })} />{t(`studio.${key}`)}
      </label>)}
      <label className="flex min-h-11 flex-wrap items-center gap-2">{t('studio.word')}
        <select className="min-h-11 max-w-full rounded-lg border border-input bg-surface px-2"
          value={settings.tapWordAction} onChange={event => edit({ tapWordAction: event.target.value === 'seek' ? 'seek' : 'lookup' })}>
          <option value="lookup">{t('studio.lookup')}</option>
          <option value="seek">{t('studio.seek')}</option>
        </select>
      </label>
    </div>
    {rate && rate >= .5 && rate <= 2 && <label className="flex min-h-11 items-center gap-2">
      <input type="checkbox" className="size-4 accent-primary" checked={saveSpeed}
        onChange={e => { includeSpeed(e.target.checked); report(undefined); }} />{t('studio.speed', { rate })}
    </label>}
    <p className="my-3 text-muted">{t('studio.scope')}</p>
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <Button variant="outline" onClick={() => edit(defaults)}>{t('studio.reset')}</Button>
      <Button disabled={!account || preferences.refreshing || saving || !!loadError || !!saveError} onClick={save}>{t('studio.save')}</Button>
      {saveError ? <RequestError error={saveError} retry={preferences.retry} /> :
        loadError ? <RequestError error={loadError} retry={() => void preferences.reload()} /> :
        <span role="status">{saving ? t('studio.saving') : status && t(`studio.${status}`)}</span>}
      {!!saveError && <Button variant="ghost" onClick={() => { report(undefined); void preferences.reload(); }}>{t('nav.reload')}</Button>}
    </div>
  </details>;
}
