import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

type Publication = { enabled: boolean; purpose: string; url: string };

async function fetchPublication(signal: AbortSignal): Promise<Publication> {
  const response = await fetch('/api/v1/public/donation', {
    signal, credentials: 'omit', redirect: 'error', cache: 'no-store',
  });
  if (!response.ok) throw new Error('Donation settings unavailable');
  const publication: Publication = await response.json();
  if (publication.enabled && (!publication.url.startsWith('https://') || publication.url.length > 512 ||
      !URL.canParse(publication.url) || new URL(publication.url).username || new URL(publication.url).password)) {
    throw new Error('Invalid donation destination');
  }
  return publication;
}

export function Donation() {
  const { t } = useTranslation();
  const [large, setLarge] = useState(false);
  const [copy, setCopy] = useState<'copied' | 'blocked'>();
  const query = useQuery({
    queryKey: ['public-donation'], queryFn: ({ signal }) => fetchPublication(signal),
    retry: false, gcTime: 0, refetchOnMount: 'always', refetchInterval: 60_000,
  });
  if (query.isPending) return <p role="status">{t('donation.loading')}</p>;
  if (query.isError) return <div role="alert"><p>{t('donation.failure')}</p>
    <Button onClick={() => void query.refetch()}>{t('nav.reload')}</Button></div>;
  const { url, enabled, purpose } = query.data;
  if (!enabled) return <>
    <h2 className="mt-3 text-lg font-semibold">{t('helpHub.donateUnavailable')}</h2>
    <p className="mt-2 text-muted">{t('helpHub.donateUnavailableBody')}</p>
  </>;
  return <div className="mt-3 space-y-4">
    <p className="whitespace-pre-wrap break-words">{purpose}</p>
    <QRCodeSVG role="img" title={t('donation.qr')} className="h-auto max-w-full" value={url} size={large ? 480 : 200} marginSize={4} />
    <p className="select-all break-all">{url}</p>
    <div className="flex flex-wrap gap-3">
      <Button variant="outline" aria-pressed={large} onClick={() => setLarge(!large)}>
        {t(large ? 'donation.shrink' : 'donation.enlarge')}
      </Button>
      <Button onClick={async () => {
        try { await navigator.clipboard.writeText(url); setCopy('copied'); }
        catch { setCopy('blocked'); }
      }}>{t('donation.copy')}</Button>
    </div>
    {copy && <p role="status">{t(copy === 'copied' ? 'donation.copied' : 'donation.blocked')}</p>}
  </div>;
}
