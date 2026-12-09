import assert from 'node:assert/strict';
import test from 'node:test';
import { PracticeBusyError, PracticeRecoveryError, PracticeSessionCoordinator, validPracticeRecord, type PracticeRecord } from '../practice-session-coordinator';
import { clonePractice, type GuessSession, type PracticeApi } from '../practice-types';
import { practiceIds as ids, practiceSession, practiceFeedback, practiceStart, practiceNow } from './practice-fixtures';

function harness(retry = false) {
  let record: PracticeRecord | null = null, server = practiceSession(retry), now = practiceNow, serial = 0;
  const calls: { kind: string; args: unknown[] }[] = [], hinted = new Map<string, Awaited<ReturnType<PracticeApi['hint']>>>();
  const receipts = new Map<string, Awaited<ReturnType<PracticeApi['check']>>>();
  const api: PracticeApi = {
    create: async (...args) => { calls.push({ kind: 'create', args }); return clonePractice(server); },
    get: async (...args) => { calls.push({ kind: 'get', args }); return clonePractice(server); },
    hint: async (...args) => {
      calls.push({ kind: 'hint', args });
      if (hinted.has(args[2])) return clonePractice(hinted.get(args[2])!);
      const q = server.questions[0];
      q.hintsUsed++; q.hintsRemaining--; q.revealedPositions.push(q.hintsUsed - 1); q.maskedTerm = 'apple'.slice(0, q.hintsUsed) + '*'.repeat(5 - q.hintsUsed);
      const result = { questionId: q.id, maskedTerm: q.maskedTerm, hintsUsed: q.hintsUsed, hintsRemaining: q.hintsRemaining, revealedPositions: [...q.revealedPositions] };
      hinted.set(args[2], result); return clonePractice(result);
    },
    check: async (...args) => {
      calls.push({ kind: 'check', args }); const input = args[2];
      if (retry && receipts.has(args[4]!)) return clonePractice(receipts.get(args[4]!)!);
      if (input.revision !== server.revision) throw { status: 409, code: 'STALE_REVISION' };
      if (retry) {
        const q = server.questions[0], correct = !input.giveUp && input.answer === 'apple', attemptId = args[4]!;
        assert.ok(attemptId);
        if (!input.giveUp) {
          q.attemptCount!++; q.wrongAttemptCount! += correct ? 0 : 1;
          if (q.attemptCount === 1) { q.firstAttemptCorrect = correct; q.firstAttemptHints = q.hintsUsed; }
          server.answers[q.id] = input.answer!;
        } else delete server.answers[q.id];
        q.checked = correct || input.giveUp; q.gaveUp = input.giveUp; q.latestAttemptId = attemptId; server.revision++;
        const result = { ...practiceFeedback(), learnerAnswer: input.giveUp ? null : input.answer!, correct, gaveUp: input.giveUp,
          hintsUsed: q.hintsUsed, revision: server.revision, retryAllowed: !q.checked,
          attemptCount: q.attemptCount, wrongAttemptCount: q.wrongAttemptCount, firstAttemptCorrect: q.firstAttemptCorrect,
          firstAttemptHints: q.firstAttemptHints, attemptId };
        if (q.checked) server.checkedFeedback = [result];
        else { delete (result as Partial<typeof result>).baseTerm; delete (result as Partial<typeof result>).correctAnswer; }
        receipts.set(attemptId, result); return result;
      }
      const q = server.questions[0]; q.checked = true; q.gaveUp = input.giveUp; server.revision++;
      if (!input.giveUp) server.answers[q.id] = input.answer!;
      const result = { ...practiceFeedback(), hintsUsed: q.hintsUsed, gaveUp: input.giveUp, learnerAnswer: input.giveUp ? null : input.answer!, correct: !input.giveUp && input.answer === 'apple' };
      server.checkedFeedback = [result]; return { ...result, revision: server.revision };
    },
    submit: async (...args) => {
      calls.push({ kind: 'submit', args });
      if (server.status !== 'SUBMITTED') {
        server.status = 'SUBMITTED'; server.revision++; server.submittedAt = new Date(now).toISOString();
        const f = server.checkedFeedback[0] ?? { ...practiceFeedback(), learnerAnswer: null, correct: false };
        server.result = { correctCount: f.correct ? 1 : 0, totalCount: 1, accuracyPercent: f.correct ? 100 : 0, questions: [f] };
      }
      return clonePractice(server);
    },
  };
  const storage = { read: async () => clonePractice(record), write: async (value: PracticeRecord) => { record = clonePractice(value); } };
  const create = (learner = ids.learner, backend = 'http://local') => new PracticeSessionCoordinator(learner, backend, storage, api,
    () => `90000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`, () => now);
  return { api, storage, calls, create, record: () => record, server: () => server,
    setServer: (value: GuessSession) => { server = value; }, setRecord: (value: PracticeRecord) => { record = value; }, advance: (ms: number) => { now += ms; } };
}
const failsWith = (code: string) => (error: unknown) => error instanceof PracticeRecoveryError && error.code === code;

