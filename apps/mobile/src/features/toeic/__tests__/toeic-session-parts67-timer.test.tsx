import { fireEvent } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { renderToeic, storageScope } from './toeic-test-harness';
import { writeAssessmentDraft } from '@/features/assessment/assessment-draft-store';
import { ToeicSessionScreen } from '../toeic-session-screen';
import { createToeicClock } from '../toeic-wall-clock';
import { complete, question, questionId, sessionId, view } from './toeic-fixtures';

it('opens Part 6 gaps, switches Part 7 documents and can move back to change an earlier answer', async () => {
  const session = view([question(6, 131, 'six'), question(6, 132, 'six'), question(7, 147, 'seven')], {
    mode: 'FULL_TEST',
    groups: [
      { id: 'six', part: 6, documents: ['<p>Invoice text (131) (132)</p>'], media: [] },
      { id: 'seven', part: 7, documents: ['<p>First</p>', '<p>Second</p>',
        '<table><tr><th colspan="2">Third table</th></tr><tr><td>One</td><td>Two</td></tr></table>'], media: [] },
    ],
  });
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, jest.fn(async () => session));
  expect(await screen.findByText(/^(120:00|119:59)$/)).toBeTruthy();
  await fireEvent.press(await screen.findByText('[132]'));
  expect(await screen.findByText('Question 132')).toBeTruthy();
  await fireEvent.press(screen.getByText('Choice C 132'));
  await fireEvent.press(screen.getByText('Next'));
  await fireEvent.press(await screen.findByText('Document 3'));
  expect(await screen.findByText('Third table')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Open questions (0/1)'));
  expect(await screen.findByText('Question 147')).toBeTruthy();
  await fireEvent.press(screen.getByText('Previous'));
  await fireEvent.press(await screen.findByText('Choice B 132'));
  await fireEvent.press(screen.getByLabelText('Question navigator'));
  expect(await screen.findByText('Answered 1/3')).toBeTruthy();
});

it('auto-submits a recovered final draft with one write and shows the estimated score', async () => {
  const group = { id: 'seven', part: 7, documents: ['<p>Read this passage [1]</p>'], media: [],
    translationVi: 'Đọc đoạn văn này' };
  const session = view([question(2, 7), question(7, 200, 'seven')], {
    createdAt: new Date(Date.now() - 121 * 60_000).toISOString(), mode: 'FULL_TEST', groups: [group],
  });
  const answers = { [questionId(200)]: 'C' };
  await writeAssessmentDraft(...storageScope, {
    sessionId, answers, flaggedIds: [questionId(200)], dirty: true,
    updatedAt: Date.now(), timerState: createToeicClock(session), currentQuestionId: questionId(200),
  });
  const request = jest.fn(async (path: string, options?: { method?: string; body?: string }) => {
    if (path.endsWith('/submit')) {
      expect(JSON.parse(options!.body!)).toEqual({ revision: 1, answers });
      return complete(session, answers, true);
    }
    return session;
  });
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, request);
  expect(await screen.findByText('750/990')).toBeTruthy();
  expect(screen.getByText('Estimated scaled score (ETS-approximated)')).toBeTruthy();
  expect(request.mock.calls.filter(([, options]) => options?.method).map(([path]) => path.split('/').at(-1))).toEqual(['submit']);
  await fireEvent.press(screen.getByLabelText(/Question 200 · C ✓/));
  await fireEvent.press(await screen.findByText('Passage and translation'));
  expect(await screen.findByText('[1]')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Vietnamese translation' }));
  expect(await screen.findByText('Đọc đoạn văn này')).toBeTruthy();
});

it('shows passage and questions side by side at tablet widths', async () => {
  const window = Dimensions.get('window');
  const screenSize = Dimensions.get('screen');
  Dimensions.set({ window: { ...window, width: 1024, fontScale: 1 }, screen: { ...screenSize, width: 1024, fontScale: 1 } });
  try {
    const session = view([question(7, 147, 'seven')], {
      groups: [{ id: 'seven', part: 7, documents: ['<p>Tablet passage</p>'], media: [] }],
    });
    const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, jest.fn(async () => session));
    expect(await screen.findByText('Tablet passage')).toBeTruthy();
    expect(screen.getByText('Question 147')).toBeTruthy();
    expect(screen.queryByLabelText('Open questions (0/1)')).toBeNull();
    await screen.unmount();
  } finally {
    Dimensions.set({ window, screen: screenSize });
  }
});

it('jumps from a review passage gap to the matching question even outside the active filter', async () => {
  const group = { id: 'six', part: 6, documents: ['<p>Two gaps (131) and (132)</p>'], media: [] };
  const session = complete(view([question(6, 131, 'six'), question(6, 132, 'six')], { groups: [group] }), { [questionId(132)]: 'C' });
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, jest.fn(async () => session));
  await fireEvent.press(await screen.findByText('Review 1 missed questions'));
  await fireEvent.press(await screen.findByText('Passage and translation'));
  await fireEvent.press(await screen.findByText('[132 · C ✓]'));
  expect(await screen.findByText('Question 132')).toBeTruthy();
});

