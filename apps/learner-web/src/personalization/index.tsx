import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useLearner } from '@/auth/gate';
import { RequestError } from '@/api/request-error';
import studyMascot from '../../../mobile/assets/mascot/coffee-study.webp';
import restMascot from '../../../mobile/assets/mascot/sleeping.webp';
import { cosmeticKey, oceanAvailable, useCosmetics, type Cosmetic, type Appearance, type Decoration, type Theme, type Sound } from './cosmetics';
import { decorationIcon } from './profile-cosmetic';
import { playCosmeticSound } from './sound';
import './room.css';

type Position = 'LEFT' | 'RIGHT' | 'HIDDEN';
type Room = {
  revision: number; plantPosition: Position; lampPosition: Position; companionVisible: boolean;
  focusMinutes: number; breakMinutes: number; phase: 'FOCUS' | 'BREAK'; remainingSeconds: number; endsAt: string | null;
};
type Action = 'LAYOUT' | 'CONFIGURE' | 'RESET' | 'START' | 'PAUSE' | 'NEXT_PHASE';
const roomPath = '/api/v1/learner/study-room';
const cosmeticPath = '/api/v1/gamification/cosmetics';
const positionOptions = ['LEFT', 'RIGHT', 'HIDDEN'] as const;

export function remainingSeconds(room: Room, now: number) {
  return room.endsAt ? Math.min(room.remainingSeconds, Math.max(0, Math.ceil((Date.parse(room.endsAt) - now) / 1000))) : room.remainingSeconds;
}

function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

const themes = ['DEFAULT', 'OCEAN', 'MATCHA', 'MIDNIGHT', 'SAKURA'] as const;
const decorations = ['NONE', 'MATCHA', 'MIDNIGHT', 'SAKURA', 'TET', 'MID_AUTUMN', 'WINTER'] as const;
const sounds = ['OFF', 'CHIME', 'BELL'] as const;
const collections: { theme: Theme; style: Decoration }[] = [
  { theme: 'SAKURA', style: 'TET' }, { theme: 'MIDNIGHT', style: 'MID_AUTUMN' }, { theme: 'MIDNIGHT', style: 'WINTER' },
];
function activeAppearance(state: Cosmetic): Appearance {
  return { theme: state.theme, frame: state.frame, banner: state.banner, sticker: state.sticker, title: state.title, sound: state.sound };
}

type CosmeticMutation = { kind: 'appearance'; appearance: Appearance } | { kind: 'trial'; key: string }
  | { kind: 'favorite'; id: string; name: string; appearance: Appearance } | { kind: 'remove'; id: string };

