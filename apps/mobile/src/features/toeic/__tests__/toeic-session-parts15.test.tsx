import { fireEvent, waitFor, within } from '@testing-library/react-native';
import { ApiError } from '@/api/errors';
import { mockPush, mockReplace, renderToeic, storageScope } from './toeic-test-harness';
import { ToeicSessionScreen } from '../toeic-session-screen';
import { complete, question, questionId, sessionId, view } from './toeic-fixtures';

it('uses three Part 2 choices, jumps to shared audio, retries stale autosave, and reviews unmasked answers', async () => {
  let session = view([question(1, 1), question(2, 7), question(3, 32, 'g'), question(3, 33, 'g'), question(5, 101)], {
    groups: [{ id: 'g', part: 3, documents: [], media: [{ assetId: 'shared', role: 'audio' }] }],
  });
  let stale = true;
  const request = jest.fn(async (path: string, options?: { method?: string; body?: string }) => {
    if (path.endsWith('/submit')) {
      const body = JSON.parse(options!.body!);
      expect(body.revision).toBe(session.revision);
      return session = complete(session, body.answers);
    }
    if (path.endsWith('/answers')) {
      if (stale) {
        stale = false;
        session = { ...session, revision: 2 };
        throw new ApiError({ kind: 'conflict', status: 409, code: 'STALE_REVISION' });
      }
      const body = JSON.parse(options!.body!);
      expect(body.revision).toBe(session.revision);
      return session = { ...session, answers: body.answers, revision: session.revision + 1 };
    }
    return session;
  });

  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, request);
  expect(await screen.findByText('Audio audio-1 study')).toBeTruthy();
  await fireEvent.press(screen.getByText('Next'));
  expect(await screen.findByText('Audio audio-7 study')).toBeTruthy();
  expect(screen.getAllByRole('radio')).toHaveLength(3);
  await fireEvent.press(screen.getByText('A'));
  await fireEvent.press(screen.getByText('C'));
  await fireEvent.press(screen.getByLabelText('Flag question 7'));
  await waitFor(() => expect(request.mock.calls.filter(([path]) => path.endsWith('/answers'))).toHaveLength(2), { timeout: 2500 });
  expect(session.answers).toEqual({ [questionId(7)]: 'C' });
  await fireEvent.press(screen.getByLabelText('Question navigator'));
  await fireEvent.press(screen.getByLabelText('Question 33'));
  expect(await screen.findByText('Audio shared study')).toBeTruthy();
  expect(screen.getByText('Questions 32–33')).toBeTruthy();
  await fireEvent.press(screen.getByText('Submit'));
  await fireEvent.press(within(screen.getByLabelText('Submit this test?')).getByText('Submit'));
  expect(await screen.findByText('TOEIC results')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/Question 7 · C ✓/));
  expect(await screen.findByText('Recorded option A')).toBeTruthy();
  await fireEvent.press(screen.getByText('Mark as reviewed'));
  expect(await screen.findByText('Reviewed')).toBeTruthy();
  await fireEvent.press(screen.getByText('Back'));
  await fireEvent.press(screen.getByText('Retry missed questions'));
  expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({
    params: expect.objectContaining({ kind: 'CREATE_DRILL', placementIds: JSON.stringify([questionId(1), questionId(32), questionId(33), questionId(101)]) }),
  }));
});

it('jumps to question 200 in a full test and returns to change question 1', async () => {
  const questions = Array.from({ length: 200 }, (_value, index) => {
    const number = index + 1;
    const part = number <= 6 ? 1 : number <= 31 ? 2 : number <= 70 ? 3 : number <= 100 ? 4
      : number <= 130 ? 5 : number <= 146 ? 6 : 7;
    return question(part, number);
  });
  let session = view(questions, { mode: 'FULL_TEST' });
  const request = jest.fn(async (path: string, options?: { body?: string }) => {
    if (path.endsWith('/answers')) {
      const body = JSON.parse(options!.body!);
      session = { ...session, revision: session.revision + 1, answers: body.answers };
    }
    return session;
  });
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, request);
  await fireEvent.press(await screen.findByText('A'));
  await fireEvent.press(screen.getByLabelText('Question navigator'));
  await fireEvent.press(screen.getByLabelText('Question 200'));
  await fireEvent.press(await screen.findByText('Choice C 200'));
  await fireEvent.press(screen.getByLabelText('Question navigator'));
  await fireEvent.press(screen.getByLabelText('Question 1'));
  await fireEvent.press(await screen.findByText('B'));
  await waitFor(() => expect(session.answers).toEqual({ [questionId(1)]: 'B', [questionId(200)]: 'C' }), { timeout: 3000 });
});

