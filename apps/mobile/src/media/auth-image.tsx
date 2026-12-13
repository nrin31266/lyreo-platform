import { Image, type ImageErrorEventData, type ImageProps } from 'expo-image';
import { ImageOff, Lock, User } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { trackInFlightController } from '@/api/full-purge';
import { useSession } from '@/auth/use-session';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { cn } from '@/lib/utils';
import { isLocalFileUri } from './audio-cache';
import { type MediaAuthAdapter, refreshMediaToken } from './types';

export type AuthImageProps = {
  uri?: string | null;
  etag?: string;
  cacheKey?: string;
  locked?: boolean;
  initials?: string;
  fallbackVariant?: 'avatar' | 'cover';
  compactFallback?: boolean;
  accessibilityLabel?: string;
  auth?: MediaAuthAdapter;
  contentFit?: ImageProps['contentFit'];
  cachePolicy?: ImageProps['cachePolicy'];
  transition?: number;
  className?: string;
  style?: ImageProps['style'];
};

export function parseImageErrorStatus(errorMessage?: string): number | null {
  if (!errorMessage) return null;
  const match = errorMessage.match(/\b(401|403|404)\b/);
  if (!match) return null;
  return Number(match[1]);
}

function trustedImageUri(uri: AuthImageProps['uri']) {
  if (!uri || isLocalFileUri(uri)) return uri;
  try {
    const core = new URL(getMobileEnv().coreApiUrl);
    const image = new URL(uri);
    if (image.origin !== core.origin || image.username || image.password) return null;
    return image.href;
  } catch {
    return null;
  }
}

export function AuthImage(props: AuthImageProps) {
  const uri = useMemo(() => trustedImageUri(props.uri), [props.uri]);
  // A recycled row or a revised asset at the same URL must not inherit a
  // previous image’s failure, in-flight refresh, or already resolved token.
  return <ImageRequest key={JSON.stringify([uri, props.cacheKey, props.etag])} {...props} uri={uri} />;
}

