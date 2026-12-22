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
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- load the library's Jest mock
  require('react-native-keyboard-controller/jest'),
);
// Jest resolves the iOS/web file, but phones run the Android one.
jest.mock('@/components/form-keyboard', () =>
  jest.requireActual('@/components/form-keyboard.android'),
);

const NAVIGATION_BAR = 48;

async function renderSheet({ progress, height }: { progress: number; height: number }) {
  jest.mocked(KeyboardController.useReanimatedKeyboardAnimation).mockReturnValue({
    progress: { value: progress },
    height: { value: height },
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
  expect(await renderSheet({ progress: 0, height: 0 })).toHaveStyle({ height: 64 });
});

test('a sheet drops the navigation bar space while a docked keyboard covers the bar', async () => {
  expect(await renderSheet({ progress: 1, height: -300 })).toHaveStyle({ height: 8 });
});

test('a sheet shrinks 1:1 with the keyboard as it rises', async () => {
  expect(await renderSheet({ progress: 0.1, height: -20 })).toHaveStyle({ height: 44 });
});

test('a sheet keeps the navigation bar gap for a floating keyboard', async () => {
  expect(await renderSheet({ progress: 1, height: 0 })).toHaveStyle({ height: 64 });
});
