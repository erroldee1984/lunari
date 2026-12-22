import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import * as KeyboardController from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ModalPanel } from '@/components/modal-panel';

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: jest.requireActual('react-native').View },
  useAnimatedStyle: (getStyle: () => object) => getStyle(),
}));
jest.mock('react-native-keyboard-controller', () =>
  require('react-native-keyboard-controller/jest'),
);
// Jest resolves the iOS/web file, but phones run the Android one.
jest.mock('@/components/form-keyboard', () =>
  jest.requireActual('@/components/form-keyboard.android'),
);

const NAVIGATION_BAR = 48;

async function renderSheet(keyboardProgress: number) {
  jest.mocked(KeyboardController.useReanimatedKeyboardAnimation).mockReturnValue({
    progress: { value: keyboardProgress },
    height: { value: 0 },
  } as ReturnType<typeof KeyboardController.useReanimatedKeyboardAnimation>);
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: NAVIGATION_BAR },
      }}
    >
      <ModalPanel name="test" onDismiss={() => {}}>
        <Text>Save</Text>
      </ModalPanel>
    </SafeAreaProvider>,
  );
  return screen.getByTestId('sheet-bottom-space');
}

test('a sheet leaves a gap between its content and the navigation bar', async () => {
  expect(await renderSheet(0)).toHaveStyle({ height: NAVIGATION_BAR + 16 });
});

test('a sheet drops the navigation bar space while the keyboard covers the bar', async () => {
  expect(await renderSheet(1)).toHaveStyle({ height: 8 });
});
