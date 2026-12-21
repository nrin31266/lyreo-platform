import { RiRefreshLine } from '@remixicon/react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { HttpError } from './errors';

function message(error: unknown) {
  if (!(error instanceof HttpError)) return 'failed';
  switch (error.code) {
    case 'STALE_REVISION': return 'stale';
    case 'IDEMPOTENCY_CONFLICT': return 'duplicate';
    case 'SESSION_EXPIRED': return 'expired';
    case 'QUOTA_EXCEEDED': return 'quota';
    case 'TIMEOUT': return 'timeout';
    case 'OFFLINE': return 'offline';
    case 'NETWORK': return 'network';
  }
  switch (error.status) {
    case 400: case 422: return 'invalid';
    case 403: return 'denied';
    case 404: return 'missing';
    case 409: return 'conflict';
    case 413: return 'large';
    default: return 'failed';
  }
}

export function RequestError({ error, retry }: { error: unknown; retry?: () => void }) {
  const { t } = useTranslation();
  const problem = error instanceof HttpError ? error : undefined;
  const until = problem?.retryAt ?? 0;
  const [now, tick] = useState(Date.now);
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => tick(Date.now()), Math.max(1, until - Date.now() - (seconds - 1) * 1000));
    return () => clearTimeout(timer);
  }, [seconds, until]);
  const limited = problem?.status === 429;
  return <div className="space-y-2 wrap-anywhere">
    <div role="alert">
      <p className="font-semibold text-danger">
        {limited ? t('request.limited') : t(`request.${message(error)}`)}
      </p>
      {problem?.correlationId && <p className="text-muted mt-1 text-sm">{t('request.reference', { id: problem.correlationId })}</p>}
    </div>
    {retry && <Button type="button" variant="outline" disabled={seconds > 0} onClick={retry}>
      <RiRefreshLine aria-hidden />{t('request.retry')}{seconds > 0 && ' (' + t('request.wait', { seconds }) + ')'}
    </Button>}
  </div>;
}
