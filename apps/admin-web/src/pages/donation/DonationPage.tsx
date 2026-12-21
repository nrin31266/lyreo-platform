import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';

type Settings = { revision: number; enabled: boolean; purpose: string; url: string };
const path = '/api/v1/admin/donation';
const queryKey = ['admin-donation'];

export function DonationPage() {
  const { t } = useTranslation('admin');
  const client = useQueryClient();
  const query = useQuery({ queryKey, queryFn: ({ signal }) => api<Settings>(path, { signal }) });
  const [draft, setDraft] = useState<Settings>();
  const save = useMutation({
    mutationFn: (input: Settings) => api<Settings>(path, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: data => {
      client.setQueryData(queryKey, data);
      setDraft(undefined);
    },
  });
  const form = draft ?? query.data;
  const url = form?.url.trim() ?? '';
  const valid = /^https:\/\/[a-z\d.-]+\.[a-z\d-]+(?:[/?][^\s#]*)?$/i.test(url) && URL.canParse(url);
  return <main className="max-w-4xl space-y-5">
    <h1 className="text-2xl font-semibold">{t('navigation.donation')}</h1>
    <p>{t('donation.guidance')}</p>
    {query.isPending && <p role="status">{t('donation.loading')}</p>}
    {(query.isError || save.isError) && <div role="alert">
      <p>{t('donation.failure')}</p>
      <Button variant="outline" onClick={() => { setDraft(undefined); save.reset(); void query.refetch(); }}>{t('donation.reload')}</Button>
    </div>}
    {form && <form className="grid gap-6 md:grid-cols-2" onSubmit={event => {
      event.preventDefault();
      if (!save.isPending) save.mutate(form);
    }}>
      <fieldset className="space-y-4" disabled={save.isPending}>
        <label className="grid gap-2">{t('donation.purpose')}
          <Textarea maxLength={500} required={form.enabled} rows={4} value={form.purpose}
            onChange={event => setDraft({ ...form, purpose: event.target.value })} />
        </label>
        <label className="grid gap-2">{t('donation.url')}
          <Input type="url" maxLength={512} required={form.enabled} value={form.url}
            onChange={event => setDraft({ ...form, url: event.target.value })} />
        </label>
        {url && !valid && <p role="alert">{t('donation.invalid')}</p>}
        <label className="flex gap-2"><input type="checkbox" checked={form.enabled}
          onChange={event => setDraft({ ...form, enabled: event.target.checked })} />{t('donation.publish')}</label>
        <Button type="submit" disabled={!draft || (!!url && !valid) || (form.enabled && (!valid || !form.purpose.trim()))}>
          {t('donation.save')}
        </Button>
        {save.isSuccess && !draft && <p role="status">{t('donation.saved')}</p>}
      </fieldset>
      <section className="min-w-0 space-y-4 rounded-xl border p-5">
        <h2 className="font-semibold">{t('donation.preview')}</h2>
        <p className="whitespace-pre-wrap break-words">{form.purpose}</p>
        {valid && <QRCodeSVG role="img" title={t('donation.preview')} size={192} marginSize={4} value={url} />}
        <p className="break-all">{url}</p>
      </section>
    </form>}
  </main>;
}