it('supports 5-step passage text scaling and quick question pill switching without unmounting panes', async () => {
  const session = view([question(6, 131, 'six'), question(6, 132, 'six')], {
    groups: [{ id: 'six', part: 6, documents: ['<p>Passage body (131) (132)</p>'], media: [] }],
  });
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, jest.fn(async () => session));

  expect(await screen.findByText('2/5')).toBeTruthy();
  expect(screen.getByText(/Passage body/)).toBeTruthy();
  expect(screen.getByText('[131]')).toBeTruthy();
  expect(screen.getByText('[132]')).toBeTruthy();

  const smaller = screen.getByLabelText('Smaller passage text');
  const larger = screen.getByLabelText('Larger passage text');
  await fireEvent.press(smaller);
  expect(screen.getByText('1/5')).toBeTruthy();
  expect(smaller).toBeDisabled();

  for (let i = 0; i < 4; i += 1) {
    await fireEvent.press(larger);
  }
  expect(screen.getByText('5/5')).toBeTruthy();
  expect(larger).toBeDisabled();

  await fireEvent.press(screen.getByRole('button', { name: 'Question 132' }));
  expect(screen.getByText('Choice C 132')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Passage' })).toBeTruthy();
});

it('keeps full-test listening audio mounted while reading Parts 6-7 without interfering with passage interactions', async () => {
  const session = view([question(6, 131, 'six'), question(7, 147, 'seven')], {
    mode: 'FULL_TEST',
    fullListeningAudioAssetId: 'full-track-reading',
    groups: [
      { id: 'six', part: 6, documents: ['<p>Reading (131)</p>'], media: [] },
      { id: 'seven', part: 7, documents: ['<p>Reading part 7</p>'], media: [] },
    ],
  });
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, jest.fn(async () => session));
  expect(await screen.findByText('Audio full-track-reading exam')).toBeTruthy();
  await fireEvent.press(await screen.findByText('[131]'));
  expect(screen.getByText('Audio full-track-reading exam')).toBeTruthy();
});

it('toggles portrait split-pane in Part 6–7 on phone viewports', async () => {
  const session = view([question(6, 131, 'six'), question(6, 132, 'six')], {
    groups: [{ id: 'six', part: 6, documents: ['<p>Split passage body (131) (132)</p>'], media: [] }],
  });
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, jest.fn(async () => session));
  await fireEvent.press(await screen.findByLabelText('Split pane'));
  expect(await screen.findByText(/Split passage body/)).toBeTruthy();
  expect(screen.getByText('Question 131')).toBeTruthy();
  expect(screen.getByLabelText('Tab view')).toBeTruthy();
});

it('renders partial /495 scaled scorecard, line-by-line bilingual transcript, dictation, word-flip, and semicolon group vocabularyNoteVi', async () => {
  const group = {
    id: 'g3',
    part: 3,
    documents: [],
    media: [{ assetId: 'audio-g3', role: 'audio' as const }],
    transcriptEn: 'W-Br: Please review the quarterly production report.\nM-Au: Sure, I will finish it before noon.',
    translationVi: 'W-Br: Vui lòng xem lại báo cáo sản xuất hàng quý.\nM-Au: Chắc chắn rồi, tôi sẽ hoàn thành trước trưa.',
    vocabularyNoteVi: 'production (n): sản xuất; quarterly (adj): hàng quý',
  };
  const q32 = question(3, 32, 'g3');
  const submitted = complete(view([q32], { groups: [group] }), { [questionId(32)]: 'C' });
  submitted.result = {
    ...submitted.result!,
    listeningScaledScore: 430,
    readingScaledScore: null,
    totalScaledScore: null,
  };
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, jest.fn(async () => submitted));
  expect(await screen.findByText('430/495')).toBeTruthy();
  expect(screen.getByText('Scaled Listening')).toBeTruthy();

  await fireEvent.press(screen.getByLabelText(/Question 32 · C ✓/));
  expect(await screen.findByText('production (n)')).toBeTruthy();
  expect(screen.getByText('sản xuất')).toBeTruthy();
  expect(screen.getByText('quarterly (adj)')).toBeTruthy();
  expect(screen.getByText('hàng quý')).toBeTruthy();

  // Open transcript -> Bilingual -> Dictation -> Word-Flip
  await fireEvent.press(screen.getByText('Transcript'));
  await fireEvent.press(screen.getByText('Both'));
  expect(await screen.findByText(/Vui lòng xem lại báo cáo sản xuất hàng quý/)).toBeTruthy();

  await fireEvent.press(screen.getByText('Dictation'));
  await fireEvent.press(screen.getByText('Check'));
  expect(await screen.findByText(/words correct/)).toBeTruthy();

  await fireEvent.press(screen.getByText('Word-Flip'));
  await fireEvent.press(screen.getByText('Reveal all'));
  expect(screen.getByText('quarterly')).toBeTruthy();

  // Collapsed filter button opens Filter Sheet and filters cleanly
  await fireEvent.press(screen.getByRole('button', { name: 'Filter review questions' }));
  expect(await screen.findByText('Status')).toBeTruthy();
  await fireEvent.press(screen.getByText(/Correct \(1\)/));
  await fireEvent.press(screen.getByText(/Show 1 questions/));
});
