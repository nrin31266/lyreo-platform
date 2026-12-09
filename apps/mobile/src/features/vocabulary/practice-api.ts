import type { ApiClient } from '@/api/client';
import { PracticeContractError, clonePractice, isPracticeId, normalizeGuessStart,
  type GuessSession, type PracticeApi, type PracticeFeedback } from './practice-types';

const integer = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
const nullableText = (v: unknown) => v === null || typeof v === 'string';
function validAttempts(q: { attemptCount?: number | null; wrongAttemptCount?: number | null; firstAttemptCorrect?: boolean | null; firstAttemptHints?: number | null }, terminal: boolean, gaveUp: boolean) {
  const { attemptCount: n, wrongAttemptCount: w, firstAttemptCorrect: first, firstAttemptHints: hints } = q;
  return integer(n) && integer(w) && n! >= w! && n! - w! === (terminal && !gaveUp ? 1 : 0)
    && (n === 0 ? first === null && hints === null : typeof first === 'boolean' && integer(hints) && first === (w === 0));
}
function feedback(f: PracticeFeedback) {
  return f && isPracticeId(f.questionId) && isPracticeId(f.entryId) && (f.unitId === null || isPracticeId(f.unitId))
    && typeof f.prompt === 'string' && typeof f.baseTerm === 'string' && typeof f.correctAnswer === 'string'
    && nullableText(f.learnerAnswer) && typeof f.correct === 'boolean' && typeof f.gaveUp === 'boolean'
    && !(f.correct && f.gaveUp) && integer(f.hintsUsed);
}
/** Reject malformed/revealing payloads before they enter query caches or presentation. */
export function readGuessSession(value: unknown): GuessSession {
  const s = value as GuessSession;
  if (!s || !isPracticeId(s.id) || !isPracticeId(s.packId) || !(s.unitId === null || isPracticeId(s.unitId))
    || (s.interactionVersion !== undefined && ![1, 2].includes(s.interactionVersion))
    || s.mode !== 'GUESS_WORD' || !['OPEN', 'SUBMITTED', 'EXPIRED'].includes(s.status) || !integer(s.revision) || s.revision < 1
    || !date(s.createdAt) || !date(s.expiresAt) || Date.parse(s.expiresAt) <= Date.parse(s.createdAt)
    || !(s.submittedAt === null || date(s.submittedAt)) || typeof s.unitTitle !== 'string'
    || !Array.isArray(s.questions) || !s.questions.length || s.questions.length > 100 || !Array.isArray(s.checkedFeedback)
    || !s.answers || typeof s.answers !== 'object' || Array.isArray(s.answers)) throw new PracticeContractError();
  const ids = new Set<string>();
  for (const q of s.questions) {
    if (!q || !isPracticeId(q.id) || ids.has(q.id) || !isPracticeId(q.entryId) || !(q.unitId === null || isPracticeId(q.unitId))
      || (s.unitId !== null && q.unitId !== s.unitId) || q.mode !== 'GUESS_WORD' || typeof q.prompt !== 'string'
      || !nullableText(q.secondaryPrompt) || !nullableText(q.pos) || !nullableText(q.clozeSentence) || !nullableText(q.exampleVi)
      || !(q.imageId === null || isPracticeId(q.imageId)) || typeof q.maskedTerm !== 'string'
      || !integer(q.maxHints) || !integer(q.hintsUsed) || !integer(q.hintsRemaining) || q.hintsUsed + q.hintsRemaining !== q.maxHints
      || !Array.isArray(q.revealedPositions) || q.revealedPositions.length !== q.hintsUsed
      || q.revealedPositions.some((n, i, list) => !integer(n) || n >= q.maskedTerm.length || (i > 0 && list[i - 1] >= n))
      || typeof q.checked !== 'boolean' || typeof q.gaveUp !== 'boolean' || (q.gaveUp && !q.checked)
      || [q.ipaUk, q.ipaUs, q.audioId, q.ukAudioId, q.usAudioId, q.options, q.scrambledLetters].some(v => v !== null)
      || 'correctAnswer' in q || 'baseTerm' in q || 'term' in q) throw new PracticeContractError();
    if (s.interactionVersion === 2 && (!validAttempts(q, q.checked, q.gaveUp)
      || (q.latestAttemptId !== null && (typeof q.latestAttemptId !== 'string' || !q.latestAttemptId || q.latestAttemptId.length > 128))
      || ((q.attemptCount! > 0 || q.gaveUp) !== (q.latestAttemptId !== null)))) throw new PracticeContractError();
    ids.add(q.id);
  }
  if (Object.entries(s.answers).some(([id, answer]) => !ids.has(id) || typeof answer !== 'string' || answer.length > 500)) throw new PracticeContractError();
  const seen = new Set<string>();
  for (const f of s.checkedFeedback) {
    const q = s.questions.find(q => q.id === f?.questionId);
    if (!feedback(f) || !q?.checked || q.entryId !== f.entryId || q.unitId !== f.unitId || seen.has(f.questionId)
      || q.gaveUp !== f.gaveUp || q.hintsUsed !== f.hintsUsed || (s.answers[f.questionId] ?? null) !== f.learnerAnswer) throw new PracticeContractError();
    seen.add(f.questionId);
  }
  if (s.questions.some(q => q.checked && !seen.has(q.id))) throw new PracticeContractError();
  if (s.status === 'SUBMITTED') {
    const r = s.result;
    if (!s.submittedAt || !r || !integer(r.correctCount) || r.totalCount !== s.questions.length || r.correctCount > r.totalCount
      || !integer(r.accuracyPercent) || r.accuracyPercent > 100 || !Array.isArray(r.questions) || r.questions.length !== r.totalCount
      || new Set(r.questions.map(f => f.questionId)).size !== r.totalCount
      || r.questions.some(f => !feedback(f) || !s.questions.some(q => q.id === f.questionId && q.entryId === f.entryId))
      || r.questions.filter(f => f.correct).length !== r.correctCount) throw new PracticeContractError();
  } else if (s.result !== null || s.submittedAt !== null) throw new PracticeContractError();
  if (s.interactionVersion === 2 && s.status === 'SUBMITTED') {
    const r = s.result!, m = r.retryStats;
    const metricKeys = ['firstAttemptCorrectCount', 'firstAttemptAccuracyPercent', 'correctAfterRetryCount', 'gaveUpCount',
      'unfinishedCount', 'completedCount', 'unassistedFirstCorrectCount', 'attemptCount', 'wrongAttemptCount', 'hintsUsed'] as const;
    if (!m || metricKeys.some(k => !integer(m[k])) || m.firstAttemptAccuracyPercent > 100
      || m.completedCount + m.unfinishedCount !== r.totalCount
      || m.firstAttemptCorrectCount + m.correctAfterRetryCount !== r.correctCount
      || m.completedCount !== r.correctCount + m.gaveUpCount
      || m.unassistedFirstCorrectCount > m.firstAttemptCorrectCount
      || m.wrongAttemptCount > m.attemptCount
      || m.firstAttemptAccuracyPercent !== Math.round(m.firstAttemptCorrectCount * 100 / r.totalCount)) throw new PracticeContractError();
  }
  return clonePractice(s);
}

