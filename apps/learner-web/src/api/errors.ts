const reference = /^[a-zA-Z0-9_-]{1,64}$/;
const codePattern = /^[A-Z][A-Z_0-9]{0,95}$/;
function safe(value: unknown, pattern = reference) {
  return typeof value === 'string' && pattern.test(value) ? value : undefined;
}

function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function retryDelay(header: string | null) {
  if (!header) return;
  if (/^\d+$/.test(header)) return count(Number(header));
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - Date.now()) / 1000)) : undefined;
}

export class HttpError extends Error {
  readonly retryAt?: number;
  currentRevision?: number;
  featureKey?: string;
  limitType?: string;
  limit?: number;
  remaining?: number;
  resetAt?: string;
  expiredAt?: string;
  fields: string[] = [];
  etag?: string;
  location?: string;

  constructor(
    readonly status: number,
    readonly code = 'UNKNOWN',
    readonly correlationId?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super('Core HTTP ' + status + ' ' + code);
    if (retryAfterSeconds !== undefined) this.retryAt = Date.now() + retryAfterSeconds * 1000;
  }

  static async from(response: Response, sent: string) {
    const body = await response.json().catch(() => null);
    const correlation = safe(response.headers.get('X-Correlation-Id')) ?? safe(body?.correlationId) ?? sent;
    const delay = retryDelay(response.headers.get('Retry-After')) ?? (response.status === 429 ? 60 : undefined);
    const error = new HttpError(response.status, safe(body?.code, codePattern), correlation, delay);
    error.etag = response.headers.get('ETag') ?? undefined;
    const location = response.headers.get('Location');
    if (location?.startsWith('/api/v1/')) error.location = location;
    error.currentRevision = count(body?.currentRevision);
    error.featureKey = safe(body?.featureKey, /^[\w.-]{1,96}$/);
    error.limitType = safe(body?.limitType);
    error.limit = count(body?.limit);
    error.remaining = count(body?.remaining);
    for (const key of ['resetAt', 'expiredAt'] as const) {
      const value = body?.[key];
      if (typeof value === 'string' && Number.isFinite(Date.parse(value))) error[key] = new Date(value).toISOString();
    }
    // Keep field names for localized validation. Never forward raw detail or rejected values.
    if (Array.isArray(body?.errors)) {
      for (const violation of body.errors) {
        const field = safe(violation?.field, /^[\w.[\]-]{1,128}$/);
        if (field) error.fields.push(field);
      }
    }
    return error;
  }
}

export function retryRead(failures: number, error: unknown) {
  return failures < 2 && error instanceof HttpError && !error.retryAt &&
    (error.code === 'NETWORK' || error.code === 'TIMEOUT' || [502, 503, 504].includes(error.status));
}