export function CosmeticControls() {
  const { api, me } = useLearner();
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const cosmetics = useCosmetics(api, me.id);
  const [trialKey, setTrialKey] = useState<string>();
  const [draft, setDraft] = useState<Appearance>();
  const [favoriteName, setFavoriteName] = useState('');
  const now = useNow();
  const state = cosmetics.data;
  const available = oceanAvailable(state, now);
  const appearance = draft ?? (state ? activeAppearance(state) : undefined);
  const expiry = Math.max(Date.parse(state?.oceanRentalExpiresAt ?? '') || 0, Date.parse(state?.oceanTrialExpiresAt ?? '') || 0);
  const mutate = useMutation({
    mutationFn: (change: CosmeticMutation) => {
      switch (change.kind) {
        case 'appearance': return api.request<Cosmetic>(cosmeticPath + '/appearance', { method: 'PUT', body: JSON.stringify(change.appearance) });
        case 'trial': return api.request<Cosmetic>(cosmeticPath + '/trial', { method: 'POST', idempotencyKey: change.key });
        case 'favorite': return api.request<Cosmetic>(`${cosmeticPath}/favorites/${change.id}`, { method: 'PUT', body: JSON.stringify({ name: change.name, appearance: change.appearance }) });
        case 'remove': return api.request<Cosmetic>(`${cosmeticPath}/favorites/${change.id}`, { method: 'DELETE' });
      }
    },
    onSuccess: (saved, change) => {
      client.setQueryData(cosmeticKey(me.id), saved);
      if (change.kind === 'appearance' || change.kind === 'trial') setDraft(undefined);
      if (change.kind === 'favorite') setFavoriteName('');
      if (change.kind === 'trial') { setTrialKey(undefined); void client.invalidateQueries({ queryKey: ['shop'] }); }
    },
  });
  const disabled = cosmetics.isPending || mutate.isPending || !appearance;
  function useTrial() {
    if (!trialKey && !window.confirm(t('personalization.confirm'))) return;
    const key = trialKey ?? crypto.randomUUID();
    setTrialKey(key);
    mutate.mutate({ kind: 'trial', key });
  }
  return <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="cosmetic-title">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="cosmetic-title" className="text-xl font-semibold">{t('personalization.theme')}</h2>
      <Link to="/shop" className="text-primary underline">{t('personalization.shop')}</Link>
    </div>
    {cosmetics.error && <RequestError error={cosmetics.error} retry={() => void cosmetics.refetch()} />}
    {appearance && state && <>
      <div className="my-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {themes.map(theme => <button key={theme} type="button" className={`theme-swatch theme-swatch-${theme.toLowerCase()}`} aria-pressed={appearance.theme === theme} disabled={disabled || (theme === 'OCEAN' && !available)} onClick={() => setDraft({ ...appearance, theme })}>
          <span>{t(`personalization.themes.${theme}`)}</span>{state.theme === theme && <small>{t('personalization.equipped')}</small>}
        </button>)}
      </div>
      {!state.oceanOwned && available && expiry > now && <p className="mb-3 text-sm text-muted">{t('personalization.availableUntil', { date: new Date(expiry).toLocaleString(i18n.language) })}</p>}
      <Button variant="outline" disabled={disabled || (!trialKey && (!state.trialQuantity || available))} onClick={useTrial}>{t('personalization.trial', { count: state.trialQuantity })}</Button>
      {!!state.trialHistory?.length && <details className="mt-4 text-sm text-muted"><summary className="cursor-pointer">{t('personalization.history')}</summary>
        <ul className="mt-2 space-y-1">{state.trialHistory.map(item => <li key={item.usedAt}>{new Date(item.usedAt).toLocaleString(i18n.language)} · {new Date(item.expiresAt).toLocaleString(i18n.language)}</li>)}</ul>
      </details>}
      <h3 className="mt-6 text-lg font-semibold">{t('personalization.collections')}</h3>
      <div className="my-3 flex flex-wrap gap-2">{collections.map(({ theme, style }) => <Button key={style} variant="outline" disabled={disabled} onClick={() => setDraft({ theme, frame: style, banner: style, sticker: style, title: style, sound: 'OFF' })}>{decorationIcon[style]} {t(`personalization.decorations.${style}`)}</Button>)}</div>
      <div className="grid gap-3 sm:grid-cols-2">{(['frame', 'banner', 'sticker', 'title'] as const).map(field => <label key={field} className="text-sm font-semibold">{t(`personalization.fields.${field}`)}
        <select className="mt-1 w-full rounded border border-border bg-surface p-2" disabled={disabled} value={appearance[field]} onChange={event => setDraft({ ...appearance, [field]: event.target.value as Decoration })}>
          {decorations.map(decoration => <option key={decoration} value={decoration}>{t(`personalization.decorations.${decoration}`)}</option>)}
        </select></label>)}
        <label className="text-sm font-semibold">{t('personalization.fields.sound')}<select className="mt-1 w-full rounded border border-border bg-surface p-2" disabled={disabled} value={appearance.sound} onChange={event => setDraft({ ...appearance, sound: event.target.value as Sound })}>{sounds.map(sound => <option key={sound} value={sound}>{t(`personalization.sounds.${sound}`)}</option>)}</select></label>
        <Button className="self-end" variant="outline" disabled={appearance.sound === 'OFF'} onClick={() => playCosmeticSound(appearance.sound)}>{t('personalization.previewSound')}</Button>
      </div>
      <div className={`mt-5 rounded-xl border border-border p-4 theme-swatch-${appearance.theme.toLowerCase()}`} data-cosmetic-frame-preview={appearance.frame.toLowerCase()} data-cosmetic-banner-preview={appearance.banner.toLowerCase()}>
        <h3 className="cosmetic-preview-heading font-semibold">{t('personalization.preview')}</h3>
        <div className="my-3 flex items-center gap-3"><span className="profile-cosmetic-trigger grid size-12 place-items-center rounded-full bg-surface text-foreground"><img alt="" src={studyMascot} className="size-9 object-contain" /></span><span>{t(`personalization.decorationTitles.${appearance.title}`)} {decorationIcon[appearance.sticker]}</span></div>
        <div className="grid gap-2 sm:grid-cols-3"><div className="rounded border border-border bg-surface p-2 text-foreground">{t('home')}</div><div className="rounded border border-border bg-surface p-2 text-foreground">{t('lessons.title')}</div><div className="rounded border border-border bg-surface p-2 text-foreground">{t('toeic.title')}</div></div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2"><Button disabled={disabled || !draft || (draft.theme === 'OCEAN' && !available)} onClick={() => mutate.mutate({ kind: 'appearance', appearance })}>{t('personalization.apply')}</Button><Button variant="outline" disabled={!draft || mutate.isPending} onClick={() => setDraft(undefined)}>{t('personalization.undo')}</Button></div>
      <h3 className="mt-6 text-lg font-semibold">{t('personalization.favorites')}</h3>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); mutate.mutate({ kind: 'favorite', id: crypto.randomUUID(), name: favoriteName.trim(), appearance }); }}><input className="min-w-40 flex-1 rounded border border-border bg-surface px-3" aria-label={t('personalization.favoriteName')} placeholder={t('personalization.favoriteName')} maxLength={60} value={favoriteName} onChange={event => setFavoriteName(event.target.value)} /><Button type="submit" variant="outline" disabled={disabled || !favoriteName.trim() || state.favorites.length >= 12 || (appearance.theme === 'OCEAN' && !available)}>{t('personalization.saveFavorite')}</Button></form>
      <ul className="mt-3 space-y-2">{state.favorites.map(favorite => <li key={favorite.id} className="flex items-center justify-between gap-2 rounded border border-border p-2"><span>{favorite.name}</span><div className="flex gap-2"><Button variant="outline" disabled={disabled || (favorite.appearance.theme === 'OCEAN' && !available)} onClick={() => setDraft(favorite.appearance)}>{t('personalization.preview')}</Button><Button variant="ghost" disabled={disabled} onClick={() => mutate.mutate({ kind: 'remove', id: favorite.id })}>{t('personalization.remove')}</Button></div></li>)}</ul>
    </>}
    {mutate.error && <div className="mt-3"><RequestError error={mutate.error} /></div>}
  </section>;
}

