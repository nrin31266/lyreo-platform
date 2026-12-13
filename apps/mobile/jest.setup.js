require('react-native-gesture-handler/jestSetup');

jest.mock('react-native-keyboard-controller', () =>
  require('react-native-keyboard-controller/jest'),
);
jest.mock('expo-navigation-bar', () => ({
  NavigationBar: Object.assign(() => null, {
    setStyle: jest.fn(),
    setHidden: jest.fn(),
  }),
  setStyle: jest.fn(),
}));
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => false,
}));
