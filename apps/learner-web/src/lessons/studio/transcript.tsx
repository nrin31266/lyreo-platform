import { RiFocus3Line, RiPushpinLine, RiSearchLine } from '@remixicon/react';
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLookup } from '@/lexicon/layer';
import { timestamp } from '@/media/controls';
import type { LessonSentence, LessonWord } from '../types';
import type { WatchSettings } from './settings';
import './transcript.css';

type Props = {
  sentences: LessonSentence[];
  activeId?: string;
  selectedId?: string;
  positionMs: number;
  settings: WatchSettings;
  onSeek: (sentence: LessonSentence, ms?: number) => void;
};

function timed(word: LessonWord) {
  return word.startMs >= 0 && word.endMs > word.startMs;
}

// Match Mobile's lookahead and bridge only brief pauses within the active sentence.
function cursor(sentence: LessonSentence | undefined, props: Props) {
  if (!sentence || props.settings.listen || !props.settings.karaokeHighlighting) return;
  const words = sentence.words.filter(timed);
  const now = props.positionMs + 60;
  if (!words.length) {
    const { audioStartMs: start, audioEndMs: end } = sentence;
    if (start == null || end == null || props.positionMs < start || props.positionMs >= end) return;
    const fraction = (props.positionMs - start) / (end - start);
    return sentence.words[Math.floor(fraction * sentence.words.length)];
  }
  let previous: LessonWord | undefined;
  for (const word of words) {
    if (now < word.startMs) {
      if (word.startMs - now <= 40) return word;
      return previous && word.startMs - previous.endMs <= 350 ? previous : undefined;
    }
    if (now < word.endMs) return word;
    previous = word;
  }
  if (previous && now - previous.endMs <= 350) return previous;
}

type LineProps = Pick<Props, 'settings' | 'onSeek'> & {
  sentence: LessonSentence;
  current?: LessonWord;
};

const Line = memo(function Line({ sentence, current, settings, onSeek, caption }: LineProps & { caption?: boolean }) {
  const { t } = useTranslation();
  const lookup = useLookup();
  const { words, text, translation, ipa, thoughtGroups, vocabulary, grammar, notes } = sentence;
  const context = { sentence: text, translationVi: settings.showTranslation && translation || undefined };
  const aligned = words.every((word, i) => word.charStart >= (words[i - 1]?.charEnd ?? 0)
    && text.slice(word.charStart, word.charEnd) === word.surfaceText);
  return <div className="transcript-line">
    <p lang="en" data-lookup="sentence" data-translation={context.translationVi}>
      {words.map((word, i) => {
        const previous = words[i - 1];
        const seek = settings.tapWordAction === 'seek';
        const overlaps = (span: { tokenStart: number; tokenEnd: number }) =>
          span.tokenStart < word.tokenEnd && word.tokenStart < span.tokenEnd;
        const kind = settings.showNotes && (vocabulary.some(overlaps) ? 'vocabulary' : grammar.some(overlaps) && 'grammar');
        return <Fragment key={word.position}>
          {aligned ? text.slice(previous?.charEnd ?? 0, word.charStart) : i > 0 && ' '}
          <button type="button" data-kind={kind || undefined} aria-current={current === word || undefined}
            className={settings.thoughtGroups && previous && thoughtGroups.some(g => g.tokenEnd === previous.tokenEnd) ? 'thought-break' : undefined}
            title={t(seek ? 'transcript.seek' : 'transcript.lookup', { word: word.surfaceText })}
            onClick={event => {
              if (event.detail && window.getSelection()?.toString()) return;
              if (seek) onSeek(sentence, timed(word) ? word.startMs : undefined);
              else lookup({ term: word.surfaceText, context });
            }}>{word.surfaceText}</button>
        </Fragment>;
      })}
      {aligned && text.slice(words.at(-1)?.charEnd ?? 0)}
    </p>
    {!caption && settings.showIpa && ipa && <p title={sentence.ipaAccent ?? undefined}>{ipa}</p>}
    {context.translationVi && <p lang="vi">{translation}</p>}
    {!caption && settings.showNotes && (vocabulary.length + grammar.length + notes.length > 0) &&
      <details>
        <summary>{t('transcript.notes')}</summary>
        {(['vocabulary', 'grammar'] as const).map(kind => sentence[kind].length > 0 && <div key={kind}>
          <strong>{t(`transcript.${kind}`)}</strong>
          {sentence[kind].map((entry, i) => <p key={i}>
            <button type="button" onClick={() => lookup({ term: entry.surface, headwordId: entry.headwordId ?? undefined, context })}>
              {entry.surface}
            </button> {entry.label} · {entry.explanation}
          </p>)}
        </div>)}
        {notes.map((note, i) => <p key={i}>{note.text}</p>)}
      </details>}
  </div>;
});

