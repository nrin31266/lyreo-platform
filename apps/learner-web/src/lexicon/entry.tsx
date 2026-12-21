import { RiLink } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useLearner } from '@/auth/gate';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';
import { SaveSense, SavedSenses } from '@/vocabulary';
import { definition, entryUrl, reading, type Lookup } from './model';
import { Pronunciations } from './pronunciation';
import type { LexiconEntry, LexiconSense, ReadingMode } from './types';

export function Entry({ target }: { target: Lookup }) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const path = '/api/v1/lexicon/' + (target.entryId ?? 'by-headword/' + target.headwordId);
  const query = useQuery({
    queryKey: ['learner', me.id, 'lexicon', path],
    queryFn: ({ signal }) => api.request<LexiconEntry>(path, { signal }),
  });
  if (query.isError) return <RequestError error={query.error} retry={() => void query.refetch()} />;
  if (query.isPending) return <p role="status">{t('dictionary.entry')}</p>;
  return <Details entry={query.data} target={target} />;
}

export function Sources({ data }: { data: Pick<LexiconEntry, 'sourceMetadataJson' | 'licenseText'> }) {
  const { t } = useTranslation();
  let info: [string, unknown][] = [];
  try {
    if (data.sourceMetadataJson) {
      const obj = JSON.parse(data.sourceMetadataJson);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) info = Object.entries(obj);
    }
  } catch { /* Preserve the licence when the source metadata is malformed. */ }
  return <details className="text-sm">
    <summary>{t('dictionary.source')}</summary>
    {info?.length ? <dl>{info.map(([name, value]) => <div key={name}>
      <dt className="font-semibold">{name.replaceAll('_', ' ')}</dt>
      <dd className="whitespace-pre-wrap">{typeof value === 'string' ? value : JSON.stringify(value, null, 2)}</dd>
    </div>)}</dl> : <p>{t('dictionary.missingSource')}</p>}
    <p className="mt-2 whitespace-pre-wrap">{data.licenseText || t('dictionary.missingLicense')}</p>
  </details>;
}

function Examples({ sense, mode }: { sense: LexiconSense; mode: ReadingMode }) {
  const { t } = useTranslation();
  const examples = sense.examples.flatMap(({ text, translation }, i) => {
    if (typeof text !== 'string' || !text.trim()) return [];
    const vi = mode === 'en-vi' && typeof translation === 'string' ? translation : undefined;
    return <blockquote key={i} className="my-2 border-l-2 border-primary pl-3 text-sm">
      <p lang="en" data-lookup="sentence" data-translation={vi} tabIndex={-1}>{text}</p>
      {vi && <p className="mt-1 text-muted" lang="vi">{vi}</p>}
    </blockquote>;
  });
  return <>{examples.slice(0, 2)}
    {examples.length > 2 && <details><summary>{t('dictionary.examples', { count: examples.length - 2 })}</summary>
      {examples.slice(2)}</details>}</>;
}

