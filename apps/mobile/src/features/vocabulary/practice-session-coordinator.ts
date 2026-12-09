import { clonePractice, isPracticeId, normalizeGuessStart, PracticeContractError,
  type GuessSession, type GuessStartInput, type PracticeApi } from './practice-types';

type Intent =
  | { kind: 'START'; interactionVersion?: 1 | 2; input: GuessStartInput; key: string }
  | { kind: 'HINT'; questionId: string; key: string }
  | { kind: 'CHECK'; key?: string; questionId: string; revision: number; giveUp: boolean; answer?: string }
  | { kind: 'SUBMIT'; revision: number; key: string };
export type PracticePending = Intent & {
  createdAt: number; retryAt?: number; blocked?: 'REJECTED' | 'STALE_REVISION' | 'STATE_CONFLICT' | 'SESSION_EXPIRED' | 'IDEMPOTENCY_CONFLICT';
};
export type PracticeRecord = {
  version: 1; learnerId: string; backend: string; sessionId: string | null;
  launch?: GuessStartInput; pending: PracticePending | null;
};
export type PracticeStorage = { read(): Promise<PracticeRecord | null>; write(record: PracticeRecord): Promise<void> };
export class PracticeBusyError extends Error {}
export class PracticeRecoveryError extends Error {
  constructor(readonly code: string) { super(code); }
}
const DAY_MS = 24 * 60 * 60 * 1000;
const conflicts = ['STALE_REVISION', 'STATE_CONFLICT', 'SESSION_EXPIRED', 'IDEMPOTENCY_CONFLICT'] as const;

export function validPracticeRecord(value: unknown, learnerId: string, backend: string): value is PracticeRecord {
  const v = value as PracticeRecord;
  if (!v || v.version !== 1 || v.learnerId !== learnerId || v.backend !== backend || !(v.sessionId === null || isPracticeId(v.sessionId))) return false;
  try {
    if (v.launch) normalizeGuessStart(v.launch);
    const p = v.pending;
    if (p === null) return true;
    if (!p || !Number.isFinite(p.createdAt) || p.createdAt < 0 || (p.retryAt !== undefined && !Number.isFinite(p.retryAt))
      || (p.blocked !== undefined && !['REJECTED', ...conflicts].includes(p.blocked))) return false;
    if (p.kind === 'START') { normalizeGuessStart(p.input); return isPracticeId(p.key) && (p.interactionVersion === undefined || [1, 2].includes(p.interactionVersion)); }
    if (!v.sessionId) return false;
    if (p.kind === 'HINT') return isPracticeId(p.questionId) && isPracticeId(p.key);
    if (!Number.isSafeInteger(p.revision) || p.revision < 1) return false;
    if (p.kind === 'SUBMIT') return isPracticeId(p.key);
    return p.kind === 'CHECK' && (p.key === undefined || isPracticeId(p.key)) && isPracticeId(p.questionId) && typeof p.giveUp === 'boolean'
      && (p.giveUp ? p.answer === undefined : typeof p.answer === 'string' && p.answer.length <= 500);
  } catch { return false; }
}

/** One instance per learner/backend, with a synchronous command lock and durable intent before POST. */
export class PracticeSessionCoordinator {
  private busy = false;
  private disposed = false;
  private controller: AbortController | null = null;
  private session: GuessSession | null = null;
  constructor(readonly learnerId: string, readonly backend: string, private storage: PracticeStorage,
    private api: PracticeApi, private key: () => string, private now = Date.now) {}

  /** Rebind to the live provider after Activity/provider recreation without losing the durable intent. */
  useApi(api: PracticeApi) { this.api = api; }
  current() { return this.session ? clonePractice(this.session) : null; }
  isBusy() { return this.busy; }
  /** Read the durable journal without a network request, including when GET recovery fails. */
  inspect() { return this.exclusive(async () => this.read()); }
  invalidate() { this.disposed = true; this.controller?.abort(); this.session = null; }
  /** Navigation/background cancellation is not proof that a server transaction was cancelled. */
  suspend() { this.controller?.abort(); this.session = null; }
  /** Clear a stored sessionId after the session was discarded or switched away from GUESS_WORD. */
  clearSessionId(sessionId: string) {
    return this.exclusive(async () => {
      const record = await this.read();
      if (!record || record.sessionId !== sessionId) return;
      await this.write({ ...record, sessionId: null, pending: null });
      if (this.session?.id === sessionId) {
        this.session = null;
      }
    });
  }