test('start freezes its input, journals before POST and never changes revision locally', async () => {
  const h = harness(), c = h.create(), input = clonePractice(practiceStart);
  const original = h.api.create;
  h.api.create = async (...args) => { assert.equal(h.record()?.pending?.kind, 'START'); assert.deepEqual(args[0], { ...practiceStart, interactionVersion: 2 }); return original(...args); };
  const operation = c.start(input); input.limit = 99;
  await operation; assert.equal(c.current()?.revision, 1); assert.equal(h.record()?.pending, null);
  const snapshot = c.current()!; snapshot.revision = 99; assert.equal(c.current()?.revision, 1);
});
test('synchronous lock rejects double taps and cross-command races', async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart);
  let finish!: () => void; const base = h.api.hint;
  h.api.hint = (...args) => new Promise(resolve => { finish = () => { void base(...args).then(resolve); }; });
  const first = c.hint(ids.question);
  await assert.rejects(c.hint(ids.question), PracticeBusyError);
  await assert.rejects(c.check(ids.question, 'apple'), PracticeBusyError);
  await assert.rejects(c.submit(), PracticeBusyError);
  await new Promise(resolve => setTimeout(resolve, 0)); finish(); await first;
});
test('lost create response replays the same key/body after a new coordinator is constructed', async () => {
  const h = harness(), c = h.create(); const base = h.api.create; let first = true;
  h.api.create = async (...args) => { const result = await base(...args); if (first) { first = false; throw new Error('lost'); } return result; };
  await assert.rejects(c.start(practiceStart));
  await assert.rejects(c.start(practiceStart), failsWith('PENDING_OPERATION'));
  await h.create().recover();
  const calls = h.calls.filter(x => x.kind === 'create'); assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].args.slice(0, 2), calls[1].args.slice(0, 2)); assert.equal(h.record()?.pending, null);
});
for (const committed of [false, true]) test(`lost hint response, committed=${committed}: replay never consumes a second hint`, async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart); const base = h.api.hint; let first = true;
  h.api.hint = async (...args) => {
    if (first) { first = false; if (committed) await base(...args); throw new Error('lost'); }
    return base(...args);
  };
  await assert.rejects(c.hint(ids.question)); await assert.rejects(c.check(ids.question, 'apple'), failsWith('PENDING_OR_UNLOADED'));
  const replay = await h.create().recover(); assert.equal(replay.questions[0].hintsUsed, 1); assert.equal(replay.revision, 1);
});
for (const giveUp of [false, true]) test(`GET recovers a confirmed check/give-up=${giveUp} without a second POST`, async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart); const base = h.api.check;
  h.api.check = async (...args) => { await base(...args); throw new Error('lost'); };
  await assert.rejects(giveUp ? c.giveUp(ids.question) : c.check(ids.question, 'apple'));
  const next = h.create(), result = await next.recover();
  assert.equal(result.revision, 2); assert.equal(result.checkedFeedback[0].gaveUp, giveUp);
  assert.equal(h.calls.filter(c => c.kind === 'check').length, 1);
  await assert.rejects(next.check(ids.question, 'changed'), failsWith('QUESTION_LOCKED'));
});
test('an uncommitted check retry freezes answer and the original revision', async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart); const base = h.api.check; let first = true;
  h.api.check = async (...args) => { if (first) { first = false; throw new Error('offline'); } return base(...args); };
  await assert.rejects(c.check(ids.question, 'wrong'));
  assert.equal((h.record()?.pending as { answer: string }).answer, 'wrong');
  const result = await h.create().recover(); assert.equal(result.checkedFeedback[0].learnerAnswer, 'wrong'); assert.equal(result.revision, 2);
});
test('changed revision is never silently rebased or replayed; explicit fresh acknowledgement is needed', async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart);
  h.api.check = async () => { throw new Error('lost'); };
  await assert.rejects(c.check(ids.question, 'old')); h.server().revision++;
  const next = h.create(); await assert.rejects(next.recover(), failsWith('STALE_REVISION'));
  assert.equal(h.record()?.pending?.blocked, 'STALE_REVISION');
  await next.acknowledgeRejection(); assert.equal(h.record()?.pending, null); assert.equal(next.current()?.revision, 2);
});
test('lost submit response uses GET result and never submits/rewards twice', async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart); const base = h.api.submit;
  h.api.submit = async (...args) => { await base(...args); throw new Error('lost'); };
  await assert.rejects(c.submit()); const result = await h.create().recover();
  assert.equal(result.status, 'SUBMITTED'); assert.equal(result.result?.correctCount, 0);
  assert.equal(h.calls.filter(x => x.kind === 'submit').length, 1);
});
test('429 cooldown survives remount and retry uses the same hint key', async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart); const base = h.api.hint; let key: string | undefined;
  h.api.hint = async (...args) => { key = args[2]; throw { status: 429, retryAfterSeconds: 3 }; };
  await assert.rejects(c.hint(ids.question));
  const next = h.create(); await assert.rejects(next.recover(), failsWith('RETRY_AFTER')); h.advance(3000);
  h.api.hint = async (...args) => { assert.equal(args[2], key); return base(...args); };
  await next.recover(); assert.equal(h.server().questions[0].hintsUsed, 1);
});
for (const status of [400, 404, 422]) test(`definitive mutation ${status} can be acknowledged; uncertain failures cannot`, async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart);
  h.api.check = async () => { throw { status }; }; await assert.rejects(c.check(ids.question, 'x'));
  assert.equal(h.record()?.pending?.blocked, 'REJECTED'); await c.acknowledgeRejection(); assert.equal(h.record()?.pending, null);
});
for (const status of [401, 403, 500]) test(`${status} keeps an uncertain intent and blocks a new rating`, async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart);
  h.api.check = async () => { throw { status }; }; await assert.rejects(c.check(ids.question, 'x'));
  await assert.rejects(c.acknowledgeRejection(), failsWith('OUTCOME_UNCERTAIN'));
  await assert.rejects(c.giveUp(ids.question), failsWith('PENDING_OR_UNLOADED'));
});
test('a GET 404 after confirmed POST does not falsely mark the mutation rejected', async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart); const get = h.api.get;
  h.api.get = async () => { throw { status: 404 }; }; await assert.rejects(c.check(ids.question, 'apple'));
  assert.equal(h.record()?.pending?.blocked, undefined); h.api.get = get;
  await h.create().recover(); assert.equal(h.calls.filter(x => x.kind === 'check').length, 1);
});
test('storage write/read failures fail closed, including failure to acknowledge a successful POST', async () => {
  const h = harness(), c = h.create(), write = h.storage.write;
  h.storage.write = async () => { throw new Error('disk'); }; await assert.rejects(c.start(practiceStart)); assert.equal(h.calls.length, 0);
  h.storage.write = write; await c.start(practiceStart);
  h.storage.write = async value => { if (value.pending === null) throw new Error('disk'); return write(value); };
  await assert.rejects(c.check(ids.question, 'apple')); assert.equal(h.record()?.pending?.kind, 'CHECK');
  h.storage.write = write; await h.create().recover(); assert.equal(h.calls.filter(x => x.kind === 'check').length, 1);
  h.storage.read = async () => { throw new Error('disk'); }; await assert.rejects(c.start(practiceStart));
});
test('cross-learner/backend/corrupt journals are rejected without network traffic', async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart); h.calls.length = 0;
  await assert.rejects(h.create(ids.other).restore()); await assert.rejects(h.create(ids.learner, 'other-backend').restore());
  assert.equal(validPracticeRecord({ ...h.record(), pending: { kind: 'CHECK' } }, ids.learner, 'http://local'), false);
  assert.equal(h.calls.length, 0);
});
test('expired sessions and exhausted hints prevent mutations; start receipts are not replayed after their TTL', async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart);
  h.server().questions[0].hintsRemaining = 0; await c.load(ids.session);
  await assert.rejects(c.hint(ids.question), failsWith('NO_HINTS'));
  h.advance(86400000); await assert.rejects(c.submit(), failsWith('SESSION_EXPIRED'));
  const other = harness(); other.api.create = async () => { throw new Error('lost'); };
  await assert.rejects(other.create().start(practiceStart)); other.advance(86400000);
  await assert.rejects(other.create().recover(), failsWith('CREATE_RECEIPT_EXPIRED'));
});
test('logout invalidation and background cancellation reject late responses and preserve uncertain intents', async () => {
  for (const purge of [false, true]) {
    const h = harness(), c = h.create(); await c.start(practiceStart);
    let finish!: () => void; const hint = h.api.hint;
    h.api.hint = (...args) => new Promise(resolve => { finish = () => { void hint(...args).then(resolve); }; });
    const operation = c.hint(ids.question); await new Promise(resolve => setTimeout(resolve, 0));
    if (purge) c.invalidate(); else c.suspend(); finish(); await assert.rejects(operation);
    assert.equal(c.current(), null); assert.equal(h.record()?.pending?.kind, 'HINT');
  }
});
test('slice coverage is checked against the returned session without silently accepting a partial curriculum item', async () => {
  const h = harness(), c = h.create();
  await assert.rejects(c.start({ ...practiceStart, entryIds: [ids.other] }), failsWith('INCOMPLETE_SCOPE'));
  assert.equal(c.current(), null); assert.equal(h.record()?.sessionId, ids.session);
  await assert.rejects(h.create().restore(), failsWith('INCOMPLETE_SCOPE'));
});