export function createPracticeApi(client: ApiClient): PracticeApi {
  const root = '/api/v1/vocabulary';
  const validateKey = (value: string) => { if (!isPracticeId(value)) throw new PracticeContractError(); return value; };
  const revision = (value: number) => { if (!integer(value) || value < 1) throw new PracticeContractError(); return value; };
  const path = (id: string) => { if (!isPracticeId(id)) throw new PracticeContractError(); return `${root}/sessions/${id}`; };
  const question = (id: string, qid: string) => { if (!isPracticeId(qid)) throw new PracticeContractError(); return `${path(id)}/questions/${qid}`; };
  return {
    async create(raw, key, signal) {
      const input = normalizeGuessStart(raw);
      const response = await client.request(`${root}/${input.scope.type === 'UNIT' ? 'units' : 'packs'}/${input.scope.id}/sessions`, {
        method: 'POST', idempotencyKey: validateKey(key), signal,
        body: JSON.stringify({ mode: 'GUESS_WORD', ...((input.interactionVersion ?? 2) === 2 ? { interactionVersion: 2 } : {}), limit: input.limit, ...(input.entryIds ? { entryIds: input.entryIds } : {}) }),
      });
      return readGuessSession(response);
    },
    async get(id, signal) { return readGuessSession(await client.request(path(id), { signal })); },
    async hint(id, qid, key, signal) {
      const response = await client.request<Awaited<ReturnType<PracticeApi['hint']>>>(`${question(id, qid)}/hint`, { method: 'POST', idempotencyKey: validateKey(key), signal });
      if (!response || response.questionId !== qid || typeof response.maskedTerm !== 'string' || !integer(response.hintsUsed)
        || !integer(response.hintsRemaining) || !Array.isArray(response.revealedPositions)
        || response.revealedPositions.length !== response.hintsUsed
        || response.revealedPositions.some((n, i, list) => !integer(n) || n >= response.maskedTerm.length || (i > 0 && list[i - 1] >= n))) throw new PracticeContractError();
      return response;
    },
    async check(id, qid, input, signal, key) {
      revision(input.revision);
      if (typeof input.giveUp !== 'boolean' || (!input.giveUp && (typeof input.answer !== 'string' || input.answer.length > 500))) throw new PracticeContractError();
      const response = await client.request<Awaited<ReturnType<PracticeApi['check']>>>(`${question(id, qid)}/check`, {
        method: 'POST', signal, ...(key ? { idempotencyKey: validateKey(key) } : {}), body: JSON.stringify({ revision: input.revision, giveUp: input.giveUp, ...(input.giveUp ? {} : { answer: input.answer }) }),
      });
      const retry = response?.retryAllowed;
      if (typeof retry === 'boolean') {
        if (!key || response.attemptId !== key || !validAttempts(response, !retry, response.gaveUp)
          || response.questionId !== qid || !isPracticeId(response.entryId) || !(response.unitId === null || isPracticeId(response.unitId))
          || typeof response.prompt !== 'string' || !nullableText(response.learnerAnswer) || !integer(response.hintsUsed)
          || typeof response.correct !== 'boolean' || typeof response.gaveUp !== 'boolean'
          || (retry ? response.correct || response.gaveUp || 'correctAnswer' in response || 'baseTerm' in response : !feedback(response as PracticeFeedback))
          || ['audioId', 'ukAudioId', 'usAudioId', 'audioEndpoint'].some(k => k in response)
          || (retry && ['ipaUk', 'ipaUs', 'ukAudioUrl', 'usAudioUrl', 'meaningVi', 'definitionEn', 'example', 'exampleVi'].some(k => k in response))) throw new PracticeContractError();
      } else if (!feedback(response as PracticeFeedback)) throw new PracticeContractError();
      if (response.questionId !== qid || !integer(response.revision) || response.revision < input.revision
        || (typeof retry === 'boolean' && response.revision !== input.revision + 1)) throw new PracticeContractError();
      return response;
    },
    async submit(id, expectedRevision, key, signal) {
      return readGuessSession(await client.request(`${path(id)}/submit`, { method: 'POST', signal, idempotencyKey: validateKey(key), body: JSON.stringify({ revision: revision(expectedRevision) }) }));
    },
  };
}
