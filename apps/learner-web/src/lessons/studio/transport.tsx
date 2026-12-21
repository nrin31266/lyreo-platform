import { RiRepeatLine, RiRestartLine, RiSkipBackLine, RiSkipForwardLine } from '@remixicon/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { Playback } from '@/media/types';
import type { LessonSentence } from '../types';

function timeline(sentences: LessonSentence[]) {
  const ranges = sentences.flatMap(sentence => {
    const words = sentence.words.filter(w => w.startMs >= 0 && w.endMs > w.startMs);
    const start = sentence.audioStartMs ?? words[0]?.startMs;
    const end = sentence.audioEndMs ?? words.at(-1)?.endMs;
    return start != null && end != null && start >= 0 && end > start ? [{ sentence, start, end }] : [];
  });
  return ranges.map((range, index) => {
    const next = ranges[index + 1];
    return next && next.start > range.start ? { ...range, end: Math.min(range.end, next.start) } : range;
  });
}

export function useTransport(sentences: LessonSentence[], player: Playback | null, autoNext: boolean) {
  const { t } = useTranslation();
  const ranges = useMemo(() => timeline(sentences), [sentences]);
  const [sentenceLoop, setSentenceLoop] = useState<Playback['loop']>(null);
  const [delay, setDelay] = useState(0);
  const [faster, setFaster] = useState(false);
  const position = player?.positionMs ?? -1;
  const active = ranges.find(r => position >= r.start && position < r.end);
  const repeat = sentenceLoop && player?.loop === sentenceLoop
    ? ranges.find(r => r.start === sentenceLoop.startMs && r.end === sentenceLoop.endMs) : undefined;
  const selected = repeat ?? active ?? ranges.filter(r => r.start <= position).at(-1) ?? ranges[0];
  const index = ranges.indexOf(selected);
  const previous = ranges[index - 1];
  const next = ranges[index + 1];
  const setStop = player?.setStopAt;
  const setLoop = player?.setLoop;
  const boundary = player?.loop || autoNext ? null : ranges.find(r => r.end > position)?.end ?? null;
  const stop = repeat?.end ?? boundary;

  useEffect(() => {
    setStop?.(stop);
    return () => setStop?.(null);
  }, [setStop, stop]);

  useEffect(() => () => setLoop?.(null), [setLoop]);

  const seek = player?.seek;
  const play = player?.play;
  const start = useCallback((range: typeof selected, ms = range.start, looping = Boolean(repeat)) => {
    if (!seek || !play || !setLoop || !setStop) return;
    const loop = looping ? { startMs: range.start, endMs: range.end } : null;
    setSentenceLoop(loop);
    setLoop(loop);
    setStop(looping || !autoNext ? range.end : null);
    seek(ms);
    play();
  }, [seek, play, setLoop, setStop, autoNext, repeat]);

  const onSeek = useCallback((sentence: LessonSentence, ms?: number) => {
    const range = ranges.find(r => r.sentence.id === sentence.id);
    if (range) start(range, ms != null && ms >= range.start && ms < range.end ? ms : range.start);
  }, [ranges, start]);

  function toggleRepeat() {
    if (!player || !selected) return;
    if (repeat) {
      setSentenceLoop(null);
      player.setLoop(null);
      player.pause();
    } else start(selected, selected.start, true);
  }

  // The players consume a stop once. Re-arm it only when starting another pass.
  useEffect(() => {
    if (!repeat || !player) return;
    if (player.playing || position < repeat.end || document.hidden) return;
    const timer = window.setTimeout(() => {
      if (document.hidden) return;
      const rate = Math.min(...player.rates.filter(r => r > player.rate));
      if (faster && Number.isFinite(rate)) player.setRate(rate);
      player.seek(repeat.start);
      player.setStopAt(repeat.end);
      player.play();
    }, delay * 1000);
    const cancel = () => window.clearTimeout(timer);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      cancel();
      document.removeEventListener('visibilitychange', cancel);
    };
  }, [repeat, player, position, delay, faster]);

  useEffect(() => {
    if (!player || !selected) return;
    function shortcut(event: KeyboardEvent) {
      if (!player || event.defaultPrevented || event.repeat || event.isComposing ||
          event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
          (event.target instanceof Element && (
            event.target.closest('input,textarea,select,[contenteditable],[role="slider"],[role="dialog"]') ||
            (event.key === ' ' && event.target.closest('button,a'))))) return;
      switch (event.key.toLowerCase()) {
        case 'arrowleft': if (previous) start(previous); break;
        case 'arrowright': if (next) start(next); break;
        case 'r': start(selected); break;
        case 'l': toggleRepeat(); break;
        case ' ': if (player.playing) player.pause(); else player.play(); break;
        default: return;
      }
      event.preventDefault();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });

  const controls = player && selected && <section aria-label={t('transport.title')} className="space-y-2 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="icon" disabled={!previous} aria-label={t('transport.previous')}
        title={t('transport.previous')} onClick={() => start(previous)}><RiSkipBackLine aria-hidden /></Button>
      <Button variant="outline" onClick={() => start(selected)}><RiRestartLine aria-hidden />{t('transport.replay')}</Button>
      <Button variant="outline" size="icon" disabled={!next} aria-label={t('transport.next')}
        title={t('transport.next')} onClick={() => start(next)}><RiSkipForwardLine aria-hidden /></Button>
      <Button aria-pressed={!!repeat} variant={repeat ? 'default' : 'outline'} onClick={toggleRepeat}>
        <RiRepeatLine aria-hidden />{t('transport.repeat')}
      </Button>
    </div>
    {repeat && <div className="flex flex-wrap items-center gap-x-4">
      <label className="play-speed">{t('transport.delay')}
        <select value={delay} onChange={e => setDelay(Number(e.target.value))}>
          {[0, 2, 4, 6, 10].map(s => <option key={s} value={s}>{s} s</option>)}
        </select>
      </label>
      <label className="inline-flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={faster} disabled={player.rates.length < 2}
          onChange={e => setFaster(e.target.checked)} />{t('transport.faster')}
      </label>
    </div>}
    <p className="text-muted">{t('transport.help')}</p>
  </section>;
  return { activeId: active?.sentence.id, selectedId: selected?.sentence.id, onSeek, controls };
}
