import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { RequestError } from '@/api/request-error';
import type { ApiClient } from '@/api/client';
import { useLearner } from '@/auth/gate';

type Sense = { meaningVi: string | null; definitionEn: string | null };
type StudyEntry = { id: string; term: string; content: { senses: Sense[] } };
type StudyPack = { id: string; titleEn: string; entryCount: number; unitCount: number; completedEntries: number };
type StudyUnit = { id: string; position: number; title: string; entryCount: number; completedEntries: number };
type StudyPackDetail = { pack: StudyPack; units: StudyUnit[] };
type StudyUnitDetail = StudyUnit & { entries: StudyEntry[] };
type Flashcard = StudyEntry & { entryId: string; reviewCount: number; nextReviewAt: string | null };
type Deck = { packId: string; unitId: string | null; scope: 'DUE_AND_NEW' | 'ALL'; counts: Record<string, number>; items: Flashcard[] };
type Rating = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY';
const ratings: Rating[] = ['AGAIN', 'HARD', 'GOOD', 'EASY'];

function LoadState({ label }: { label: string }) { return <main className="p-6" role="status">{label}</main>; }

export function Component() {
  const { api } = useLearner();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const packId = params.get('pack');
  const unitId = params.get('unit');
  const review = params.get('review') === '1';
  const scope: Deck['scope'] = params.get('scope') === 'ALL' ? 'ALL' : 'DUE_AND_NEW';
  const packs = useQuery({
    queryKey: ['vocabulary', 'packs'],
    enabled: !packId,
    queryFn: ({ signal }) => api.request<StudyPack[]>('/api/v1/vocabulary/packs', { signal }),
  });
  const pack = useQuery({
    queryKey: ['vocabulary', 'pack', packId],
    enabled: Boolean(packId && !unitId),
    queryFn: ({ signal }) => api.request<StudyPackDetail>(`/api/v1/vocabulary/packs/${packId}`, { signal }),
  });
  const unit = useQuery({
    queryKey: ['vocabulary', 'unit', unitId],
    enabled: Boolean(unitId && !review),
    queryFn: ({ signal }) => api.request<StudyUnitDetail>(`/api/v1/vocabulary/units/${unitId}`, { signal }),
  });
  const deck = useQuery({
    queryKey: ['vocabulary', 'deck', packId, unitId, scope],
    enabled: review && Boolean(packId || unitId),
    queryFn: ({ signal }) => api.request<Deck>(`/api/v1/vocabulary/flashcards?${unitId ? `unitId=${unitId}` : `packId=${packId}`}&scope=${scope}&limit=30`, { signal }),
  });

  if (review) return <Review deck={deck.data} loading={deck.isPending} error={deck.error} retry={() => void deck.refetch()} api={api} />;
  if (!packId) {
    if (packs.isPending) return <LoadState label={t('vocabularyStudy.loadingPacks')} />;
    if (packs.error) return <RequestError error={packs.error} retry={() => void packs.refetch()} />;
    return <main className="p-6"><h1>{t('vocabularyStudy.packs')}</h1><Link className="underline" to="/vocabulary/practice">{t('vocabularyStudy.practice')}</Link><div className="mt-5 grid gap-4 md:grid-cols-2">
      {packs.data?.length ? packs.data.map(item => <button className="rounded-xl border border-border bg-surface p-5 text-left" key={item.id} onClick={() => navigate(`?pack=${item.id}`)}><h2>{item.titleEn}</h2><p className="text-muted">{item.entryCount} {t('vocabularyStudy.entries')} · {item.unitCount} {t('vocabularyStudy.units')}</p></button>) : <p role="status">{t('vocabularyStudy.empty')}</p>}
    </div></main>;
  }
  if (!unitId) {
    if (pack.isPending) return <LoadState label={t('vocabularyStudy.loading')} />;
    if (pack.error) return <RequestError error={pack.error} retry={() => void pack.refetch()} />;
    return <main className="p-6"><Link to="/vocabulary">← {t('vocabularyStudy.back')}</Link><h1 className="mt-4">{pack.data?.pack.titleEn}</h1><div className="mt-5 grid gap-3">
      {pack.data?.units.map(item => <button className="rounded-xl border border-border bg-surface p-4 text-left" key={item.id} onClick={() => navigate(`?unit=${item.id}&pack=${packId}`)}><strong>{t('vocabularyStudy.unit', { position: item.position, title: item.title })}</strong><p className="text-muted">{item.completedEntries}/{item.entryCount} {t('vocabularyStudy.completed')}</p></button>)}
    </div></main>;
  }
  if (unit.isPending) return <LoadState label={t('vocabularyStudy.loading')} />;
  if (unit.error) return <RequestError error={unit.error} retry={() => void unit.refetch()} />;
  return <main className="p-6"><Link to={`?pack=${packId}`}>← {t('vocabularyStudy.back')}</Link><h1 className="mt-4">{unit.data?.title}</h1>
    <Link className="inline-block min-h-11 underline" to={'/vocabulary/practice?unit=' + unitId}>{t('vocabularyStudy.practice')}</Link>
    <label className="mt-4 block font-semibold">{t('vocabularyStudy.scope')}<select className="mt-2 block min-h-11 rounded-xl border border-input bg-surface px-3" value={scope} onChange={event => navigate(`?unit=${unitId}&pack=${packId}&review=1&scope=${event.target.value}`)}><option value="DUE_AND_NEW">{t('vocabularyStudy.dueAndNew')}</option><option value="ALL">{t('vocabularyStudy.all')}</option></select></label>
    <Button className="mt-4" onClick={() => navigate(`?unit=${unitId}&pack=${packId}&review=1&scope=${scope}`)}>{t('vocabularyStudy.study')}</Button>
    <div className="mt-6 grid gap-3">{unit.data?.entries.map(item => <article className="rounded-xl border border-border bg-surface p-4" key={item.id}><h2>{item.term}</h2><p>{item.content.senses?.[0]?.meaningVi || item.content.senses?.[0]?.definitionEn}</p></article>)}</div>
  </main>;
}

