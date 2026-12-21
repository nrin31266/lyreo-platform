import { RiArrowGoBackLine, RiArrowGoForwardLine, RiPauseFill, RiPlayFill, RiRepeatLine } from '@remixicon/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { Playback } from './types';
import './controls.css';

export function timestamp(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export function Controls({ player }: { player: Playback }) {
  const { t, i18n } = useTranslation();
  const [a, setA] = useState<number>();
  const { playing, positionMs, durationMs, loop } = player;
  const label = t(playing ? 'media.pause' : 'media.play');
  const toggle = () => playing ? player.pause() : player.play();
  const Icon = playing ? RiPauseFill : RiPlayFill;
  const mark = loop?.startMs ?? a;
  const valid = mark !== undefined && positionMs > mark;
  const clock = (ms: number) => timestamp(ms) + '.' + Math.floor(ms / 100) % 10;
  return <section className="play-controls" aria-label={t('media.helpTitle')}>
    <div className="flex items-center gap-3 tabular-nums text-sm">
      <span>{timestamp(positionMs)}</span>
      <input type="range" min={0} max={durationMs} step={100}
        aria-label={t('media.seek')} aria-valuetext={clock(positionMs)}
        className="grow w-0 h-11 cursor-pointer accent-primary" value={positionMs}
        onChange={event => player.seek(event.target.valueAsNumber)}
        onKeyDown={event => {
          if (event.key === ' ') {
            event.preventDefault();
            if (!event.repeat) toggle();
          }
        }} />
      <span>{timestamp(durationMs)}</span>
    </div>
    <div className="flex items-center gap-2 flex-wrap">
      <Button size="icon" variant="ghost" title={t('media.back')} aria-label={t('media.back')}
        onClick={() => player.seek(positionMs - 5000)}><RiArrowGoBackLine aria-hidden /></Button>
      <Button size="icon" title={label} aria-label={label} onClick={toggle}><Icon aria-hidden className="size-6" /></Button>
      <Button size="icon" variant="ghost" title={t('media.forward')} aria-label={t('media.forward')}
        onClick={() => player.seek(positionMs + 5000)}><RiArrowGoForwardLine aria-hidden /></Button>
      <label className="play-speed">{t('media.speed')}
        <select value={player.rate} onChange={event => player.setRate(Number(event.target.value))}
          disabled={player.rates.length < 2}>
          {player.rates.map(rate => <option key={rate} value={rate}>{rate.toLocaleString(i18n.language)}×</option>)}
        </select>
      </label>
      <div className="flex items-center gap-2 flex-wrap">
        <Button variant="outline" disabled={positionMs >= durationMs} onClick={() => {
          player.setLoop(null);
          setA(positionMs);
        }}>{t('media.start')}</Button>
        <Button variant="outline" disabled={!valid} onClick={() => {
          if (valid) {
            player.setLoop({ startMs: mark, endMs: positionMs });
            setA(undefined);
          }
        }}>{t('media.end')}</Button>
        {mark !== undefined && <Button variant="secondary" onClick={() => {
          setA(undefined);
          player.setLoop(null);
        }}><RiRepeatLine aria-hidden />{t('media.clear')}</Button>}
      </div>
    </div>
    <div role="status" className="text-primary text-sm font-semibold mt-3">
      {loop ? t('media.loop', { from: clock(loop.startMs), to: clock(loop.endMs) })
        : a !== undefined && t('media.from', { from: clock(a) })}
    </div>
    <p className="text-sm text-muted mt-2">{t('media.help')}</p>
  </section>;
}
