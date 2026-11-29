import type { SessionEndReason } from './session-events';

export type SessionStatus = 'bootstrapping' | 'authenticated' | 'unauthenticated';

export type SessionSnapshot = {
  status: SessionStatus;
};

export type PersistentSession = {
  refreshToken: string;
  idToken?: string;
};

export type TokenSet = {
  accessToken: string;
  expiresIn?: number;
  issuedAt: number;
  refreshToken?: string;
  idToken?: string;
};

export type SessionStorage = {
  read: () => Promise<PersistentSession | null>;
  write: (session: PersistentSession) => Promise<void>;
  clear: () => Promise<void>;
  clearLegacyAccessToken: () => Promise<void>;
};

type SessionManagerDependencies = {
  storage: SessionStorage;
  refreshTokens: (refreshToken: string) => Promise<TokenSet>;
  isAccessTokenFresh: (token: TokenSet) => boolean;
  onAccessRejected?: (
    error: SessionAccessRejectedError,
    invalidate: () => Promise<void>,
  ) => Promise<void>;
};

export type BootstrapResult = 'empty' | 'restored' | 'invalid' | 'unavailable';

export class SessionUnavailableError extends Error {
  override readonly cause: unknown;

  constructor(cause: unknown) {
    super('The identity service is temporarily unavailable');
    this.name = 'SessionUnavailableError';
    this.cause = cause;
  }
}

export class SessionAccessRejectedError extends Error {
  constructor(
    readonly reason: Exclude<SessionEndReason, 'logout'>,
    cause: unknown,
  ) {
    super('The learner session can no longer be used', { cause });
    this.name = 'SessionAccessRejectedError';
  }
}

export class SessionManager {
  private readonly dependencies: SessionManagerDependencies;
  private readonly listeners = new Set<(snapshot: SessionSnapshot) => void>();
  private snapshot: SessionSnapshot = { status: 'bootstrapping' };
  private accessSession: TokenSet | null = null;
  private persistentSession: PersistentSession | null = null;
  private refreshInFlight: Promise<string | null> | null = null;
  private bootstrapInFlight: Promise<BootstrapResult> | null = null;
  private generation = 0;
  private storageMutation: Promise<void> = Promise.resolve();

  constructor(dependencies: SessionManagerDependencies) {
    this.dependencies = dependencies;
  }

  getSnapshot(): SessionSnapshot {
    return this.snapshot;
  }

  getIdToken(): string | undefined {
    return this.persistentSession?.idToken;
  }

  getRefreshToken(): string | undefined {
    return this.persistentSession?.refreshToken;
  }

  subscribe(listener: (snapshot: SessionSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  bootstrap(): Promise<BootstrapResult> {
    if (this.bootstrapInFlight) return this.bootstrapInFlight;
    const operation = this.performBootstrap();
    this.bootstrapInFlight = operation;
    const clear = () => {
      if (this.bootstrapInFlight === operation) this.bootstrapInFlight = null;
    };
    void operation.then(clear, clear);
    return operation;
  }

  async acceptTokenSet(tokens: TokenSet, expectedGeneration?: number): Promise<string> {
    const generation = expectedGeneration ?? ++this.generation;
    if (generation !== this.generation) throw new Error('Session operation was superseded');
    const refreshToken = tokens.refreshToken ?? this.persistentSession?.refreshToken;
    if (!refreshToken) {
      await this.invalidate();
      throw new Error('The token response did not include a refresh token');
    }

    const persistentSession: PersistentSession = {
      refreshToken,
      idToken: tokens.idToken ?? this.persistentSession?.idToken,
    };

    try {
      await this.scheduleStorageMutation(async () => {
        if (generation !== this.generation) throw new Error('Session operation was superseded');
        await this.dependencies.storage.write(persistentSession);
      });
    } catch (error) {
      if (generation === this.generation) await this.invalidate();
      throw error;
    }
    if (generation !== this.generation) throw new Error('Session operation was superseded');

    this.persistentSession = persistentSession;
    this.accessSession = tokens;
    this.updateSnapshot('authenticated');
    return tokens.accessToken;
  }

  async getValidAccessToken(): Promise<string | null> {
    if (this.accessSession && this.dependencies.isAccessTokenFresh(this.accessSession)) {
      return this.accessSession.accessToken;
    }
    return this.refreshSession();
  }

  refreshSession(failedAccessToken?: string): Promise<string | null> {
    if (
      failedAccessToken !== undefined
      && this.accessSession
      && this.accessSession.accessToken !== failedAccessToken
    ) {
      return Promise.resolve(this.accessSession.accessToken);
    }
    if (this.refreshInFlight) return this.refreshInFlight;
    const operation = this.performRefresh();
    this.refreshInFlight = operation;
    const clear = () => {
      if (this.refreshInFlight === operation) this.refreshInFlight = null;
    };
    void operation.then(clear, clear);
    return operation;
  }

  async invalidate(): Promise<void> {
    this.generation += 1;
    this.refreshInFlight = null;
    this.accessSession = null;
    this.persistentSession = null;
    this.updateSnapshot('unauthenticated');
    await this.scheduleStorageMutation(() => this.dependencies.storage.clear());
  }

  suspend(): void {
    this.generation += 1;
    this.refreshInFlight = null;
    this.accessSession = null;
    this.persistentSession = null;
    this.updateSnapshot('unauthenticated');
  }

  private async performBootstrap(): Promise<BootstrapResult> {
    const generation = this.generation;
    this.updateSnapshot('bootstrapping');
    await this.dependencies.storage.clearLegacyAccessToken();
    const persisted = await this.dependencies.storage.read();
    if (generation !== this.generation) return 'empty';
    if (!persisted?.refreshToken) {
      await this.invalidate();
      return 'empty';
    }

    this.persistentSession = persisted;
    let accessToken: string | null;
    try {
      accessToken = await this.refreshSession();
    } catch (error) {
      if (error instanceof SessionAccessRejectedError && error.reason === 'expired') {
        return 'invalid';
      }
      if (error instanceof SessionUnavailableError) return 'unavailable';
      throw error;
    }
    return accessToken ? 'restored' : 'unavailable';
  }

  private async performRefresh(): Promise<string | null> {
    const generation = this.generation;
    const refreshToken = this.persistentSession?.refreshToken;
    if (!refreshToken) {
      return null;
    }

    try {
      const tokens = await this.dependencies.refreshTokens(refreshToken);
      if (generation !== this.generation) return null;
      return await this.acceptTokenSet(tokens, generation);
    } catch (error) {
      if (generation !== this.generation) return null;
      if (error instanceof SessionAccessRejectedError) {
        if (this.dependencies.onAccessRejected) {
          await this.dependencies.onAccessRejected(error, () => this.invalidate());
        } else {
          await this.invalidate();
        }
        throw error;
      }
      this.accessSession = null;
      if (this.snapshot.status !== 'authenticated') {
        this.updateSnapshot('unauthenticated');
      }
      throw new SessionUnavailableError(error);
    }
  }

  private scheduleStorageMutation(operation: () => Promise<void>): Promise<void> {
    const next = this.storageMutation.then(operation);
    this.storageMutation = next.catch(() => undefined);
    return next;
  }

  private updateSnapshot(status: SessionStatus): void {
    if (this.snapshot.status === status) return;
    this.snapshot = { status };
    for (const listener of this.listeners) listener(this.snapshot);
  }
}