export function Component() {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const client = useQueryClient();
  const queryKey = ['study-room', me.id];
  const roomQuery = useQuery({ queryKey, queryFn: ({ signal }) => api.request<Room>(roomPath, { signal }), refetchInterval: 15000 });
  const [layout, setLayout] = useState<Room>();
  const [durations, setDurations] = useState<Room>();
  const now = useNow();
  const room = roomQuery.data;
  const mutation = useMutation({
    mutationFn: ({ action, state }: { action: Action; state: Room }) => api.request<Room>(roomPath, {
      method: 'PUT', body: JSON.stringify({ action, revision: state.revision, plantPosition: state.plantPosition,
        lampPosition: state.lampPosition, companionVisible: state.companionVisible, focusMinutes: state.focusMinutes, breakMinutes: state.breakMinutes }),
    }),
    onSuccess: (saved, variables) => {
      client.setQueryData(queryKey, saved);
      if (variables.action === 'LAYOUT') setLayout(undefined);
      if (variables.action === 'CONFIGURE') setDurations(undefined);
    },
    onError: () => { void roomQuery.refetch(); },
  });
  const disabled = mutation.isPending;
  const layoutDraft = layout ?? room;
  const durationDraft = durations ?? room;
  const seconds = room ? remainingSeconds(room, now) : 0;
  const running = !!room?.endsAt && seconds > 0;
  const display = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
  function send(action: Action, state: Room) { mutation.mutate({ action, state }); }
  return <div className="mx-auto max-w-5xl space-y-6 p-6">
    <header className="page-heading">
      <h1>{t('personalization.heading')}</h1><p>{t('personalization.subtitle')}</p>
    </header>
    {roomQuery.error && <RequestError error={roomQuery.error} retry={() => void roomQuery.refetch()} />}
    {room && layoutDraft && durationDraft && <>
      <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="room-title">
        <h2 id="room-title" className="mb-3 text-xl font-semibold">{t('personalization.layout')}</h2>
        <div className="illustrated-room" aria-hidden="true">
          <div className="room-window"><span /><span /></div>
          <div className="room-desk"><div className="room-notebook" /></div>
          {layoutDraft.plantPosition !== 'HIDDEN' && <div className="room-plant" data-position={layoutDraft.plantPosition}><span /><span /><span /></div>}
          {layoutDraft.lampPosition !== 'HIDDEN' && <div className="room-lamp" data-position={layoutDraft.lampPosition}><span /></div>}
          {layoutDraft.companionVisible && <img alt="" className="room-companion" src={room.phase === 'FOCUS' ? studyMascot : restMascot} />}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {(['plantPosition', 'lampPosition'] as const).map(field => <label key={field} className="text-sm font-semibold">
            {t(field === 'plantPosition' ? 'personalization.plant' : 'personalization.lamp')}
            <select className="mt-1 w-full rounded border border-border bg-surface p-2" value={layoutDraft[field]} onChange={event => setLayout({ ...layoutDraft, [field]: event.target.value as Position })}>
              {positionOptions.map(position => <option key={position} value={position}>{t(position === 'LEFT' ? 'personalization.left' : position === 'RIGHT' ? 'personalization.right' : 'personalization.hidden')}</option>)}
            </select>
          </label>)}
          <label className="flex items-center gap-2 self-end py-2 text-sm font-semibold"><input type="checkbox" checked={layoutDraft.companionVisible} onChange={event => setLayout({ ...layoutDraft, companionVisible: event.target.checked })} />{t('personalization.companion')}</label>
        </div>
        <div className="mt-4 flex gap-3"><Button disabled={disabled || !layout} onClick={() => send('LAYOUT', layoutDraft)}>{t('personalization.saveLayout')}</Button><Button variant="outline" disabled={disabled || !layout} onClick={() => setLayout(undefined)}>{t('personalization.undo')}</Button></div>
      </section>
      <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="timer-title">
        <h2 id="timer-title" className="text-xl font-semibold">{t('personalization.timer')}</h2>
        <p className="mt-3 text-sm text-muted">{seconds === 0 ? t('personalization.complete') : t(room.phase === 'FOCUS' ? 'personalization.focus' : 'personalization.break')}</p>
        <p className="mt-2 text-5xl font-semibold tabular-nums" role="timer">{display}</p>
        <div className="mt-4 flex flex-wrap gap-3"><Button disabled={disabled || seconds === 0} onClick={() => send(running ? 'PAUSE' : 'START', room)}>{t(running ? 'personalization.pause' : seconds < (room.phase === 'FOCUS' ? room.focusMinutes : room.breakMinutes) * 60 ? 'personalization.continue' : 'personalization.start')}</Button>
          <Button variant="outline" disabled={disabled} onClick={() => send('RESET', room)}>{t('personalization.reset')}</Button>
          <Button variant="outline" disabled={disabled} onClick={() => send('NEXT_PHASE', room)}>{t('personalization.next')}</Button></div>
        <form className="mt-5" onSubmit={event => { event.preventDefault(); send('CONFIGURE', durationDraft); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>{t('personalization.focusMinutes')}<input className="mt-1 w-full rounded border border-border bg-surface p-2" type="number" min={1} max={120} required value={durationDraft.focusMinutes} onChange={event => setDurations({ ...durationDraft, focusMinutes: Number(event.target.value) })} /></label>
            <label>{t('personalization.breakMinutes')}<input className="mt-1 w-full rounded border border-border bg-surface p-2" type="number" min={1} max={60} required value={durationDraft.breakMinutes} onChange={event => setDurations({ ...durationDraft, breakMinutes: Number(event.target.value) })} /></label>
          </div>
          <Button type="submit" className="mt-4" disabled={disabled || !durations}>{t('personalization.saveDuration')}</Button>
        </form>
        <p className="mt-3 text-sm text-muted">{t('personalization.timerHint')}</p>
        {mutation.error && <div className="mt-3"><RequestError error={mutation.error} /></div>}
      </section>
    </>}
    <CosmeticControls />
  </div>;
}
