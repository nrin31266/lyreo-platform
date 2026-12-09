import { Image, type ImageErrorEventData, type ImageProps } from 'expo-image';
import { ImageOff, Lock, User } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSession } from '@/auth/use-session';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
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

export function AuthImage({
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
  const mountedRef = useRef(true);
  const uriRequestIdRef = useRef(0);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = accessToken;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isLocal = Boolean(uri && isLocalFileUri(uri));

  useEffect(() => {
    uriRequestIdRef.current += 1;
    retriedRef.current = false;
    setErrorStatus(null);
    setRetryCount(0);

    if (!uri || isLocal) {
      setAccessToken(null);
      return;
    }

    let active = true;
    void auth
      .getValidAccessToken()
      .then((token) => {
        if (!active) return;
        if (!token) {
          setErrorStatus(401);
          return;
        }
        setAccessToken(token);
      })
      .catch(() => {
        if (active) setErrorStatus(401);
      });

    return () => {
      active = false;
    };
  }, [auth, isLocal, uri]);

  const handleError = useCallback(
    (event: ImageErrorEventData) => {
      const status = parseImageErrorStatus(event.error);
      if (status === 401 && !retriedRef.current) {
        retriedRef.current = true;
        const reqId = uriRequestIdRef.current;
        void refreshMediaToken(auth.refreshSession, tokenRef.current ?? undefined)
          .then((refreshed) => {
            if (!mountedRef.current || uriRequestIdRef.current !== reqId) return;
            if (refreshed) {
              setAccessToken(refreshed);
              setErrorStatus(null);
              setRetryCount((n) => n + 1);
            } else {
              setErrorStatus(401);
            }
          })
          .catch(() => {
            if (!mountedRef.current || uriRequestIdRef.current !== reqId) return;
            setErrorStatus(401);
          });
        return;
      }

      setErrorStatus(status ?? 404);
    },
    [auth],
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
          'items-center justify-center gap-1.5 rounded-lg border border-border/60 bg-primary-subtle/70 p-3',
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
          'items-center justify-center rounded-lg border border-border bg-secondary p-3',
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