function Review({ deck, loading, error, retry, api }: { deck?: Deck; loading: boolean; error: unknown; retry: () => void; api: ApiClient }) {
  const { t, i18n } = useTranslation();
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [last, setLast] = useState<{ entryId: string; rating: Rating }>();
  const mutation = useMutation({
    mutationFn: ({ entryId, rating }: { entryId: string; rating: Rating }) => api.request(`/api/v1/vocabulary/entries/${entryId}/flashcard-review`, {
      method: 'POST', body: JSON.stringify({ rating, expectedReviewCount: deck?.items[index].reviewCount }), idempotencyKey: crypto.randomUUID(),
    }),
    onSuccess: () => { setLast(undefined); if (index + 1 >= (deck?.items.length ?? 0)) setIndex(deck?.items.length ?? 0); else { setIndex(value => value + 1); setFlipped(false); } },
  });
  useEffect(() => {
    if (!deck || index >= deck.items.length) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space') { event.preventDefault(); setFlipped(value => !value); }
      if (flipped && /^Digit[1-4]$/.test(event.code)) mutation.mutate({ entryId: deck.items[index].entryId, rating: ratings[Number(event.code.slice(-1)) - 1] });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deck, flipped, index, mutation]);
  if (loading) return <LoadState label={t('vocabularyStudy.loading')} />;
  if (error) return <RequestError error={error} retry={retry} />;
  if (!deck?.items.length || index >= deck.items.length) return <main className="p-6"><h1>{t('vocabularyStudy.complete')}</h1><Link to="/vocabulary">{t('vocabularyStudy.back')}</Link></main>;
  const card = deck.items[index];
  const rate = (rating: Rating) => { setLast({ entryId: card.entryId, rating }); mutation.mutate({ entryId: card.entryId, rating }); };
  const meaning = (sense: Sense) => i18n.language.startsWith('vi') ? sense.meaningVi || sense.definitionEn : sense.definitionEn || sense.meaningVi;
  return <main className="mx-auto max-w-2xl p-6"><p role="status">{index + 1}/{deck.items.length}</p><button className="mt-6 min-h-64 w-full rounded-2xl border border-border bg-surface p-8 text-center" onClick={() => setFlipped(value => !value)} aria-label={flipped ? t('vocabularyStudy.hideAnswer') : t('vocabularyStudy.showAnswer')}><h1>{card.term}</h1>{flipped && <div className="mt-6 text-lg">{card.content.senses?.map((sense, item) => <p key={item}>{meaning(sense)}</p>)}</div>}</button>{flipped && <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">{ratings.map(rating => <Button key={rating} disabled={mutation.isPending} onClick={() => rate(rating)}>{t(`vocabularyStudy.ratings.${rating}`)}</Button>)}</div>}{mutation.error && <RequestError error={mutation.error} retry={() => last && mutation.mutate(last)} />}<p className="mt-4 text-center text-muted">{t('vocabularyStudy.keyboardHint')}</p></main>;
}

export function Practice(){
 const {api}=useLearner(); const {t}=useTranslation(); const [params]=useSearchParams(); const unitId=params.get('unit'); const packId=params.get('pack'); const [session,setSession]=useState<any>(); const [answer,setAnswer]=useState(''); const [result,setResult]=useState<any>();
 async function start(){const path=unitId?`/api/v1/vocabulary/units/${unitId}/sessions`:`/api/v1/vocabulary/packs/${packId}/sessions`; const data=await api.request<any>(path,{method:'POST',body:JSON.stringify({mode:'GUESS_WORD',limit:10}),idempotencyKey:crypto.randomUUID()});setSession(data)}
 async function check(){if(!session) return; const q=session.questions?.[0]; const data=await api.request<any>(`/api/v1/vocabulary/sessions/${session.id}/questions/${q.id}/check`,{method:'POST',body:JSON.stringify({revision:session.revision,answer,giveUp:false}),idempotencyKey:crypto.randomUUID()});setResult(data)}
 if(!session)return <main className="p-6"><h1>{t('vocabularyStudy.practice')}</h1><Button onClick={()=>void start()}>{t('vocabularyStudy.start')}</Button></main>;
 const q=session.questions?.[0]; return <main className="p-6 max-w-xl"><h1>{q?.prompt||q?.term}</h1><input aria-label={t('vocabularyStudy.answer')} value={answer} onChange={e=>setAnswer(e.target.value)} onKeyDown={e=>e.key==='Enter'&&void check()} /><Button onClick={()=>void check()}>{t('vocabularyStudy.check')}</Button>{result&&<p role="status">{result.correct? t('vocabularyStudy.correct'):t('vocabularyStudy.tryAgain')}</p>}</main>
}