  restore() {
    return this.exclusive(async signal => {
      const record = await this.read();
      if (!record || (!record.sessionId && !record.pending)) { this.session = null; return null; }
      if (!record.sessionId) { this.session = null; return { session: null, pending: record.pending }; }
      const session = await this.fetch(record.sessionId, signal);
      this.assertCoverage(session, record.launch);
      this.session = session;
      return { session: clonePractice(session), pending: clonePractice(record.pending) };
    });
  }
  load(sessionId: string) {
    return this.exclusive(async signal => {
      if (!isPracticeId(sessionId)) throw new PracticeContractError();
      const record = await this.read();
      if (record?.pending) throw new PracticeRecoveryError('PENDING_OPERATION');
      const session = await this.fetch(sessionId, signal);
      this.assertCoverage(session, record?.sessionId === sessionId ? record.launch : undefined);
      await this.write({ version: 1, learnerId: this.learnerId, backend: this.backend, sessionId, pending: null,
        ...(record?.sessionId === sessionId && record.launch ? { launch: record.launch } : {}) });
      this.session = session;
      return clonePractice(session);
    });
  }
  start(input: GuessStartInput) {
    return this.exclusive(async signal => {
      const normalized = normalizeGuessStart(input);
      if ((await this.read())?.pending) throw new PracticeRecoveryError('PENDING_OPERATION');
      const record: PracticeRecord = { version: 1, learnerId: this.learnerId, backend: this.backend, sessionId: null,
        launch: normalized, pending: { kind: 'START', interactionVersion: 2, input: normalized, key: this.newKey(), createdAt: this.now() } };
      await this.write(record);
      this.session = null;
      return this.send(record, signal);
    });
  }
  hint(questionId: string) { return this.begin(questionId, q => {
    if (q.hintsRemaining === 0) throw new PracticeRecoveryError('NO_HINTS');
    return { kind: 'HINT', questionId, key: this.newKey(), createdAt: this.now() };
  }); }
  check(questionId: string, answer: string) {
    if (typeof answer !== 'string' || answer.length > 500) return Promise.reject(new PracticeContractError());
    return this.begin(questionId, () => ({ kind: 'CHECK', ...(this.session!.interactionVersion === 2 ? { key: this.newKey() } : {}), questionId, answer, giveUp: false, revision: this.session!.revision, createdAt: this.now() }));
  }
  giveUp(questionId: string) { return this.begin(questionId, () => ({ kind: 'CHECK', ...(this.session!.interactionVersion === 2 ? { key: this.newKey() } : {}), questionId, giveUp: true, revision: this.session!.revision, createdAt: this.now() })); }
  submit() {
    return this.exclusive(async signal => {
      const record = await this.openRecord();
      return this.persistAndSend(record, { kind: 'SUBMIT', revision: this.session!.revision, key: this.newKey(), createdAt: this.now() }, signal);
    });
  }
  /** Explicit recovery only: reconcile GET before replaying an immutable mutation. */
  recover() {
    return this.exclusive(async signal => {
      const record = await this.read(), p = record?.pending;
      if (!record || !p) throw new PracticeRecoveryError('NO_PENDING_OPERATION');
      if (p.blocked) throw new PracticeRecoveryError(p.blocked);
      if ((p.retryAt ?? 0) > this.now()) throw new PracticeRecoveryError('RETRY_AFTER');
      if (p.kind === 'START' && !record.sessionId) {
        if (this.now() - p.createdAt >= DAY_MS) throw new PracticeRecoveryError('CREATE_RECEIPT_EXPIRED');
        return this.send(record, signal);
      }
      const session = await this.fetch(record.sessionId!, signal);
      this.assertCoverage(session, record.launch);
      this.session = session;
      if (p.kind === 'CHECK' && session.interactionVersion === 2) {
        if (!p.key) throw new PracticeRecoveryError('INVALID_PENDING_STORE');
        // Even OPEN/wrong may have committed. Replay the immutable receipt before any revision decision.
        // GET remains authoritative after replay, including when another device advanced further.
        if (this.now() - p.createdAt >= DAY_MS || session.status === 'EXPIRED') {
          await this.write({ ...record, pending: { ...p, blocked: 'SESSION_EXPIRED' } });
          throw new PracticeRecoveryError('SESSION_EXPIRED');
        }
        return this.send(record, signal);
      }
      if (session.status !== 'OPEN') return this.finish(record, session);
      if (p.kind === 'START') return this.finish(record, session);
      const q = 'questionId' in p ? session.questions.find(q => q.id === p.questionId) : undefined;
      if (q?.checked) return this.finish(record, session);
      if ('revision' in p && p.revision !== session.revision) {
        await this.write({ ...record, pending: { ...p, blocked: 'STALE_REVISION' } });
        throw new PracticeRecoveryError('STALE_REVISION');
      }
      // A changed hint count alone cannot identify our request when another device also asked for a hint.
      // Replaying the original key proves the outcome without consuming a second hint.
      return this.send(record, signal);
    });
  }
  /** Only a definitive rejection can be dismissed; unknown network outcomes stay pending. */
  acknowledgeRejection() {
    return this.exclusive(async signal => {
      const record = await this.read(), p = record?.pending;
      if (!record || !p?.blocked) throw new PracticeRecoveryError('OUTCOME_UNCERTAIN');
      if (record.sessionId) {
        try { this.session = await this.fetch(record.sessionId, signal); }
        catch (error) {
          if ((error as { status?: number }).status !== 404) throw error;
          this.session = null;
        }
      }
      if (record.sessionId) await this.write({ ...record, pending: null });
      else await this.write({ ...record, pending: null, sessionId: null });
      return this.current();
    });
  }
  abandonExpiredCreate() {
    return this.exclusive(async () => {
      const record = await this.read();
      if (!record || record.sessionId || record.pending?.kind !== 'START'
        || this.now() - record.pending.createdAt < DAY_MS) throw new PracticeRecoveryError('OUTCOME_UNCERTAIN');
      await this.write({ ...record, pending: null });
      this.session = null;
    });
  }
  private begin(questionId: string, intent: (q: GuessSession['questions'][number]) => PracticePending) {
    return this.exclusive(async signal => {
      const record = await this.openRecord();
      const q = this.session!.questions.find(q => q.id === questionId);
      if (!q || q.checked || q.gaveUp) throw new PracticeRecoveryError('QUESTION_LOCKED');
      return this.persistAndSend(record, intent(q), signal);
    });
  }
  private async openRecord() {
    const record = await this.read();
    if (!record || record.pending || !this.session || record.sessionId !== this.session.id) throw new PracticeRecoveryError('PENDING_OR_UNLOADED');
    if (this.session.status !== 'OPEN' || Date.parse(this.session.expiresAt) <= this.now()) throw new PracticeRecoveryError('SESSION_EXPIRED');
    return record;
  }
  private async persistAndSend(record: PracticeRecord, pending: PracticePending, signal: AbortSignal) {
    const next = { ...record, pending };
    await this.write(next);
    return this.send(next, signal);
  }
  private async send(record: PracticeRecord, signal: AbortSignal): Promise<GuessSession> {
    this.assertActive(signal);
    const p = record.pending!;
    let mutationConfirmed = false;
    try {
      let response: GuessSession | undefined;
      if (p.kind === 'START') {
        response = await this.api.create({ ...p.input, interactionVersion: p.interactionVersion ?? 1 }, p.key, signal);
        this.assertActive(signal);
        record = { ...record, sessionId: response.id };
        await this.write(record); // Retain the new identity even if the following read fails.
      } else if (p.kind === 'HINT') await this.api.hint(record.sessionId!, p.questionId, p.key, signal);
      else if (p.kind === 'CHECK') await this.api.check(record.sessionId!, p.questionId,
        { revision: p.revision, giveUp: p.giveUp, ...(p.giveUp ? {} : { answer: p.answer }) }, signal, p.key);
      else response = await this.api.submit(record.sessionId!, p.revision, p.key, signal);
      mutationConfirmed = true;
      this.assertActive(signal);
      // Never overwrite state with an old start/hint receipt or locally increment revision.
      const current = response?.status === 'SUBMITTED' ? response : await this.fetch(record.sessionId!, signal);
      return await this.finish(record, current);
    } catch (error) {
      this.assertActive(signal);
      // A failed GET/storage write after a successful POST does not reject that mutation.
      if (!mutationConfirmed) {
        const failure = error as { status?: number; code?: string; retryAfterSeconds?: number };
        const blocked = failure.status === 409 && conflicts.includes(failure.code as typeof conflicts[number])
          ? failure.code as typeof conflicts[number] : [400, 404, 422].includes(failure.status ?? 0) ? 'REJECTED' : undefined;
        if (blocked || failure.status === 429) await this.write({ ...record, pending: { ...p, ...(blocked ? { blocked } : {}),
          ...(failure.status === 429 ? { retryAt: this.now() + Math.max(1, failure.retryAfterSeconds ?? 1) * 1000 } : {}) } });
      }
      throw error;
    }
  }
  private async finish(record: PracticeRecord, session: GuessSession) {
    this.assertActive();
    if (record.sessionId && record.sessionId !== session.id) throw new PracticeContractError();
    await this.write({ ...record, sessionId: session.id, pending: null });
    this.assertCoverage(session, record.launch);
    this.session = session;
    return clonePractice(session);
  }
  private assertCoverage(session: GuessSession, launch?: GuessStartInput) {
    if (!launch) return;
    if ((launch.scope.type === 'UNIT' ? session.unitId : session.packId) !== launch.scope.id
      || (launch.scope.type === 'PACK' && session.unitId !== null) || session.questions.length > launch.limit) throw new PracticeContractError();
    if (launch.entryIds) {
      const actual = new Set(session.questions.map(q => q.entryId));
      if (actual.size !== launch.entryIds.length || launch.entryIds.some(id => !actual.has(id))) throw new PracticeRecoveryError('INCOMPLETE_SCOPE');
    }
  }
  private async fetch(id: string, signal: AbortSignal) {
    const session = await this.api.get(id, signal);
    this.assertActive(signal);
    if (session.id !== id) throw new PracticeContractError();
    return session;
  }
  private async read() {
    const record = await this.storage.read(); this.assertActive();
    if (record && !validPracticeRecord(record, this.learnerId, this.backend)) throw new PracticeRecoveryError('INVALID_PENDING_STORE');
    return record ? clonePractice(record) : null;
  }
  private async write(record: PracticeRecord) {
    this.assertActive();
    if (!validPracticeRecord(record, this.learnerId, this.backend)) throw new PracticeRecoveryError('INVALID_PENDING_STORE');
    await this.storage.write(clonePractice(record)); this.assertActive();
  }
  private newKey() { const key = this.key(); if (!isPracticeId(key)) throw new PracticeContractError(); return key; }
  private assertActive(signal?: AbortSignal) {
    if (this.disposed || signal?.aborted || this.controller?.signal.aborted) throw new PracticeRecoveryError('SESSION_SUSPENDED');
  }
  private exclusive<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.busy) return Promise.reject(new PracticeBusyError());
    if (this.disposed) return Promise.reject(new PracticeRecoveryError('SESSION_ENDED'));
    this.busy = true;
    const controller = new AbortController(); this.controller = controller;
    return work(controller.signal).finally(() => { this.controller = null; this.busy = false; });
  }
}
