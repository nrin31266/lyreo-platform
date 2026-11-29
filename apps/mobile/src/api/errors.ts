import { SessionUnavailableError } from '@/auth/session-manager';

export type ApiErrorKind =
  | 'network'
  | 'timeout'
  | 'aborted'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'validation'
  | 'conflict'
  | 'payloadTooLarge'
  | 'rateLimited'
  | 'server'
  | 'unknown';

export type ApiFieldError = {
  field: string;
  code?: string;
  message: string;
};

type ApiErrorOptions = {
  kind: ApiErrorKind;
  status?: number;
  problemType?: string;
  instance?: string;
  code?: string;
  title?: string;
  detail?: string;
  fieldErrors?: ApiFieldError[];
  correlationId?: string;
  featureKey?: string;
  limitType?: string;
  limit?: number;
  remaining?: number;
  resetAt?: string;
  currentRevision?: number;
  expiredAt?: string;
  retryAfterSeconds?: number;
  wwwAuthenticateError?: string;
  wwwAuthenticateDescription?: string;
  isSessionRevokedOrLocked?: boolean;
  etag?: string;
  location?: string;
  cause?: unknown;
};

export class RequestTimeoutError extends Error {
  constructor(timeoutMs?: number) {
    super(
      timeoutMs !== undefined
        ? `Request timed out after ${timeoutMs}ms`
        : 'Request timed out',
    );
    this.name = 'TimeoutError';
  }
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  readonly problemType?: string;
  readonly instance?: string;
  readonly code?: string;
  readonly title?: string;
  readonly detail?: string;
  readonly fieldErrors?: ApiFieldError[];
  readonly correlationId?: string;
  readonly featureKey?: string;
  readonly limitType?: string;
  readonly limit?: number;
  readonly remaining?: number;
  readonly resetAt?: string;
  readonly currentRevision?: number;
  readonly expiredAt?: string;
  readonly retryAfterSeconds?: number;
  readonly wwwAuthenticateError?: string;
  readonly wwwAuthenticateDescription?: string;
  readonly isSessionRevokedOrLocked: boolean;
  readonly etag?: string;
  readonly location?: string;
  override readonly cause?: unknown;

  constructor(options: ApiErrorOptions) {
    super(options.detail ?? options.title ?? 'The request failed');
    this.name = 'ApiError';
    this.kind = options.kind;
    this.status = options.status;
    this.problemType = options.problemType;
    this.instance = options.instance;
    this.code = options.code;
    this.title = options.title;
    this.detail = options.detail;
    this.fieldErrors = options.fieldErrors;
    this.correlationId = options.correlationId;
    this.featureKey = options.featureKey;
    this.limitType = options.limitType;
    this.limit = options.limit;
    this.remaining = options.remaining;
    this.resetAt = options.resetAt;
    this.currentRevision = options.currentRevision;
    this.expiredAt = options.expiredAt;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.wwwAuthenticateError = options.wwwAuthenticateError;
    this.wwwAuthenticateDescription = options.wwwAuthenticateDescription;
    this.isSessionRevokedOrLocked = Boolean(options.isSessionRevokedOrLocked);
    this.etag = options.etag;
    this.location = options.location;
    this.cause = options.cause;
  }
}

const SESSION_REVOKED_MARKER = 'this session is no longer valid';

export function parseWwwAuthenticate(header: string | null): {
  error?: string;
  errorDescription?: string;
} {
  if (!header) return {};
  const errorMatch = header.match(/(?:^|[\s,])error\s*=\s*(?:"([^"]*)"|([^,\s]+))/i);
  const descMatch = header.match(
    /(?:^|[\s,])error_description\s*=\s*(?:"([^"]*)"|([^,\s]+))/i,
  );
  const error = (errorMatch?.[1] ?? errorMatch?.[2])?.trim() || undefined;
  const errorDescription = (descMatch?.[1] ?? descMatch?.[2])?.trim() || undefined;
  return { error, errorDescription };
}

export function isLockedSessionResponse(response: Response): boolean {
  if (response.status !== 401) return false;
  const header = response.headers.get('WWW-Authenticate');
  if (!header) return false;
  return header.toLowerCase().includes(SESSION_REVOKED_MARKER);
}

