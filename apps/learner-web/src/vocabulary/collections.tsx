import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLearner } from '@/auth/gate';
import { addCollectionItems, createCollection, deleteCollection, listCollectionItems, listCollections, listDue, removeCollectionItem, reviewDue, type CollectionItem, type VocabularyCollection } from './collections-api';

function csvCell(value: string) {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
function downloadCsv(items: CollectionItem[]) {
  const header = 'cardId,term,partOfSpeech,meaningVi,definitionEn,contextSentence';
  const rows = items.map(item => [item.id, item.term, item.partOfSpeech, item.meaningVi ?? '', item.definitionEn ?? '', item.contextSentence ?? ''].map(csvCell).join(','));
  const url = URL.createObjectURL(new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'lyreo-vocabulary.csv'; anchor.click(); URL.revokeObjectURL(url);
}
function parseCardIds(csv: string) {
  const [header, ...rows] = csv.split(/\r?\n/).filter(Boolean);
  const cardIndex = header.split(',').findIndex(value => value.trim() === 'cardId');
  if (cardIndex < 0) return [];
  return [...new Set(rows.map(row => row.split(',')[cardIndex]?.trim()).filter(value => /^[0-9a-f-]{36}$/i.test(value ?? '')))].slice(0, 100);
}

export function Component() {
  const { api } = useLearner();
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const activeId = params.get('collection');
  const dueOnly = params.get('due') === '1';
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const [importCount, setImportCount] = useState<number | null>(null);
  const collections = useQuery({ queryKey: ['vocabulary', 'collections'], queryFn: ({ signal }) => listCollections(api, signal) });
  const active = collections.data?.find(item => item.id === activeId) ?? collections.data?.[0];
  const items = useQuery({ queryKey: ['vocabulary', 'collection', active?.id, query], enabled: Boolean(active), queryFn: ({ signal }) => listCollectionItems(api, active!.id, query, signal) });
  const due = useQuery({ queryKey: ['vocabulary', 'due', active?.id], enabled: Boolean(active && dueOnly), queryFn: ({ signal }) => listDue(api, active!.id, signal) });
  const create = useMutation({ mutationFn: () => createCollection(api, { name: name.trim(), coverPreset: 'BLUE_BOOK' }), onSuccess: value => { setName(''); void client.invalidateQueries({ queryKey: ['vocabulary', 'collections'] }); navigate(`?collection=${value.id}`); } });
  const remove = useMutation({ mutationFn: (cardId: string) => removeCollectionItem(api, active!.id, cardId), onSuccess: () => void client.invalidateQueries({ queryKey: ['vocabulary', 'collection', active?.id] }) });
  const add = useMutation({ mutationFn: (cardIds: string[]) => addCollectionItems(api, active!.id, cardIds), onSuccess: (_, cardIds) => { setImportCount(cardIds.length); void client.invalidateQueries({ queryKey: ['vocabulary', 'collections'] }); void client.invalidateQueries({ queryKey: ['vocabulary', 'collection', active?.id] }); } });
  const review = useMutation({ mutationFn: ({ card, rating }: { card: CollectionItem; rating: 'AGAIN' | 'HARD' | 'GOOD' | 'EASY' }) => reviewDue(api, card.id, rating, card.reviewCount ?? 0), onSuccess: () => void client.invalidateQueries({ queryKey: ['vocabulary', 'due', active?.id] }) });
  const removeCollection = useMutation({ mutationFn: (collection: VocabularyCollection) => deleteCollection(api, collection.id), onSuccess: () => { void client.invalidateQueries({ queryKey: ['vocabulary', 'collections'] }); navigate('/vocabulary/collections'); } });

  if (collections.isPending) return <main className="p-6" role="status">{t('vocabularyCollections.loading')}</main>;
  if (collections.error) return <RequestError error={collections.error} retry={() => void collections.refetch()} />;
  return <main className="mx-auto grid max-w-6xl gap-6 p-6 lg:grid-cols-[18rem_1fr]">
    <section aria-labelledby="collections-title" className="space-y-4">
      <div className="flex items-center justify-between"><h1 id="collections-title">{t('vocabularyCollections.title')}</h1><Link className="text-sm underline" to="/vocabulary">{t('vocabularyStudy.back')}</Link></div>
      <form className="flex gap-2" onSubmit={event => { event.preventDefault(); if (name.trim()) create.mutate(); }}><Input aria-label={t('vocabularyCollections.name')} value={name} onChange={event => setName(event.target.value)} placeholder={t('vocabularyCollections.name')} /><Button type="submit" disabled={!name.trim() || create.isPending}>+</Button></form>
      <div className="grid gap-2">{collections.data?.map(collection => <button key={collection.id} className={`rounded-xl border p-4 text-left ${collection.id === active?.id ? 'border-primary bg-primary/10' : 'border-border bg-surface'}`} onClick={() => navigate(`?collection=${collection.id}`)}><strong>{collection.name}</strong><p className="text-sm text-muted">{collection.itemCount} {t('vocabularyStudy.entries')} · {collection.dueCount} {t('vocabularyCollections.due')}</p></button>)}</div>
    </section>
    <section aria-labelledby="collection-items-title" className="space-y-4">
      {!active ? <p role="status">{t('vocabularyCollections.empty')}</p> : <><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 id="collection-items-title">{active.name}</h2><p className="text-muted">{active.itemCount} {t('vocabularyStudy.entries')}</p></div><div className="flex flex-wrap gap-2"><Link className="inline-flex min-h-11 items-center rounded-xl border px-3 underline" to={`?collection=${active.id}&due=1`}>{t('vocabularyCollections.reviewDue')}</Link>{!active.isDefault && <Button variant="destructive" onClick={() => removeCollection.mutate(active)}>{t('vocabularyCollections.delete')}</Button>}</div></div>{dueOnly ? <>{due.isPending ? <p role="status">{t('vocabularyCollections.loading')}</p> : due.error ? <RequestError error={due.error} retry={() => void due.refetch()} /> : due.data?.items.length ? <div className="grid gap-3">{due.data.items.map(item => <article key={item.id} className="rounded-xl border border-border bg-surface p-4"><h3>{item.term}</h3><p>{item.meaningVi || item.definitionEn}</p><p className="text-sm text-muted">{item.srsState}</p><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{(['AGAIN', 'HARD', 'GOOD', 'EASY'] as const).map(rating => <Button key={rating} disabled={review.isPending} onClick={() => review.mutate({ card: item, rating })}>{t(`vocabularyStudy.ratings.${rating}`)}</Button>)}</div></article>)}</div> : <p role="status">{t('vocabularyCollections.noDue')}</p>}</> : <><div className="flex flex-wrap gap-2"><Input aria-label={t('vocabularyCollections.search')} value={query} onChange={event => setQuery(event.target.value)} placeholder={t('vocabularyCollections.search')} /><Button variant="outline" onClick={() => downloadCsv(items.data?.items ?? [])}>{t('vocabularyCollections.export')}</Button><Button variant="outline" onClick={() => fileInput.current?.click()}>{t('vocabularyCollections.import')}</Button><input ref={fileInput} className="sr-only" type="file" accept=".csv,text/csv" onChange={event => { const file = event.target.files?.[0]; if (!file) return; void file.text().then(csv => { const ids = parseCardIds(csv); if (ids.length) add.mutate(ids); }); event.target.value = ''; }} /></div>{importCount !== null && <p role="status">{t('vocabularyCollections.imported', { count: importCount })}</p>}{items.isPending ? <p role="status">{t('vocabularyCollections.loading')}</p> : items.error ? <RequestError error={items.error} retry={() => void items.refetch()} /> : items.data?.items.length ? <div className="grid gap-3">{items.data.items.map(item => <article key={item.id} className="rounded-xl border border-border bg-surface p-4"><div className="flex items-start justify-between gap-3"><div><h3>{item.term}</h3><p>{item.meaningVi || item.definitionEn}</p>{item.contextSentence && <p className="mt-2 text-sm text-muted">{item.contextSentence}</p>}</div><Button variant="ghost" onClick={() => remove.mutate(item.id)}>{t('vocabularyCollections.remove')}</Button></div></article>)}</div> : <p role="status">{t('vocabularyCollections.noItems')}</p>}</>}</>}
    </section>
  </main>;
}
