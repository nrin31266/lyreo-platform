import type { LexiconEntry, LexiconSense, ReadingMode } from './types';

export type DictionaryTarget = {
  entryId?: string;
  headwordId?: string;
  senseId?: string;
  mode?: ReadingMode;
};

export type Lookup = DictionaryTarget & {
  term?: string;
  context?: { sentence: string; translationVi?: string };
};

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export function targetFrom(params: URLSearchParams): DictionaryTarget | null {
  const target: DictionaryTarget = {};
  for (const key of ['entryId', 'headwordId', 'senseId'] as const) {
    const values = params.getAll(key);
    if (values.length > 1 || (values.length && !uuid.test(values[0]))) return null;
    if (values.length) target[key] = values[0].toLowerCase();
  }
  const mode = params.get('mode');
  if (params.getAll('mode').length > 1 || (mode != null && mode !== 'en-vi' && mode !== 'en-en')) return null;
  if (mode === 'en-vi' || mode === 'en-en') target.mode = mode;
  if (target.entryId && target.headwordId) return null;
  return target.senseId && !target.entryId && !target.headwordId ? null : target;
}

export function entryUrl({ entryId, headwordId, senseId, mode }: DictionaryTarget) {
  const params = new URLSearchParams();
  if (entryId) params.set('entryId', entryId);
  else if (headwordId) params.set('headwordId', headwordId);
  if (senseId) params.set('senseId', senseId);
  if (mode) params.set('mode', mode);
  return '/dictionary' + (params.size ? '?' + params : '');
}

export function recentQueries(terms: string[], value: string) {
  const term = value.trim();
  if (!term || term.length > 120) return terms;
  return [term, ...terms.filter(other => other.toLowerCase() !== term.toLowerCase())].slice(0, 8);
}

export function definition(sense: LexiconSense, mode: ReadingMode) {
  return (mode === 'en-vi' ? sense.translationVi : sense.definitionEn)?.trim();
}

export function reading(entry: LexiconEntry, target: DictionaryTarget, language: string) {
  const modes = entry.readingModes.filter(mode => entry.senses.some(s => definition(s, mode)));
  const requested = entry.senses.find(s => s.id === target.senseId);
  const possible = requested ? modes.filter(mode => definition(requested, mode)) : modes;
  const preferred = target.mode ?? (language.startsWith('vi') ? 'en-vi' : 'en-en');
  return { modes, initial: possible.includes(preferred) ? preferred : possible[0] ?? modes[0] ?? preferred };
}

// A selection must stay inside a single explicitly released piece of English text.
export function selectedText(selection: Selection | null): (Lookup & { anchor: HTMLElement }) | null {
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
  const root = selection.getRangeAt(0).commonAncestorContainer;
  const element = root instanceof Element ? root : root.parentElement;
  const anchor = element?.closest<HTMLElement>('[data-lookup]');
  if (!anchor?.isConnected || anchor.closest('[hidden],[inert],[aria-hidden="true"],[contenteditable],dialog,[role=dialog],[role=textbox],input,textarea,select')
    || anchor.querySelector('[data-lookup],[contenteditable],dialog,[role=dialog],[role=textbox],[hidden],[inert],[aria-hidden="true"],input,textarea,select')) return null;
  const term = selection.toString().trim();
  if (!term || term.length > 120 || !/[a-z]/i.test(term)) return null;
  const sentence = anchor.dataset.lookup === 'sentence' ? anchor.textContent?.trim() : undefined;
  return { term, anchor, context: sentence ? { sentence, translationVi: anchor.dataset.translation } : undefined };
}