test('suspending during a disk write cannot resurrect a session or send a mutation', async () => {
  for (const loading of [false, true]) {
    const h = harness(), c = h.create();
    if (!loading) await c.start(practiceStart);
    const write = h.storage.write;
    let release!: () => void, entered!: () => void;
    const waiting = new Promise<void>(resolve => { entered = resolve; });
    h.storage.write = async value => {
      entered(); await new Promise<void>(resolve => { release = resolve; }); await write(value);
    };
    const count = h.calls.length;
    const operation = loading ? c.load(ids.session) : c.hint(ids.question);
    await waiting; c.suspend(); release();
    await assert.rejects(operation, failsWith('SESSION_SUSPENDED'));
    assert.equal(c.current(), null);
    assert.equal(h.calls.length, count + (loading ? 1 : 0));
    assert.equal(h.record()?.pending?.kind, loading ? undefined : 'HINT');
  }
});

test('only an expired create with unknown identity can be explicitly abandoned without replay', async () => {
  const h = harness(), c = h.create();
  h.api.create = async () => { throw new Error('lost'); };
  await assert.rejects(c.start(practiceStart));
  await assert.rejects(c.abandonExpiredCreate(), failsWith('OUTCOME_UNCERTAIN'));
  h.advance(86400000);
  await c.abandonExpiredCreate();
  assert.equal(h.record()?.pending, null); assert.equal(h.record()?.sessionId, null);
  assert.equal(c.current(), null);
  await assert.rejects(c.abandonExpiredCreate(), failsWith('OUTCOME_UNCERTAIN'));
});