function Details({ entry, target }: { entry: LexiconEntry; target: Lookup }) {
  const { t, i18n } = useTranslation();
  const { modes, initial } = reading(entry, target, i18n.language);
  const [choice, setChoice] = useState<ReadingMode>();
  const mode = choice && modes.includes(choice) ? choice : initial;
  const [pair, compare] = useState<string[]>([]);
  const selected = pair.flatMap(id => entry.senses.filter(s => s.id === id));
  const heading = useRef<HTMLHeadingElement>(null);
  const highlight = useRef<HTMLElement>(null);
  const comparison = useRef<HTMLDivElement>(null);
  const missing = target.senseId && !entry.senses.some(s => s.id === target.senseId);
  useEffect(() => {
    (highlight.current ?? heading.current)?.focus();
  }, []);
  useEffect(() => {
    if (pair.length === 2) comparison.current?.focus();
  }, [pair]);

  return <section className="lex-entry space-y-5">
    <header className="flex flex-wrap items-baseline gap-3">
      <h2 ref={heading} tabIndex={-1} lang="en" className="text-3xl font-bold tracking-tight">{entry.canonicalForm}</h2>
      <span className="text-muted">{t(`dictionary.type.${entry.type}`)}</span>
    </header>
    {missing && <p role="alert" className="text-danger">{t('dictionary.linkError')}</p>}
    <Pronunciations entry={entry} />
    <div role="group" className="flex flex-wrap gap-2" aria-label={t('dictionary.reading')}>
      {(['en-vi','en-en'] as const).map(option => <Button key={option}
        variant={option === mode ? 'default' : 'outline'} aria-pressed={option === mode}
        disabled={!modes.includes(option)} onClick={() => { setChoice(option); compare([]); }}>
        {option === 'en-vi' ? 'EN–VI' : 'EN–EN'}
      </Button>)}
    </div>
    {!modes.includes('en-vi') && <p className="text-muted">{t('dictionary.missingVi')}</p>}
    {!modes.includes('en-en') && <p className="text-muted">{t('dictionary.missingEn')}</p>}
    {!modes.length && <p>{t('dictionary.noSenses')}</p>}
    {target.context && <div className="rounded-xl bg-accent p-3 text-accent-foreground">
      <strong>{t('dictionary.context')}</strong><p lang="en">{target.context.sentence}</p>
    </div>}
    <SavedSenses entry={entry}>
      {!!selected.length && <div className="rounded-xl bg-accent p-4 text-accent-foreground" tabIndex={-1} ref={comparison}>
        <div className="mb-2 flex flex-wrap items-center justify-between">
          <h3 className="font-bold">{t('dictionary.pair')}</h3>
          <Button variant="outline" className="text-foreground" onClick={() => compare([])}>{t('dictionary.reset')}</Button>
        </div>
        {selected.length < 2 && <p role="status">{t('dictionary.pick')}</p>}
        <div className="lex-compare">
          {selected.map(s => <div key={s.id}><p>{s.partOfSpeech}</p><strong>{definition(s, mode)}</strong>
            <Examples sense={s} mode={mode} />
          </div>)}
        </div>
      </div>}
      {entry.items.map(item => {
        const senses = entry.senses.filter(s => s.itemId === item.id && definition(s, mode));
        if (!senses.length) return null;
        return <section key={item.id}>
          <h3 className="font-semibold text-primary">{item.posTitle || item.partOfSpeech}</h3>
          {(item.etymologyText || item.etymologyNumber != null) && <details className="text-sm text-muted">
            <summary>{t('dictionary.etymology')} {item.etymologyNumber}</summary>
            <p>{item.etymologyText}</p>
          </details>}
          {senses.map((sense, index) => {
            const active = target.senseId === sense.id;
            const picked = pair.includes(sense.id);
            const source = sense.sourceContext?.source;
            return <article key={sense.id} ref={active ? highlight : undefined} tabIndex={-1}
              className={'my-3 space-y-2 rounded-xl border bg-surface p-4 ' + (active || picked ? 'border-primary' : 'border-border')}>
              <p className="font-semibold"><span className="mr-2 text-primary">{index + 1}.</span>
                <span lang={mode === 'en-en' ? 'en' : 'vi'} data-lookup={mode === 'en-en' ? 'definition' : undefined}
                  tabIndex={-1}>{definition(sense, mode)}</span>
              </p>
              <p className="text-sm text-muted">{[sense.matchedQualifier, ...sense.tags, typeof source === 'string' && source].filter(Boolean).join(' · ')}</p>
              <Examples sense={sense} mode={mode} />
              {sense.translationStatus === 'VERIFIED' && mode === 'en-vi' &&
                <p className="text-sm text-success">{t('dictionary.verified')}</p>}
              <div className="flex flex-wrap items-start gap-2">
                <SaveSense entry={entry} sense={sense} context={target.context} />
                {entry.senses.length > 1 && <Button variant={picked ? 'secondary' : 'ghost'} aria-pressed={picked}
                  disabled={!picked && pair.length === 2} onClick={() => compare(picked ?
                    pair.filter(id => id !== sense.id) : [...pair, sense.id])}>{t('dictionary.compare')}</Button>}
                <Button asChild size="icon" variant="ghost">
                  <Link to={entryUrl({ entryId: entry.id, senseId: sense.id, mode })} aria-label={t('dictionary.link')} title={t('dictionary.link')}>
                    <RiLink aria-hidden />
                  </Link>
                </Button>
              </div>
            </article>;
          })}
        </section>;
      })}
    </SavedSenses>
    {entry.forms.length > 0 && <details>
      <summary>{t('dictionary.forms')} ({entry.forms.length})</summary>
      <ul>{entry.forms.map(form => <li key={form.id}><strong lang="en">{form.form}</strong> {form.tags.join(' · ')}</li>)}</ul>
    </details>}
    <Sources data={entry} />
  </section>;
}
