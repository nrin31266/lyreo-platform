import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RiHeartFill, RiHeartLine, RiVipDiamondLine } from '@remixicon/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useLearner } from '@/auth/gate';
import { HttpError } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cosmeticKey } from '@/personalization/cosmetics';
import chest from '../../../mobile/assets/mascot/reward-peek.webp';
import trial from '../../../mobile/assets/mascot/timer-rush.webp';
import ocean from '../../../mobile/assets/mascot/explorer.webp';
import day from '../../../mobile/assets/mascot/coffee-study.webp';

type Kind = 'THEME' | 'CONSUMABLE' | 'RENTAL';
type Product = { id: string; sku: string; name: string; kind: Kind };
type Item = Product & { priceDiamonds: number; stock: number | null; endsAt: string | null; favorite: boolean };
type Owned = Product & { quantity: number; expiresAt: string | null };
type Receipt = { id: string; itemId: string; purchasedAt: string; quantity: number; unitPrice: number; totalPrice: number; balanceAfter: number };
type Order = { item: Item; key: string; quantity: number };
const path = '/api/v1/gamification/shop';
const pictures = { THEME: ocean, RENTAL: day, CONSUMABLE: trial };
const filters = ['all', 'favorites', 'THEME', 'RENTAL', 'CONSUMABLE'] as const;

