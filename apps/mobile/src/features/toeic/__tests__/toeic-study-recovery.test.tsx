import { act, fireEvent } from '@testing-library/react-native';
import { ApiError } from '@/api/errors';
import { renderToeic } from './toeic-test-harness';
import { ToeicSessionScreen } from '../toeic-session-screen';
import { feedback, question, sessionId, view } from './toeic-fixtures';

it.each([true, false])('recovers from 409 without overwriting a checked answer (already checked: %s)', async checked => {
  const item = question(5, 101);
  const study = view([item], { mode: 'STUDY' });
  const url = '/api/v1/assessment-sessions/' + sessionId;
  const posts: { revision: number; answer: string }[] = [];
  const request = jest.fn(async (path: string, init?: { method?: string; body?: string }) => {
    if (path === url && !init?.method) {
      if (!posts.length) return study;
      return {
        ...study, revision: 3, answers: checked ? { [item.id]: 'B' } : {},
        checkedFeedback: checked ? [feedback(item, 'B')] : [],
      };
    }
    if (path === url + '/questions/' + item.id + '/check' && init?.method === 'POST') {
      const input = JSON.parse(init.body!);
      posts.push(input);
      if (posts.length === 1) throw new ApiError({ status: 409, kind: 'conflict', code: 'STALE_REVISION' });
      return { revision: 4, feedback: feedback(item, input.answer) };
    }
    throw new Error('Unexpected request ' + path);
  });

  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, request);
  await fireEvent.press(await screen.findByText('Choice C 101'));
  // A different device already answered B. Otherwise retry C once on the fresh revision.
  expect(await screen.findByText(checked ? 'Incorrect · Answer C' : 'Correct')).toBeTruthy();
  await fireEvent.press(screen.getByText('Choice A 101'));
  expect(posts).toEqual(checked
    ? [{ revision: 1, answer: 'C' }]
    : [{ revision: 1, answer: 'C' }, { revision: 3, answer: 'C' }]);
  await screen.unmount();
});

it('stops stale check recovery when the learner leaves the session', async () => {
  const item = question(5, 101);
  const study = view([item], { mode: 'STUDY' });
  let rejectCheck!: (error: ApiError) => void;
  const check = new Promise<never>((_, reject) => { rejectCheck = reject; });
  const request = jest.fn(async (path: string) => path.endsWith('/check') ? check : study);
  const screen = await renderToeic(<ToeicSessionScreen launch={{ kind: 'RESUME', sessionId }} />, request);
  await fireEvent.press(await screen.findByText('Choice C 101'));
  expect(request.mock.calls.at(-1)?.[0]).toContain('/check');
  await screen.unmount();
  const requestsBeforeConflict = request.mock.calls.length;
  await act(async () => {
    rejectCheck(new ApiError({ status: 409, kind: 'conflict', code: 'STALE_REVISION' }));
  });
  expect(request).toHaveBeenCalledTimes(requestsBeforeConflict);
});
