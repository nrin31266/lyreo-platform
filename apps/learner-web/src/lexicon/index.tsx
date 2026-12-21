import { NoteLink } from '@/notebook/source';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { targetFrom, entryUrl } from './model';
import { Search } from './search';

export function Component() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { key, state } = useLocation();
  const [terms, setTerms] = useState(new Map<string,string>());
  const target = targetFrom(params);
  return <>
    <title>{t('dictionary.title') + ' · Lyreo'}</title>
    <header className="page-heading">
      <h1>{t('dictionary.title')}</h1>
      <p>{t('dictionary.hint')}</p>
      {(target?.entryId || target?.headwordId) && <NoteLink source={entryUrl(target)} />}
    </header>
    {!target && <p role="alert" className="mb-4 text-danger">{t('dictionary.linkError')}</p>}
    <Search key={key} initialTerm={terms.get(state?.lookup) ?? params.get('q') ?? params.get('surface') ?? ''} target={target ?? {}}
      onOpen={next => {
        const lookup = crypto.randomUUID();
        setTerms(previous => new Map([...previous].slice(-7)).set(lookup, next.term ?? ''));
        void navigate(entryUrl(next), { state: { lookup } });
      }} />
  </>;
}