export async function apiErrorFromResponse(response: Response): Promise<ApiError> {
  const body = await readProblemBody(response);
  const status = response.status;
  const wwwAuthHeader = response.headers.get('WWW-Authenticate');
  const wwwAuth = parseWwwAuthenticate(wwwAuthHeader);
  const isSessionRevokedOrLocked = isLockedSessionResponse(response);

  return new ApiError({
    kind: kindForStatus(status),
    status,
    problemType: stringProperty(body, 'type'),
    instance: stringProperty(body, 'instance'),
    code: stringProperty(body, 'code'),
    title: stringProperty(body, 'title'),
    detail: stringProperty(body, 'detail') ?? stringProperty(body, 'message'),
    fieldErrors: fieldErrorsFrom(body),
    correlationId:
      response.headers.get('X-Correlation-Id')
      ?? stringProperty(body, 'correlationId'),
    featureKey: stringProperty(body, 'featureKey'),
    limitType: stringProperty(body, 'limitType'),
    limit: numberProperty(body, 'limit'),
    remaining: numberProperty(body, 'remaining'),
    resetAt: stringProperty(body, 'resetAt'),
    currentRevision: numberProperty(body, 'currentRevision'),
    expiredAt: stringProperty(body, 'expiredAt'),
    retryAfterSeconds: parseRetryAfter(response.headers.get('Retry-After')),
    wwwAuthenticateError: wwwAuth.error,
    wwwAuthenticateDescription: wwwAuth.errorDescription,
    isSessionRevokedOrLocked,
    etag: response.headers.get('ETag') ?? undefined,
    location: response.headers.get('Location') ?? undefined,
  });
}

export function apiErrorFromRequestFailure(
  cause: unknown,
  options?: { timedOut?: boolean },
): ApiError {
  if (options?.timedOut) return new ApiError({ kind: 'timeout', cause });
  if (cause instanceof ApiError) return cause;
  if (cause instanceof SessionUnavailableError) return new ApiError({ kind: 'network', cause });
  if (isTimeoutError(cause)) return new ApiError({ kind: 'timeout', cause });
  if (isAbortError(cause)) return new ApiError({ kind: 'aborted', cause });
  if (cause instanceof TypeError) return new ApiError({ kind: 'network', cause });
  return new ApiError({ kind: 'unknown', cause });
}

export function unauthorizedApiError(): ApiError {
  return new ApiError({
    kind: 'unauthorized',
    status: 401,
    code: 'AUTHENTICATION_REQUIRED',
    title: 'Authentication required',
  });
}

export function parseRetryAfter(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function kindForStatus(status: number): ApiErrorKind {
  if (status === 400) return 'validation';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'notFound';
  if (status === 409) return 'conflict';
  if (status === 413) return 'payloadTooLarge';
  if (status === 429) return 'rateLimited';
  if (status >= 500) return 'server';
  return 'unknown';
}

async function readProblemBody(response: Response): Promise<Record<string, unknown> | null> {
  const text = await response.text().catch(() => '');
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function fieldErrorsFrom(body: Record<string, unknown> | null): ApiFieldError[] | undefined {
  if (!Array.isArray(body?.errors)) return undefined;
  const errors = body.errors.flatMap(item => {
    if (!isRecord(item)) return [];
    const field = stringProperty(item, 'field');
    const message = stringProperty(item, 'message');
    if (!field || !message) return [];
    return [{ field, message, code: stringProperty(item, 'code') }];
  });
  return errors.length > 0 ? errors : undefined;
}

function stringProperty(record: Record<string, unknown> | null, key: string): string | undefined {
  const value = record?.[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function numberProperty(record: Record<string, unknown> | null, key: string): number | undefined {
  const value = record?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTimeoutError(value: unknown): boolean {
  return value instanceof RequestTimeoutError
    || (value instanceof Error && value.name === 'TimeoutError');
}

function isAbortError(value: unknown): boolean {
  return value instanceof Error && value.name === 'AbortError';
}