it('shows collapsible ETS Part Directions in FULL_TEST listening dock without auto-advancing and keeps flagged grid state', async () => {
  const session = view([question(1, 1), question(2, 7)], { mode: 'FULL_TEST' });
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, jest.fn(async () => session));
  expect(await screen.findByText('Part 1 Directions')).toBeTruthy();
  expect(screen.queryByText(/Look at the photograph and listen to four statements/)).toBeNull();
  await fireEvent.press(screen.getByText('Part 1 Directions'));
  expect(screen.getByText(/Look at the photograph and listen to four statements/)).toBeTruthy();
  expect(screen.getByText('Auto-follow')).toBeTruthy();
  expect(screen.getByLabelText('Play')).toBeTruthy();
  expect(screen.getByText('Question 1')).toBeTruthy();

  await fireEvent.press(screen.getByLabelText('Flag question 1'));
  await fireEvent.press(screen.getByText('A'));
  await fireEvent.press(screen.getByLabelText('Question navigator'));
  expect(await screen.findByText('1 unanswered · 1 flagged')).toBeTruthy();
});

it('shows dedicated Directions screens with sample photo, pauses timer on LISTENING_INTRO, and skips straight to Q1', async () => {
  const session = view([question(1, 1), question(2, 7)], {
    mode: 'FULL_TEST',
    listeningDurationSeconds: 2700,
    readingDurationSeconds: 4500,
    directions: [
      {
        code: 'LISTENING_INTRO',
        sortOrder: 1,
        titleEn: 'Listening Test Directions',
        titleVi: 'Giới thiệu phần Nghe',
        bodyEn: 'In the Listening test, you will be asked to demonstrate how well you understand spoken English.',
        bodyVi: 'Trong bài thi Nghe, bạn sẽ được kiểm tra mức độ hiểu tiếng Anh nói.',
        audioAssetId: 'dir-intro-audio',
        durationSeconds: 25,
        sampleImageAssetId: null,
        sampleCaptionEn: null,
        sampleCaptionVi: null,
      },
      {
        code: 'PART_1',
        sortOrder: 2,
        titleEn: 'Part 1 Directions',
        titleVi: 'Hướng dẫn Part 1',
        bodyEn: 'For each question in this part, you will hear four statements about a picture.',
        bodyVi: 'Bạn sẽ nghe 4 câu mô tả một bức tranh.',
        audioAssetId: 'dir-p1-audio',
        durationSeconds: 63,
        sampleImageAssetId: 'dir-p1-sample-img',
        sampleCaptionEn: 'Statement (C), "They\'re sitting at a table."',
        sampleCaptionVi: 'Đáp án mẫu là (C).',
      },
    ],
  });
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, jest.fn(async () => session));
  expect(await screen.findByText('Listening Test Directions')).toBeTruthy();
  expect(screen.getByText('Ready · 120:00')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Skip directions'));
  expect(await screen.findByText('Part 1 Directions')).toBeTruthy();
  expect(screen.getByText('Image dir-p1-sample-img')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Skip directions'));
  expect(await screen.findByText('Question 1')).toBeTruthy();
});

it('supports STUDY mode instant check feedback and Part 5 option strike-through elimination', async () => {
  const q101 = question(5, 101);
  const session = view([q101], { mode: 'STUDY' });
  const request = jest.fn(async (path: string, options?: { method?: string; body?: string }) => {
    if (path.endsWith('/check') && options?.method === 'POST') {
      const body = JSON.parse(options.body!);
      return {
        revision: body.revision + 1,
        feedback: {
          ...feedbackForCheck(q101, body.answer),
        },
      };
    }
    return session;
  });

  function feedbackForCheck(q: typeof q101, answer: string) {
    return {
      id: q.id,
      itemId: q.itemId,
      part: q.part,
      number: q.number,
      answer,
      correctAnswer: 'C',
      correct: answer === 'C',
      explanationVi: 'Chọn C vì phù hợp ngữ cảnh.',
      translationVi: 'Bản dịch câu hỏi 101.',
      groupId: q.groupId,
      gapNumber: q.gapNumber,
      content: {
        title: q.text,
        kind: 'MCQ_SINGLE',
        options: q.options,
        correctOption: 'C',
        difficultyLevel: null,
        explanationVi: 'Chọn C vì phù hợp ngữ cảnh.',
        translationVi: 'Bản dịch câu hỏi 101.',
        answerTranslationVi: null,
        vocabularyNote: null,
        transcriptEn: null,
        media: [],
      },
    };
  }

  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, request);
  await fireEvent.press(await screen.findByLabelText('Eliminate option B'));
  expect(await screen.findByLabelText('Restore option B')).toBeTruthy();

  await fireEvent.press(screen.getByText('Choice A 101'));
  expect(await screen.findByText('Incorrect · Answer C')).toBeTruthy();
  expect(screen.getByText('Chọn C vì phù hợp ngữ cảnh.')).toBeTruthy();
});