export function Component() {
  const { t, i18n } = useTranslation();
  const { api, me } = useLearner();
  const client = useQueryClient();
  const [term, setTerm] = useState('');
  const [filter, setFilter] = useState<typeof filters[number]>('all');
  const [comparison, setComparison] = useState<string[]>([]);
  const [order, setOrder] = useState<Order>();
  const [page, setPage] = useState(0);
  const catalog = useQuery({ queryKey: ['shop', me.id, 'catalog'], queryFn: ({ signal }) => api.request<Item[]>(path, { signal }), staleTime: 0 });
  const inventory = useQuery({ queryKey: ['shop', me.id, 'inventory'], queryFn: ({ signal }) => api.request<Owned[]>(path + '/inventory', { signal }), staleTime: 0 });
  const history = useQuery({ queryKey: ['shop', me.id, 'history', page], queryFn: ({ signal }) => api.request<Receipt[]>(path + '/purchases?page=' + page, { signal }) });
  const wallet = useQuery({ queryKey: ['gamification', 'summary'], queryFn: ({ signal }) => api.request<{ diamondBalance: number }>('/api/v1/gamification/summary', { signal }), staleTime: 0 });
  const refresh = () => client.invalidateQueries({ queryKey: ['shop', me.id] });
  const favorite = useMutation({
    mutationFn: (item: Item) => api.request(path + '/' + item.id + '/favorite?favorite=' + !item.favorite, { method: 'PUT' }),
    onSuccess: refresh,
  });
  const buy = useMutation({
    mutationFn: ({ item, key, quantity }: Order) => api.request<Receipt>(
      path + '/' + item.id + '/purchase?expectedPrice=' + item.priceDiamonds + '&quantity=' + quantity,
      { method: 'POST', idempotencyKey: key }),
    onSuccess: () => setPage(0),
    onSettled: async () => {
      await Promise.all([refresh(), client.invalidateQueries({ queryKey: ['gamification'] }),
        client.invalidateQueries({ queryKey: cosmeticKey(me.id) })]);
    },
  });
  const balance = wallet.data?.diamondBalance;
  const fmt = (date: string) => new Date(date).toLocaleString(i18n.language);
  const title = (item: Product) => item.sku === 'theme-ocean' ? t('shop.ocean')
    : item.sku === 'theme-ocean-day' ? t('shop.day') : item.sku === 'focus-boost' ? t('shop.trial') : item.name;
  const products = catalog.data ?? [];
  const owned = inventory.data ?? [];
  const items = products.filter(item => (filter === 'all' || filter === item.kind || (filter === 'favorites' && item.favorite))
    && title(item).toLocaleLowerCase().includes(term.trim().toLocaleLowerCase()));
  const selected = products.filter(i => comparison.includes(i.id));
  const failed = [catalog, inventory, wallet].find(query => query.isError);
  const changed = buy.error instanceof HttpError && buy.error.status === 409;
  const cost = order && order.quantity * order.item.priceDiamonds;
  const close = () => { if (!buy.isPending) { setOrder(undefined); buy.reset(); } };
  return <div className="space-y-7">
    <title>{t('shop.title')}</title>
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="page-heading"><h1>{t('shop.title')}</h1><p>{t('shop.intro')}</p></div>
      <Link to="/rewards" className="flex items-center gap-3 rounded-2xl bg-accent px-5 py-3 text-accent-foreground">
        <RiVipDiamondLine aria-hidden /><span>{t('shop.balance')}<strong className="block text-2xl">{balance ?? '—'}</strong></span>
      </Link>
    </header>
    <div className="flex flex-wrap gap-3">
      <Input className="min-h-11 min-w-36 flex-1" type="search" aria-label={t('shop.search')} placeholder={t('shop.search')} value={term} onChange={e => setTerm(e.target.value)} />
      <select className="min-h-11 max-w-full rounded-xl border bg-surface px-3" aria-label={t('shop.all')} value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
        {filters.map(f => <option key={f} value={f}>{t(`shop.${f}`)}</option>)}
      </select>
    </div>
    {favorite.isError && <RequestError error={favorite.error} retry={() => favorite.mutate(favorite.variables)} />}
    {failed ? <RequestError error={failed.error!} retry={() => void failed.refetch()} /> :
      catalog.isPending ? <p role="status">{t('shop.loading')}</p> :
      !items.length ? <div className="text-center"><img src={chest} className="mx-auto size-36 object-contain" alt=""/>{t('shop.empty')}</div> :
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(item => {
          const has = item.kind !== 'CONSUMABLE' && owned.some(o => o.id === item.id || (item.kind === 'RENTAL' && o.sku === 'theme-ocean'));
          const Favorite = item.favorite ? RiHeartFill : RiHeartLine;
          return <article key={item.id} className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
            <div className="relative rounded-xl bg-[var(--room-ocean-swatch)]">
              <img src={pictures[item.kind]} alt="" className="mx-auto h-36 object-contain" />
              <Button className="absolute right-2 top-2" size="icon" variant="outline" aria-pressed={item.favorite} aria-label={t('shop.favorite', { name: title(item) })} disabled={favorite.isPending} onClick={() => favorite.mutate(item)}><Favorite aria-hidden /></Button>
            </div>
            <h2 className="flex flex-wrap justify-between gap-2 text-lg font-semibold">{title(item)} <span className="text-primary">{item.priceDiamonds} ♦</span></h2>
            <p className="grow text-sm text-muted">{t(`shop.${item.kind}`)}</p>
            {item.endsAt && <p>{t('shop.until', { date: fmt(item.endsAt) })}</p>}
            {item.stock !== null && <p>{t('shop.stock', { stock: item.stock })}</p>}
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={comparison.includes(item.id)} onChange={e => setComparison(e.target.checked ? [...comparison, item.id] : comparison.filter(id => id !== item.id))} />{t('shop.compare')}</label>
            {has ? <Link className="text-primary underline" to="/personalization">{t('shop.owned')} · {t('shop.use')}</Link>
              : <Button disabled={balance == null || inventory.isPending || item.stock === 0} onClick={() => setOrder({ item, key: crypto.randomUUID(), quantity: 1 })}>{item.stock === 0 ? t('shop.soldOut') : t('shop.preview')}</Button>}
          </article>;
        })}
      </section>}
    {selected.length > 1 && <section className="space-y-3">
      <h2 className="text-xl font-bold">{t('shop.compare')}</h2>
      {selected.map(i => <p key={i.id} className="flex flex-wrap justify-between gap-2 border-b py-2"><strong>{title(i)}</strong> {t(`shop.${i.kind}`)} <span>{i.priceDiamonds} ♦</span></p>)}
      <Button variant="outline" onClick={() => setComparison([])}>{t('shop.clear')}</Button>
    </section>}
    <section className="space-y-3"><h2 className="text-xl font-bold">{t('shop.inventory')}</h2>
      {owned.map(i => <div key={i.id} className="flex flex-wrap justify-between gap-2 rounded-xl border bg-surface p-4"><strong>{title(i)} × {i.quantity}</strong>
        {i.expiresAt && <time>{t('shop.until', { date: fmt(i.expiresAt) })}</time>}<Link to="/personalization" className="text-primary underline">{t('shop.use')}</Link></div>)}
      {inventory.isSuccess && !owned.length && <p>{t('shop.empty')}</p>}
    </section>
    <section className="space-y-3"><h2 className="text-xl font-bold">{t('shop.history')}</h2>
      {history.error && <RequestError error={history.error} retry={() => void history.refetch()} />}
      {history.data?.map(r => {
        const item = [...products, ...owned].find(i => i.id === r.itemId);
        return <details className="wrap-anywhere rounded-xl border p-4" key={r.id}>
          <summary className="cursor-pointer">{fmt(r.purchasedAt)} · {item ? title(item) : r.itemId} · −{r.totalPrice} ♦</summary>
          <p>{r.quantity} × {r.unitPrice} ♦ · {t('shop.after')} {r.balanceAfter} ♦</p><p>{r.id}</p>
        </details>;
      })}
      {history.data?.length === 0 && <p>{t('shop.empty')}</p>}
      {page > 0 && <Button variant="outline" onClick={() => setPage(page - 1)}>{t('shop.newer')}</Button>}
      {history.data?.length === 50 && <Button variant="outline" onClick={() => setPage(page + 1)}>{t('shop.older')}</Button>}
    </section>
    <Dialog open={!!order} onOpenChange={open => { if (!open) close(); }}>
      {order && cost !== undefined && <DialogContent showCloseButton={!buy.isPending}>
        <DialogTitle>{buy.data ? t('shop.receipt') : title(order.item)}</DialogTitle>
        <DialogDescription>{t(`shop.${order.item.kind}`)}</DialogDescription>
        {buy.data ? <p className="wrap-anywhere" role="status">−{buy.data.totalPrice} ♦ · {t('shop.after')} {buy.data.balanceAfter} ♦<br/>{buy.data.id}</p> : <>
          <div className="rounded-xl bg-[var(--room-ocean-swatch)] p-4 text-[var(--room-ocean-text)]"><strong>Lyreo · {t('shop.ocean')}</strong><img className="mx-auto size-28 object-contain" src={pictures[order.item.kind]} alt=""/></div>
          {order.item.kind === 'CONSUMABLE' && <label>{t('shop.quantity')}<Input type="number" value={order.quantity} min={1} max={Math.min(100,order.item.stock ?? 100)} disabled={!buy.isIdle} onChange={e => setOrder({ ...order, quantity: Number(e.target.value) })} /></label>}
          {balance != null && <p>{balance} ♦ − {cost} ♦ · {t('shop.after')} {balance - cost} ♦</p>}
          {buy.error && <p role="alert">{t(changed ? 'shop.changed' : 'shop.failed')}</p>}
          {!changed && balance != null && (cost > balance ? <Link className="underline" to="/rewards">{t('shop.missing', { amount: cost - balance })}</Link> :
            <Button disabled={buy.isPending || !Number.isInteger(order.quantity) || order.quantity < 1 || order.quantity > Math.min(100,order.item.stock ?? 100)} onClick={() => buy.mutate(order)}>{buy.error ? t('shop.retry') : t('shop.confirm')}</Button>)}
        </>}
        <Button variant="outline" disabled={buy.isPending} onClick={close}>{t('shop.return')}</Button>
      </DialogContent>}
    </Dialog>
  </div>;
}
