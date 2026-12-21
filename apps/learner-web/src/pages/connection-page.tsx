import { RiCheckboxCircleLine, RiRefreshLine, RiWifiOffLine } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { checkConnection } from '@/connection';
import connected from '../../../mobile/assets/mascot/celebrate.webp';
import disconnected from '../../../mobile/assets/mascot/network-error.webp';
import explorer from '../../../mobile/assets/mascot/explorer.webp';

export function Component() {
  const { t, i18n } = useTranslation(['learner', 'common']);
  const result = useQuery({
    queryKey: ['connection'],
    queryFn: ({ signal }) => checkConnection(signal),
    retry: false,
    networkMode: 'always',
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const busy = result.isFetching;
  const failed = !busy && result.isError;
  const title = busy ? t('connection.loading') : failed ? t('connection.error') : t('connection.online');
  const Icon = busy ? RiRefreshLine : failed ? RiWifiOffLine : RiCheckboxCircleLine;
  return (
    <section className="illustrated status-page">
      <title>{`${t('connection.title')} · Lyreo`}</title>
      <img className="mascot" src={busy ? explorer : failed ? disconnected : connected} alt="" />
      <div>
        <p className="eyebrow" data-error={failed}>
          <Icon size={21} aria-hidden />{t('connection.title')}
        </p>
        <div role="status" aria-atomic="true">
          <h1>{title}</h1>
          {busy && <Skeleton className="mt-4 h-12" aria-hidden />}
          {!busy && <p className="hint">{failed ? t('connection.errorHint') : t('connection.onlineHint')}</p>}
        </div>
        <div className="mt-7 flex flex-wrap items-center gap-4">
          <Button size="lg" disabled={busy} onClick={() => void result.refetch()}>
            <RiRefreshLine data-icon="inline-start" aria-hidden />
            {failed ? t('common:actions.retry') : t('connection.check')}
          </Button>
          {!busy && result.isSuccess && <span className="text-muted text-sm">
            {t('connection.checked', { time: new Date(result.data).toLocaleTimeString(i18n.language) })}
          </span>}
        </div>
      </div>
    </section>
  );
}
