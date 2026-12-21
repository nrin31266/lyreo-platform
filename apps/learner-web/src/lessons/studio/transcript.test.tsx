import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import type { LessonSentence } from '../types';
import { Caption, Transcript } from './transcript';

const lookup = vi.hoisted(() => vi.fn());
vi.mock('@/lexicon/layer', () => ({ useLookup: () => lookup }));
const sentence: LessonSentence = {
  id: 's', position: 1, text: 'Look up!', translation: 'Nhìn lên!', ipa: 'lʊk ʌp',
  audioStartMs: 1000, audioEndMs: 3000, attempted: false, properNounHints: [], wordPool: [],
  words: ['Look', 'up'].map((surfaceText, i) => ({
    surfaceText, position: i, tokenStart: i, tokenEnd: i + 1, charStart: i * 5, charEnd: i ? 7 : 4,
    startMs: 1000 + i * 1000, endMs: 1300 + i * 1000, masked: false,
  })),
  vocabulary: [{ tokenStart: 0, tokenEnd: 2, label: 'verb', surface: 'Look up', explanation: 'Raise your eyes',
    canonicalForm: null, importance: null, headwordId: null }],
  grammar: [], notes: [], thoughtGroups: [{ tokenStart: 0, tokenEnd: 1 }],
};
const settings = { listen: false, autoNext: true, karaokeHighlighting: true, videoSubtitleOverlay: true,
  showTranslation: true, showIpa: true, showNotes: true, thoughtGroups: true, tapWordAction: 'lookup' as const };
const props = { settings, activeId: 's', positionMs: 1000, sentences: [sentence], onSeek: vi.fn() };

beforeEach(async () => { await i18n.changeLanguage('en'); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('clears long gaps, follows reverse seeks and removes captions between sentences', () => {
  const view = render(<Caption {...props} positionMs={2010} />);
  expect(screen.getByText('up')).toHaveAttribute('aria-current', 'true');
  view.rerender(<Caption {...props} positionMs={1560} />);
  expect(view.container.querySelector('[aria-current]')).toBeNull();
  view.rerender(<Caption {...props} />);
  expect(screen.getByText('Look')).toHaveAttribute('aria-current', 'true');
  view.rerender(<Caption {...props} activeId={undefined} />);
  expect(view.container).toBeEmptyDOMElement();
});

it('keeps punctuation, marks phrases and looks up only visible context', async () => {
  const user = userEvent.setup();
  const view = render(<Transcript {...props} settings={{ ...settings, showTranslation: false }} />);
  expect(view.container.querySelector('[data-lookup]')).toHaveTextContent(sentence.text);
  expect(view.container.querySelectorAll('[data-kind=vocabulary]')).toHaveLength(2);
  expect(screen.getByText('up')).toHaveClass('thought-break');
  await user.click(screen.getByText('Look'));
  expect(lookup).toHaveBeenCalledWith({ term: 'Look', context: { sentence: sentence.text } });
  await user.click(screen.getByText('Study notes'));
  await user.click(screen.getByText('Look up'));
  expect(lookup).toHaveBeenLastCalledWith(expect.objectContaining({ term: 'Look up' }));
});

it('seeks to word time and falls back to sentence when timing is absent', async () => {
  const user = userEvent.setup();
  const seek = { ...settings, tapWordAction: 'seek' as const };
  const view = render(<Transcript {...props} settings={seek} />);
  await user.click(screen.getByText('up'));
  expect(props.onSeek).toHaveBeenCalledWith(sentence, 2000);
  const missing = { ...sentence, words: sentence.words.map(w => ({ ...w, startMs: 0, endMs: 0 })) };
  view.rerender(<Transcript {...props} sentences={[missing]} settings={seek} />);
  expect(screen.getByText('Look')).toHaveAttribute('aria-current');
  await user.click(screen.getByText('up'));
  expect(props.onSeek).toHaveBeenLastCalledWith(missing, undefined);
});

it('returns to a pin after searching, resumes follow and hides content in Listen', async () => {
  const user = userEvent.setup();
  const view = render(<Transcript {...props} />);
  await user.click(screen.getByLabelText('Pin 0:01'));
  await user.type(screen.getByRole('searchbox'), 'absent');
  expect(screen.getByRole('status')).toBeVisible();
  await user.click(screen.getByText('0:01'));
  expect(props.onSeek).toHaveBeenCalledWith(sentence);
  fireEvent.wheel(screen.getByRole('list'));
  await user.click(screen.getByText('Resume follow'));
  expect(screen.getByText('Follow')).toHaveAttribute('aria-pressed', 'true');
  const listen = { ...settings, listen: true };
  view.rerender(<><Transcript {...props} settings={listen} /><Caption {...props} settings={listen} /></>);
  expect(view.container.textContent).toBe('Transcript hidden while listening');
});
