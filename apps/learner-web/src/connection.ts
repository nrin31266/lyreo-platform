export async function checkConnection(signal: AbortSignal) {
  const response = await fetch('/actuator/health', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('json')) {
    throw new Error('Service unavailable');
  }
  const health: unknown = await response.json();
  if (!health || typeof health !== 'object' || !('status' in health) || health.status !== 'UP') {
    throw new Error('Service unavailable');
  }
  return Date.now();
}
