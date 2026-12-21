import type { User, UserManager } from 'oidc-client-ts';
import type { Credentials } from '@/api/client';

export class SessionCredentials implements Credentials {
  private refresh?: Promise<string>;
  private controller = new AbortController();
  readonly signal = this.controller.signal;

  constructor(
    private user: User,
    private readonly manager: Pick<UserManager, 'signinSilent' | 'removeUser'>,
    private readonly onExpired: () => void,
  ) {}

  close() { this.controller.abort(); }

  expire() {
    if (this.signal.aborted) return;
    this.close();
    void this.manager.removeUser();
    this.onExpired();
  }

  async token(rejected?: string): Promise<string> {
    this.signal.throwIfAborted();
    if (this.refresh) return this.refresh;
    if (this.user.access_token !== rejected && (this.user.expires_in ?? 0) > 30) return this.user.access_token;
    this.refresh = this.renew().finally(() => { this.refresh = undefined; });
    return this.refresh;
  }

  private async renew() {
    try {
      const renewed = this.user.refresh_token ? await this.manager.signinSilent() : null;
      if (this.signal.aborted) {
        await this.manager.removeUser();
        this.signal.throwIfAborted();
      }
      if (!renewed?.access_token || renewed.profile.sub !== this.user.profile.sub) {
        this.expire();
        throw new Error('Session ended');
      }
      this.user = renewed;
      return renewed.access_token;
    } catch (error) {
      // Keep the retry path available on transport failures.
      if (error && typeof error === 'object' && 'error' in error &&
        ['invalid_grant', 'login_required', 'invalid_token'].includes(String(error.error))) this.expire();
      throw error;
    }
  }
}
