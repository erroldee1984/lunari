import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import * as layoutHook from '@/shell/use-shell-layout';

// Drive the real route tree in src/app.
const APP = './src/app';

describe('app shell', () => {
  afterEach(() => jest.restoreAllMocks());

  test('opens on Home and navigates to each section from the phone tab bar', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'Home' })).toBeTruthy();
    for (const name of ['Planner', 'History', 'Settings', 'Home']) {
      await fireEvent.press(screen.getByRole('tab', { name }));
      expect(await screen.findByRole('header', { name })).toBeTruthy();
    }
  });

  test('the log action opens the log screen', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('phone');
    await renderRouter(APP, { initialUrl: '/' });

    await fireEvent.press(await screen.findByRole('button', { name: 'Log a period' }));
    expect(await screen.findByRole('header', { name: 'Log a period' })).toBeTruthy();
  });

  test('wide screens get the sidebar with the brand', async () => {
    jest.spyOn(layoutHook, 'useShellLayout').mockReturnValue('desktop');
    await renderRouter(APP, { initialUrl: '/planner' });

    expect(await screen.findByRole('header', { name: 'Planner' })).toBeTruthy();
    expect(screen.getByText('Lunari')).toBeTruthy();
  });
});