function ImageRequest({
  uri,
  etag,
  cacheKey,
  locked = false,
  initials,
  fallbackVariant = 'avatar',
  compactFallback = false,
  accessibilityLabel,
  auth: authOverride,
  contentFit = 'cover',
  cachePolicy = 'disk',
  transition = 150,
  className,
  style,
}: AuthImageProps) {
  const { t } = useTranslation(['mobile', 'common']);
  const session = useSession();

  const auth = useMemo<MediaAuthAdapter>(
    () =>
      authOverride ?? {
        getValidAccessToken: session.getValidAccessToken,
        refreshSession: (failedToken?: string) => {
          const fn = session.refreshSession as (token?: string) => Promise<string | null>;
          return fn(failedToken);
        },
        invalidateSession: session.invalidateSession,
      },
    [authOverride, session.getValidAccessToken, session.invalidateSession, session.refreshSession],
  );

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const retriedRef = useRef(false);
  const requestRef = useRef<AbortController | null>(null);
  const isLocal = Boolean(uri && isLocalFileUri(uri));

  useEffect(() => {
    if (!uri || isLocal) return;
    const controller = new AbortController();
    const { signal } = controller;
    requestRef.current = controller;
    const untrack = trackInFlightController(controller);
    const clearOnPurge = () => {
      setAccessToken(null);
      setErrorStatus(401);
    };
    signal.addEventListener('abort', clearOnPurge, { once: true });
    void auth.getValidAccessToken().then(token => {
      if (signal.aborted) return;
      if (!token) {
        setErrorStatus(401);
        return;
      }
      setAccessToken(token);
    }).catch(() => {
      if (!signal.aborted) setErrorStatus(401);
    });
    return () => {
      signal.removeEventListener('abort', clearOnPurge);
      controller.abort();
      untrack();
    };
  }, [auth, isLocal, uri]);

  const handleError = useCallback(
    (event: ImageErrorEventData) => {
      const signal = requestRef.current?.signal;
      if (signal?.aborted || (retriedRef.current && retryCount === 0)) return;
      const status = parseImageErrorStatus(event.error);
      if (status === 401 && accessToken && !retriedRef.current) {
        retriedRef.current = true;
        void refreshMediaToken(auth.refreshSession, accessToken)
          .then((refreshed) => {
            if (signal?.aborted) return;
            if (refreshed) {
              setAccessToken(refreshed);
              setErrorStatus(null);
              setRetryCount(1);
            } else {
              setErrorStatus(401);
            }
          })
          .catch(() => {
            if (!signal?.aborted) setErrorStatus(401);
          });
        return;
      }

      setErrorStatus(status ?? 404);
    },
    [accessToken, auth, retryCount],
  );

  const headers: Record<string, string> = {};
  if (!isLocal && accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  if (etag) {
    headers['If-None-Match'] = etag;
  }

  const effectiveCacheKey = cacheKey
    ? retryCount > 0
      ? `${cacheKey}:retry:${retryCount}`
      : cacheKey
    : undefined;

  if ((!uri || errorStatus !== null) && (locked || errorStatus === 403)) {
    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel ?? t('media.lockedCover')}
        className={cn(
          'items-center justify-center gap-1.5 rounded-lg border border-border/60 bg-primary-subtle/70',
          compactFallback ? 'p-0' : 'p-3',
          className,
        )}
        style={style}
      >
        <Icon icon={Lock} tone="warning" />
        {compactFallback ? null : (
          <Text variant="caption" className="text-center font-medium text-foreground">
            {t('media.lockedCover')}
          </Text>
        )}
      </View>
    );
  }

  if (!uri || errorStatus !== null) {
    const trimmedInitials = initials?.trim();
    return (
      <View
        accessible
        accessibilityLabel={
          accessibilityLabel ??
          (fallbackVariant === 'avatar'
            ? t('media.avatarPlaceholder')
            : t('media.imageUnavailable'))
        }
        className={cn(
          'items-center justify-center rounded-lg border border-border bg-secondary',
          compactFallback ? 'p-0' : 'p-3',
          className,
        )}
        style={style}
      >
        {trimmedInitials ? (
          <Text variant="subtitle" className="text-secondary-foreground">
            {trimmedInitials.slice(0, 2).toUpperCase()}
          </Text>
        ) : (
          <Icon
            icon={fallbackVariant === 'avatar' ? User : ImageOff}
            tone="muted"
          />
        )}
      </View>
    );
  }

  if (!isLocal && !accessToken) {
    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel ?? (locked ? t('media.lockedCover') : undefined)}
        className={cn('items-center justify-center rounded-lg bg-muted', className)}
        style={style}
      >
        {locked ? <Icon icon={Lock} size="inline" tone="warning" /> : null}
      </View>
    );
  }

  const imageElement = (
    <Image
      key={`${uri}-${retryCount}`}
      source={{
        uri,
        headers: Object.keys(headers).length > 0 ? headers : undefined,
        cacheKey: effectiveCacheKey,
      }}
      accessibilityLabel={locked ? undefined : accessibilityLabel}
      recyclingKey={effectiveCacheKey ?? uri}
      contentFit={contentFit}
      cachePolicy={cachePolicy}
      transition={transition}
      onError={handleError}
      style={{ width: '100%', height: '100%' }}
      className={locked ? 'opacity-85' : undefined}
    />
  );

  if (locked) {
    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel ?? t('media.lockedCover')}
        className={cn('relative overflow-hidden rounded-md bg-muted', className)}
        style={style}
      >
        {imageElement}
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          className="absolute inset-0 items-center justify-center gap-1 bg-scrim/35 p-2"
        >
          <View className="h-7 w-7 items-center justify-center rounded-full bg-surface/90">
            <Icon
              icon={Lock}
              size="inline"
              tone="warning"
              accessible={false}
              importantForAccessibility="no"
            />
          </View>
          {compactFallback ? null : (
            <Text variant="micro" className="text-center font-semibold text-primary-foreground">
              {t('media.lockedCover')}
            </Text>
          )}
        </View>
      </View>
    );
  }

  return (
    <View
      className={cn('overflow-hidden rounded-md bg-muted', className)}
      style={style}
    >
      {imageElement}
    </View>
  );
}
