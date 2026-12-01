import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';
import { ErrorState } from '@/components/states/error-state';
import { lexiconErrorKey } from '../presentation';
import { useRetryCooldown } from '../use-retry-cooldown';

export function LexiconErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation('mobile');
  const seconds = useRetryCooldown(error);
  const message = `${t(lexiconErrorKey(error))}${seconds > 0 ? ` ${t('lexicon.retryIn', { seconds })}` : ''}`;
  return <ErrorState message={message} correlationId={error instanceof ApiError ? error.correlationId : undefined} onRetry={seconds > 0 ? undefined : onRetry} />;
}
