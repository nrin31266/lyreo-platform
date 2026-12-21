import { RiArrowRightLine, RiKeyboardLine, RiSearchLine } from '@remixicon/react';
import { Fragment, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import './shortcuts.css';

const groups = [
  { title: 'navigation', rows: [
    ['open', ['Ctrl+K', 'Cmd+K']],
    ['help', ['?']],
    ['focus', ['Alt+Shift+F']],
    ['lookup', ['Alt+Shift+D']],
    ['escape', ['Escape']],
    ['tab', ['Tab', 'Shift+Tab']],
  ] },
  { title: 'commands', rows: [
    ['move', ['↑', '↓']],
    ['select', ['Enter']],
  ] },
  { title: 'layout', rows: [
    ['adjust', ['←', '→']],
    ['limits', ['Home', 'End']],
    ['reset', []],
  ] },
] as const;
const total = groups.reduce((count, group) => count + group.rows.length, 0);

function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{Mark}/gu, '').replaceAll('đ', 'd')
    .replace(/[+\s]+/g, ' ').trim();
}

export function Shortcuts() {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const arrowNames: Record<string, string> = {
    '↑': t('shortcuts.up'), '↓': t('shortcuts.down'),
    '←': t('shortcuts.left'), '→': t('shortcuts.right'),
  };
  const term = normalize(query);
  const visible = groups.map(group => ({
    title: group.title,
    rows: group.rows.filter(([action, keys]) => {
      const labels = keys.length ? keys.map(key => arrowNames[key] ?? key) : [t('shortcuts.doubleClick')];
      return normalize([t(`shortcuts.${group.title}`), t(`shortcuts.${action}`), ...keys, ...labels].join(' ')).includes(term);
    }),
  }));
  const shown = visible.reduce((count, group) => count + group.rows.length, 0);

  return (
    <div className="shortcut-guide">
      <title>{`${t('shortcuts.title')} · Lyreo`}</title>
      <header className="page-heading">
        <h1>{t('shortcuts.title')}</h1>
        <p>{t('shortcuts.description')}</p>
      </header>
      <div className="shortcut-tools">
        <div className="shortcut-search">
          <RiSearchLine aria-hidden size={19} />
          <Input ref={search} type="search" data-focus-key="shortcuts-search"
            aria-label={t('shortcuts.search')} placeholder={t('shortcuts.placeholder')}
            value={query} onChange={event => setQuery(event.target.value)} />
        </div>
        <span role="status" aria-atomic="true">{t('shortcuts.results', { shown, total })}</span>
      </div>
      {visible.map(({ title, rows }) => rows.length > 0 && (
        <section className="shortcut-group" key={title} aria-labelledby={`shortcuts-${title}`}>
          <h2 id={`shortcuts-${title}`}>{t(`shortcuts.${title}`)}</h2>
          <dl>
            {rows.map(([action, keys]) => (
              <div key={action}>
                <dt>{t(`shortcuts.${action}`)}</dt>
                <dd>
                  {keys.map((chord, index) => (
                    <span className="shortcut-choice" key={chord}>
                      {index > 0 && <span>{t('shortcuts.or')}</span>}
                      <span className="shortcut-chord">
                        {chord.split('+').map((key, position) => (
                          <Fragment key={key}>
                            {position > 0 && <span>+</span>}
                            <kbd>
                              {arrowNames[key] ? <>
                                <span aria-hidden>{key}</span>
                                <span className="sr-only">{arrowNames[key]}</span>
                              </> : key}
                            </kbd>
                          </Fragment>
                        ))}
                      </span>
                    </span>
                  ))}
                  {!keys.length && <span className="shortcut-gesture">{t('shortcuts.doubleClick')}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {!shown && (
        <Empty className="border border-border p-6">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="bg-accent text-accent-foreground"><RiKeyboardLine aria-hidden /></EmptyMedia>
            <EmptyTitle>{t('shortcuts.empty')}</EmptyTitle>
            <EmptyDescription>{t('shortcuts.hint')}</EmptyDescription>
          </EmptyHeader>
          <button type="button" className="shortcut-link" onClick={() => {
            setQuery('');
            search.current?.focus();
          }}>{t('shortcuts.clear')}</button>
        </Empty>
      )}
      <Link to="/settings/display" className="shortcut-link" data-focus-key="shortcuts-appearance">
        {t('shortcuts.appearance')} <RiArrowRightLine aria-hidden size={18} />
      </Link>
    </div>
  );
}
