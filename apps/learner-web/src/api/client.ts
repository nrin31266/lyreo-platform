import { HttpError } from './errors';
import { readEvents } from './events';

export { HttpError };
export interface Credentials {
  token(rejected?: string): Promise<string>;
  expire(): void;
  signal: AbortSignal;
}
export interface ApiOptions extends RequestInit {
  onServerDate?: (date: string | null) => void;
  timeoutMs?: number;
  idempotencyKey?: string;
}
export type Page<T> = { items: T[]; page: number; size: number; total: number; hasMore: boolean };

function scope(path: string, method: string) {
  if (method === 'POST' && /^\/api\/v1\/lessons\/mine(?:\/inspect)?$/.test(path)) return 'lesson-create';
  if (/\/media\/|\/(audio|cover|badge|avatar)$/.test(path)) return 'media';
  if (/\/(speech|shadowing)/.test(path)) return 'speech';
  if (path.includes('/lessons')) return 'lesson';
  return 'general';
}

function endpoint(path: string) {
  const url = new URL(path, window.location.origin);
  if (!path.startsWith('/api/v1/') || !url.pathname.startsWith('/api/v1/') || url.origin !== location.origin) {
    throw new Error('Expected a Core API path');
  }
  return url;
}

export class ApiClient {
  private readonly limits = new Map<string, HttpError>();
  readonly signal: AbortSignal;

  constructor(private readonly credentials: Credentials) {
    this.signal = credentials.signal;
    this.signal.addEventListener('abort', () => this.limits.clear(), { once: true });
  }

  private async send(path: string, options: ApiOptions, accept: string) {
    const url = endpoint(path);
    const { onServerDate, idempotencyKey, timeoutMs = 20_000, ...init } = options;
    const bucket = scope(url.pathname, init.method?.toUpperCase() ?? 'GET');
    this.signal.throwIfAborted();
    init.signal?.throwIfAborted();
    const limit = this.limits.get(bucket);
    if (limit?.retryAt && limit.retryAt > Date.now()) throw limit;
    const signal = AbortSignal.any([this.signal, AbortSignal.timeout(timeoutMs), ...(init.signal ? [init.signal] : [])]);
    const headers = new Headers(init.headers);
    const correlation = crypto.randomUUID();
    headers.set('X-Correlation-Id', correlation);
    headers.set('Accept', accept);
    if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);
    if (typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (init.body instanceof FormData) headers.delete('Content-Type');
    const attempt = (token: string) => {
      signal.throwIfAborted();
      headers.set('Authorization', 'Bearer ' + token);
      return fetch(url, { ...init, headers: new Headers(headers), signal, cache: 'no-store', credentials: 'omit', redirect: 'error' });
    };
    try {
      const original = await this.credentials.token();
      let response = await attempt(original);
      if (response.status === 401 &&
          !response.headers.get('WWW-Authenticate')?.toLowerCase().includes('this session is no longer valid')) {
        signal.throwIfAborted();
        await response.body?.cancel();
        response = await attempt(await this.credentials.token(original));
      }
      signal.throwIfAborted();
      if (!response.ok && response.status !== 304) {
        const error = await HttpError.from(response, correlation);
        signal.throwIfAborted();
        if (response.status === 401) this.credentials.expire();
        if (response.status === 429 && (error.retryAt ?? 0) > (this.limits.get(bucket)?.retryAt ?? 0)) {
          this.limits.set(bucket, error);
        }
        throw error;
      }
      onServerDate?.(response.headers.get('date'));
      return { response, signal, correlation };
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw failure(signal, correlation);
    }
  }

  async request<T>(path: string, init: ApiOptions = {}): Promise<T> {
    const { response, signal, correlation } = await this.send(path, init, 'application/json');
    if (response.status === 204 || response.status === 205 ||
      (response.status >= 200 && response.status < 300 && !response.headers.has('content-type'))) return undefined as T;
    try {
      const result: T = await response.json();
      signal.throwIfAborted();
      return result;
    } catch (error) {
      if (error instanceof SyntaxError) throw new HttpError(response.status, 'INVALID_RESPONSE', correlation);
      throw failure(signal, correlation);
    }
  }

  page<T>(path: string, page: number, size: number, signal?: AbortSignal): Promise<Page<T>> {
    if (!Number.isSafeInteger(page) || page < 0 || !Number.isSafeInteger(size) || size <= 0) {
      throw new RangeError('Invalid pagination');
    }
    const url = endpoint(path);
    url.searchParams.set('page', String(page));
    url.searchParams.set('size', String(size));
    return this.request(url.pathname + url.search, { signal });
  }

  upload<T>(path: string, body: FormData, init: Omit<ApiOptions, 'body'> = {}) {
    return this.request<T>(path, { method: 'POST', timeoutMs: 60_000, ...init, body });
  }

  async binary(path: string, init: ApiOptions = {}) {
    const { response, signal, correlation } = await this.send(path, { timeoutMs: 60_000, ...init }, '*/*');
    try {
      const blob = response.status === 304 || response.status === 204 ? null : await response.blob();
      signal.throwIfAborted();
      return { blob, status: response.status, headers: response.headers };
    } catch { throw failure(signal, correlation); }
  }

  async *events(path: string, init: ApiOptions = {}) {
    const { response, signal, correlation } = await this.send(path, { timeoutMs: 120_000, ...init }, 'text/event-stream');
    try {
      yield* readEvents(response, signal);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw failure(signal, correlation);
    }
  }
}

function failure(signal: AbortSignal, correlation: string) {
  if (signal.aborted && signal.reason?.name !== 'TimeoutError') return signal.reason;
  const code = signal.aborted ? 'TIMEOUT' : navigator.onLine === false ? 'OFFLINE' : 'NETWORK';
  return new HttpError(0, code, correlation);
}
