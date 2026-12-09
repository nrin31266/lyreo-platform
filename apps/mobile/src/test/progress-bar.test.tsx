import { render } from '@testing-library/react-native';
import { ProgressBar } from '@/components/ui/progress-bar';

it('draws the requested fill before layout and updates it with the data', async () => {
  const view = await render(<ProgressBar value={25} accessibilityLabel="Vocabulary progress" />);
  const fill = () => view.getByRole('progressbar').children[0];

  expect(fill()).toHaveStyle({ width: '25%' });
  expect(view.getByRole('progressbar').props.accessibilityValue.now).toBe(25);

  await view.rerender(<ProgressBar value={0} accessibilityLabel="Vocabulary progress" />);
  expect(fill()).toHaveStyle({ width: '0%' });

  await view.rerender(<ProgressBar value={110} accessibilityLabel="Vocabulary progress" />);
  expect(fill()).toHaveStyle({ width: '100%' });
});