it('keeps one persistent full-listening audio bar across Parts 1-7 in FULL_TEST without resetting or switching to per-step clips', async () => {
  const session = view(
    [question(1, 1), question(2, 7), question(5, 101)],
    {
      mode: 'FULL_TEST',
      fullListeningAudioAssetId: 'full-track-2024-01',
      fullListeningAudioDurationSeconds: 2582,
      fullListeningAudioCues: [
        { part: 1, firstQuestion: 1, lastQuestion: 1, startMs: 0, endMs: 25_000 },
        { part: 2, firstQuestion: 7, lastQuestion: 7, startMs: 27_000, endMs: 46_000 },
      ],
    },
  );
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, jest.fn(async () => session));

  expect(await screen.findByText('Audio full-track-2024-01 exam')).toBeTruthy();
  expect(screen.getByLabelText('Full Listening audio')).toBeTruthy();
  expect(screen.queryByText('Audio audio-1 exam')).toBeNull();

  await fireEvent.press(screen.getByText('Next'));
  expect(await screen.findByText('Part 2 Directions')).toBeTruthy();
  expect(screen.getByText('Audio full-track-2024-01 exam')).toBeTruthy();
  expect(screen.queryByText('Audio audio-7 exam')).toBeNull();

  await fireEvent.press(screen.getByText('Next'));
  expect(await screen.findByText('Question 101')).toBeTruthy();
  expect(screen.getByText('Audio full-track-2024-01 exam')).toBeTruthy();
});

it('resuming an active FULL_TEST draft syncs audio queue to current step instead of rewinding to LISTENING_INTRO', async () => {
  const session = view([question(1, 1), question(2, 7)], {
    mode: 'FULL_TEST',
    answers: { [questionId(1)]: 'C' },
    listeningDurationSeconds: 2700,
    readingDurationSeconds: 4500,
    directions: [
      {
        code: 'LISTENING_INTRO',
        sortOrder: 1,
        titleEn: 'Listening Test Directions',
        titleVi: 'Giới thiệu phần Nghe',
        bodyEn: 'Intro body.',
        bodyVi: 'Nội dung.',
        audioAssetId: 'dir-intro-audio',
        durationSeconds: 25,
        sampleImageAssetId: null,
        sampleCaptionEn: null,
        sampleCaptionVi: null,
      },
      {
        code: 'PART_1',
        sortOrder: 2,
        titleEn: 'Part 1 Directions',
        titleVi: 'Hướng dẫn Part 1',
        bodyEn: 'Part 1 body.',
        bodyVi: 'Part 1 vi.',
        audioAssetId: 'dir-p1-audio',
        durationSeconds: 63,
        sampleImageAssetId: null,
        sampleCaptionEn: null,
        sampleCaptionVi: null,
      },
    ],
  });

  const { writeAssessmentDraft } = require('@/features/assessment/assessment-draft-store') as typeof import('@/features/assessment/assessment-draft-store');
  await writeAssessmentDraft(storageScope[0], storageScope[1], {
    sessionId,
    answers: { [questionId(1)]: 'C' },
    flaggedIds: [],
    dirty: false,
    updatedAt: Date.now(),
    currentStepIndex: 1,
    currentQuestionId: questionId(7),
  });

  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, jest.fn(async () => session));
  expect(await screen.findByText('Question 7')).toBeTruthy();
  expect(screen.queryByText('Listening Test Directions')).toBeNull();
  expect(screen.getByText('Playing · Question 7')).toBeTruthy();
});

it('returns a resumed drill to its path when the session is the only route', async () => {
  const request = jest.fn(async () => view([question(1, 1)]));
  const screen = await renderToeic(<ToeicSessionScreen launch={{
    kind: 'RESUME', sessionId, curriculumContext: { pathId: 'path', itemId: 'step', contentType: 'TOEIC_DRILL' },
  }} />, request);
  await screen.findByText('Audio audio-1 study');
  await fireEvent.press(screen.getByLabelText('Back'));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
    pathname: '/(app)/curriculum/[pathId]', params: { pathId: 'path' },
  }));
  await screen.unmount();
});
