import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';

type Sale = { priceDiamonds: number; active: boolean; startsAt: string | null; endsAt: string | null; stock: number | null; revision: number };
type Listing = { id: string; sku: string; name: string; sale: Sale; spent: number; sold: number; held: number };
type Order = { id: string; learnerId: string; itemId: string; quantity: number; totalPrice: number; purchasedAt: string };
type Change = { actor: string; itemId: string; occurredAt: string; beforeSale: string; afterSale: string };
const endpoint = '/api/v1/admin/gamification/shop';
function localTime(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

function SaleEditor({ listing }: { listing: Listing }) {
  const { t } = useTranslation('admin');
  const client = useQueryClient();
  const { id, sale, name, sku, sold, spent, held } = listing;
  const save = useMutation({
    mutationFn: (next: Sale) => api(endpoint + '/' + id, { method: 'PUT', body: JSON.stringify(next) }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin-shop'] }),
  });
  return <Card>
    <CardHeader><CardTitle>{name}</CardTitle><p className="text-muted-foreground">{sku}</p></CardHeader>
    <CardContent>
      <form key={sale.revision} className="grid gap-4" onChange={() => save.reset()} onSubmit={event => {
        event.preventDefault();
        const input = new FormData(event.currentTarget);
        const date = (key: string) => input.get(key) ? new Date(String(input.get(key))).toISOString() : null;
        save.mutate({ revision: sale.revision, priceDiamonds: Number(input.get('price')), active: input.has('active'),
          stock: input.get('stock') ? Number(input.get('stock')) : null, startsAt: date('start'), endsAt: date('end') });
      }}>
        <fieldset disabled={save.isPending} className="grid min-w-0 gap-3">
          <label>{t('shop.price')}<Input type="number" name="price" min={1} max={1000000} defaultValue={sale.priceDiamonds} required /></label>
          <label>{t('shop.stock')}<Input type="number" name="stock" min={0} max={2147483647} defaultValue={sale.stock ?? ''} /></label>
          <label>{t('shop.start')}<Input type="datetime-local" step="1" name="start" defaultValue={localTime(sale.startsAt)} /></label>
          <label>{t('shop.end')}<Input type="datetime-local" step="1" name="end" defaultValue={localTime(sale.endsAt)} /></label>
          <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={sale.active} />{t('shop.active')}</label>
          <p className="text-sm text-muted-foreground">{t('shop.stats', { sold, spent, held })}</p>
          <Button type="submit">{t('shop.save')}</Button>
        </fieldset>
        {save.isSuccess && <p role="status">{t('shop.saved')}</p>}
        {save.isError && <p role="alert">{t('shop.error')}</p>}
      </form>
    </CardContent>
  </Card>;
}

export default function ShopPage() {
  const { t, i18n } = useTranslation('admin');
  const [filters, setFilters] = useState('');
  const [page, setPage] = useState(0);
  const catalog = useQuery({ queryKey: ['admin-shop', 'catalog'], queryFn: ({ signal }) => api<Listing[]>(endpoint, { signal }), refetchOnWindowFocus: false });
  const orders = useQuery({ queryKey: ['admin-shop', 'orders', filters, page], queryFn: ({ signal }) => api<Order[]>(endpoint + '/purchases?page=' + page + filters, { signal }) });
  const audit = useQuery({ queryKey: ['admin-shop', 'audit'], queryFn: ({ signal }) => api<Change[]>(endpoint + '/audit', { signal }) });
  const label = (id: string) => catalog.data?.find(item => item.id === id)?.name ?? id;
  const date = (value: string) => new Date(value).toLocaleString(i18n.language);
  return <div className="space-y-6">
    <header><h1 className="text-2xl font-bold">{t('shop.title')}</h1><p className="mt-2 text-muted-foreground">{t('shop.hint')}</p></header>
    <Button variant="outline" onClick={() => { void catalog.refetch(); void orders.refetch(); void audit.refetch(); }}>{t('shop.retry')}</Button>
    {[catalog,orders,audit].some(q => q.isError) && <p role="alert">{t('shop.error')}</p>}
    {catalog.isPending && <p role="status">{t('loading')}</p>}
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{catalog.data?.map(item => <SaleEditor listing={item} key={item.id}/>)}</div>
    <section className="space-y-3"><h2 className="text-xl font-semibold">{t('shop.orders')}</h2>
      <form className="flex flex-wrap gap-2" onSubmit={event => {
        event.preventDefault();
        const params = new URLSearchParams();
        new FormData(event.currentTarget).forEach((value,key) => { if (value) params.set(key,String(value)); });
        setFilters(params.size ? '&' + params.toString() : ''); setPage(0);
      }}>
        <Input className="max-w-sm" name="learnerId" aria-label={t('shop.filter')} placeholder={t('shop.filter')} pattern="[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}" />
        <select name="itemId" className="rounded-md border bg-background p-2" aria-label={t('shop.all')}><option value="">{t('shop.all')}</option>{catalog.data?.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
        <Button type="submit">{t('shop.search')}</Button>
      </form>
      {orders.data?.map(row => <details key={row.id} className="wrap-anywhere border-b pb-2"><summary>{date(row.purchasedAt)} · {label(row.itemId)} × {row.quantity} · {row.totalPrice} ♦</summary>
        <p>{row.id}</p><p>{t('shop.filter')} · {row.learnerId}</p></details>)}
      {orders.data?.length === 0 && <p>{t('shop.empty')}</p>}
      {page > 0 && <Button onClick={() => setPage(page-1)}>{t('shop.prev')}</Button>}
      {orders.data?.length === 50 && <Button onClick={() => setPage(page+1)}>{t('shop.next')}</Button>}
    </section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">{t('shop.audit')}</h2>
      {audit.data?.length === 0 && <p>{t('shop.empty')}</p>}
      {audit.data?.map((row,i) => <details className="wrap-anywhere border-b pb-2" key={i}><summary>{date(row.occurredAt)} · {label(row.itemId)} · {row.actor}</summary>
        <p>{row.beforeSale}</p><p>→ {row.afterSale}</p></details>)}
    </section>
  </div>;
}
