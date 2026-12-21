// Validate both input and normalized path. Dot segments can collapse to a leading double slash.
export function destination(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\p{Cc}]/u.test(value)) return '/';
  try {
    const url = new URL(value, window.location.origin);
    const path = decodeURIComponent(url.pathname);
    if (url.origin !== window.location.origin || /^\/(?:[\\/]|auth(?:\/|$)|login(?:\/|$)|api(?:\/|$)|actuator(?:\/|$))/i.test(path)) return '/';
    return url.pathname + url.search + url.hash;
  } catch { return '/'; }
}
