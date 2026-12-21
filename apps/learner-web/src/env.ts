// Vite proxy configuration only. Browser requests always use the current origin.
export function coreOrigin(env: Record<string, string | undefined>) {
  const value = env.VITE_CORE_ORIGIN ?? 'http://localhost:8080';
  if (URL.canParse(value)) {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && url.href === url.origin + '/') {
      return url.origin;
    }
  }
  throw new Error('VITE_CORE_ORIGIN must be a public HTTP(S) origin without credentials or a path.');
}

export function learnerIssuer(value = import.meta.env.VITE_KEYCLOAK_ISSUER ?? 'http://localhost:8081/realms/lyreo') {
  if (URL.canParse(value)) {
    const url = new URL(value);
    const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol === 'https:' || local) && !url.username && !url.password &&
        !url.search && !url.hash && /\/realms\/[\w.-]+$/.test(url.pathname)) return url.href;
  }
  throw new Error('VITE_KEYCLOAK_ISSUER must identify a Keycloak realm over HTTPS or loopback HTTP.');
}
