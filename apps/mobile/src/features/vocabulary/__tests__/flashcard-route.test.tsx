import { fireEvent, render } from '@testing-library/react-native';
import FlashcardsRoute from '../../../../app/(app)/vocabulary-flashcards';
import { packId, unitId } from './study-fixtures';
let mockParams: Record<string, string>;
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams }));
jest.mock('../vocabulary-flashcards-screen', () => {
 const { useState } = jest.requireActual('react') as typeof import('react');
 const { Pressable, Text } = jest.requireActual('react-native') as typeof import('react-native');
 return { VocabularyFlashcardsScreen: (props: { unitId: string; packId: string; initialScope: string; initialLimit: number }) => {
 const [reviewed, setReviewed] = useState(0);
 return <Pressable accessibilityRole="button" onPress={() => setReviewed(value => value + 1)}><Text>{`${props.unitId ?? props.packId}:${props.initialScope}:${props.initialLimit}:${reviewed}`}</Text></Pressable>;
} }; });
it('new launch context cannot retain an old queue or access context; unrelated params do not reset it', async () => {
 mockParams = { unitId, scope: 'DUE_AND_NEW', limit: '4' };
 const view = await render(<FlashcardsRoute />); await fireEvent.press(view.getByRole('button'));
 expect(view.getByText(`${unitId}:DUE_AND_NEW:4:1`)).toBeTruthy();
 mockParams = { ...mockParams, unrelated: 'a' }; await view.rerender(<FlashcardsRoute />);
 expect(view.getByText(`${unitId}:DUE_AND_NEW:4:1`)).toBeTruthy();
 mockParams = { unitId, scope: 'ALL', limit: '1' }; await view.rerender(<FlashcardsRoute />);
 expect(view.getByText(`${unitId}:ALL:1:0`)).toBeTruthy();
 mockParams = { packId, scope: 'ALL', limit: '201' }; await view.rerender(<FlashcardsRoute />);
 expect(view.getByText(`${packId}:ALL:30:0`)).toBeTruthy(); await view.unmount();
});
