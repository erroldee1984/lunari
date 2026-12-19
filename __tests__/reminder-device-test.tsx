import { act, render } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { useReminderDevice } from '@/reminders/use-reminder-device';

jest.mock('@/auth/auth-context', () => ({
  useAuth: () => ({ member: { id: 'member-1', timezone: 'Asia/Manila' }, refreshHousehold: jest.fn(), status: 'ready' }),
}));
jest.mock('@/reminders/device', () => ({ syncAndroidReminderDevice: jest.fn(async () => 'Asia/Manila') }));

type Handler = { handleNotification: (notification: unknown) => Promise<Record<string, boolean>> };
let mockHandler: Handler | null = null;
jest.mock('@/reminders/load-notifications', () => ({
  loadNotifications: async () => ({
    setNotificationHandler: (handler: Handler) => { mockHandler = handler; },
    addPushTokenListener: () => ({ remove: () => {} }),
  }),
}));

function Probe() {
  useReminderDevice();
  return null;
}

function notification(content: { title: string | null; body: string | null }) {
  return { request: { identifier: 'n1', content: { ...content, data: {} } } };
}

beforeEach(() => {
  mockHandler = null;
  jest.replaceProperty(Platform, 'OS', 'android');
});

it('does not show the silent reminder push while Lunari is open, but shows real notifications', async () => {
  await render(<Probe />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  expect(mockHandler).not.toBeNull();

  // The background task shows the reminder itself; the raw push has no text.
  const silent = await mockHandler!.handleNotification(notification({ title: null, body: null }));
  expect(silent).toMatchObject({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false });

  // The reminder (with its buttons) and the confirmations are shown.
  const shown = await mockHandler!.handleNotification(notification({ title: 'Lunari reminder', body: 'Your period may start today (estimate).' }));
  expect(shown).toMatchObject({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true });
});