export function Caption(props: Props) {
  const { settings, sentences, activeId, onSeek } = props;
  if (settings.listen || !settings.videoSubtitleOverlay) return null;
  const sentence = sentences.find(s => s.id === activeId);
  return sentence ? <div className="studio-caption">
    <Line caption sentence={sentence} current={cursor(sentence, props)} settings={settings} onSeek={onSeek} />
  </div> : null;
}

function label(sentence: LessonSentence) {
  const start = sentence.audioStartMs ?? sentence.words.find(timed)?.startMs;
  return start == null ? '#' + sentence.position : timestamp(start);
}

const Row = memo(function Row({ active, selected, pinned, toggle, ...line }: LineProps & {
  active: boolean;
  selected: boolean;
  pinned: boolean;
  toggle: (id: string) => void;
}) {
  const { t } = useTranslation();
  const time = label(line.sentence);
  return <li aria-current={active || undefined} data-selected={selected || undefined}>
    <button type="button" aria-label={t('transcript.play', { time })} onClick={() => line.onSeek(line.sentence)}>{time}</button>
    <Line {...line} />
    <button type="button" aria-label={t('transcript.pin', { time })} aria-pressed={pinned}
      onClick={() => toggle(line.sentence.id)}><RiPushpinLine size={17} /></button>
  </li>;
});

export function Transcript(props: Props) {
  const { t } = useTranslation();
  const { sentences, settings, activeId, selectedId, onSeek } = props;
  const [query, search] = useState('');
  const [follow, setFollow] = useState(true);
  const [pins, setPins] = useState<string[]>([]);
  const list = useRef<HTMLOListElement>(null);
  const toggle = useCallback((id: string) => setPins(old => old.includes(id) ? old.filter(key => key !== id) : [...old, id]), []);
  const term = query.toLowerCase().trim();
  const matches = useMemo(() => !term ? sentences : sentences.filter(s => s.text.toLowerCase().includes(term)
    || (settings.showTranslation && s.translation?.toLowerCase().includes(term))), [sentences, term, settings.showTranslation]);
  const following = follow && !term;
  useEffect(() => {
    const container = list.current;
    const row = container?.querySelector<HTMLElement>('li[aria-current="true"]');
    if (following && container && row) container.scrollTop = row.offsetTop - container.clientHeight / 3;
  }, [following, activeId, settings.listen]);

  const current = cursor(sentences.find(s => s.id === activeId), props);
  const rows = useMemo(() => settings.listen ? null : matches.map(sentence => <Row key={sentence.id} sentence={sentence} settings={settings} onSeek={onSeek}
        current={sentence.id === activeId ? current : undefined} active={sentence.id === activeId}
        selected={sentence.id === selectedId} pinned={pins.includes(sentence.id)} toggle={toggle} />),
    [settings, matches, onSeek, activeId, current, selectedId, pins, toggle]);
  if (settings.listen) return <p className="studio-listening">{t('transcript.listen')}</p>;
  return <div className="studio-transcript">
    <div className="transcript-tools">
      <label><RiSearchLine size={17} />
        <input type="search" aria-label={t('transcript.search')} placeholder={t('transcript.search')}
          value={query} onChange={event => search(event.target.value)} />
      </label>
      <button type="button" aria-pressed={following} onClick={() => { search(''); setFollow(!following); }}>
        <RiFocus3Line size={17} />{t(following ? 'transcript.follow' : 'transcript.resume')}
      </button>
    </div>
    {pins.length > 0 && <nav aria-label={t('transcript.pinned')}>
      {sentences.filter(s => pins.includes(s.id)).map(s =>
        <button key={s.id} type="button" onClick={() => { search(''); setFollow(true); onSeek(s); }}>
          <RiPushpinLine size={14} />{label(s)}
        </button>)}
    </nav>}
    <ol ref={list} onWheel={() => setFollow(false)} onTouchMove={() => setFollow(false)}
      onKeyDown={event => { if (['PageDown', 'PageUp', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(event.key)) setFollow(false); }}>
      {rows}
    </ol>
    {!matches.length && <p role="status">{t('transcript.empty')}</p>}
  </div>;
}