for (const code of ['STALE_REVISION', 'STATE_CONFLICT', 'SESSION_EXPIRED', 'IDEMPOTENCY_CONFLICT']) {
  test(`known 409 ${code} requires acknowledgement and cannot silently retry`, async () => {
    const h = harness(), c = h.create(); await c.start(practiceStart);
    h.api.check = async () => { throw { status: 409, code }; };
    await assert.rejects(c.check(ids.question, 'wrong'));
    assert.equal(h.record()?.pending?.blocked, code);
    await assert.rejects(c.recover(), failsWith(code));
    await c.acknowledgeRejection(); assert.equal(h.record()?.pending, null);
  });
}

test('failed recovery GET never resends an uncertain mutation', async () => {
  const h = harness(), c = h.create(); await c.start(practiceStart);
  h.api.check = async () => { throw new Error('lost'); };
  await assert.rejects(c.check(ids.question, 'apple'));
  h.calls.length = 0; h.api.get = async () => { throw { status: 503 }; };
  await assert.rejects(h.create().recover()); assert.equal(h.calls.length, 0);
  assert.equal(h.record()?.pending?.kind, 'CHECK');
});

for (const committed of [false, true]) test(`retry wrong Check lost response committed=${committed} replays one key across restart`, async () => {
  const h = harness(true), c = h.create(); await c.start(practiceStart); const base = h.api.check; let lost = true;
  h.api.check = async (...args) => { if (lost) { lost = false; if (committed) await base(...args); throw new Error('timeout'); } return base(...args); };
  await assert.rejects(c.check(ids.question, 'wrong'));
  const frozen = clonePractice(h.record()!.pending)!;
  const restored = await h.create().recover();
  assert.equal(restored.questions[0].checked, false); assert.equal(restored.questions[0].attemptCount, 1);
  assert.equal(restored.revision, 2); assert.equal(restored.checkedFeedback.length, 0);
  const calls = h.calls.filter(c => c.kind === 'check');
  for (const call of calls) assert.equal(call.args[4], frozen.kind === 'CHECK' ? frozen.key : undefined);
  const current = h.create(); await current.load(ids.session); await current.hint(ids.question);
  assert.equal(current.current()!.questions[0].attemptCount, 1);
  await current.check(ids.question, 'apple');
  assert.equal(current.current()!.questions[0].attemptCount, 2);
  assert.equal(current.current()!.questions[0].firstAttemptCorrect, false);
});
test('retry recovery never rolls back GET when another device has advanced beyond the receipt', async () => {
  const h = harness(true), c = h.create(); await c.start(practiceStart); const base = h.api.check;
  h.api.check = async (...args) => { const result = await base(...args); throw new Error('lost'); };
  await assert.rejects(c.check(ids.question, 'wrong')); h.api.check = base;
  h.server().revision = 4; // another accepted operation, newer than our receipt
  const result = await h.create().recover();
  assert.equal(result.revision, 4); assert.equal(result.questions[0].attemptCount, 1);
});
test('retry recovery after receipt TTL never creates a new Check intent', async () => {
  const h = harness(true), c = h.create(); await c.start(practiceStart);
  h.api.check = async () => { throw new Error('offline'); };
  await assert.rejects(c.check(ids.question, 'wrong')); h.advance(86400000);
  await assert.rejects(h.create().recover(), failsWith('SESSION_EXPIRED'));
  assert.equal(h.record()!.pending!.blocked, 'SESSION_EXPIRED');
});

test('a pre-upgrade pending START keeps its legacy version and original key on replay', async () => {
  const h = harness();
  h.setRecord({ version: 1, learnerId: ids.learner, backend: 'http://local', sessionId: null,
    pending: { kind: 'START', input: practiceStart, key: ids.key, createdAt: practiceNow } });
  await h.create().recover();
  const call = h.calls.find(c => c.kind === 'create')!;
  assert.equal((call.args[0] as { interactionVersion: number }).interactionVersion, 1);
  assert.equal(call.args[1], ids.key);
});
