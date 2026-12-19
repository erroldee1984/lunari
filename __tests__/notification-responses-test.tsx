import { act, render } from '@testing-library/react-native';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import { useNotificationResponses } from '@/reminders/use-notification-responses';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ router: { navigate: (...args: unknown[]) => mockNavigate(...args) } }));

const mockRpc = jest.fn();
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));
jest.mock('@/auth/auth-context', () => ({ useAuth: () => ({ status: 'ready' }) }));
const mockRefreshPeriods = jest.fn(async () => {});
const mockRefreshPredictions = jest.fn(async () => {});
jest.mock('@/periods/periods-context', () => ({ usePeriods: () => ({ refreshPeriods: mockRefreshPeriods }) }));
jest.mock('@/predictions/predictions-context', () => ({
  usePredictions: () => ({ refreshPredictions: mockRefreshPredictions }),
}));

let mockListener: ((response: unknown) => void) | null = null;
let mockLastResponse: unknown = null;
let mockPresented: string[] = [];
const mockDismiss = jest.fn(async () => {});
const mockSchedule = jest.fn(async () => 'confirmation');
const mockNotifications = {
  addNotificationResponseReceivedListener: (listener: (response: unknown) => void) => {
    mockListener = listener;
    return { remove: () => { mockListener = null; } };
  },
  getLastNotificationResponseAsync: async () => mockLastResponse,
  clearLastNotificationResponseAsync: async () => {},
  getPresentedNotificationsAsync: async () => mockPresented.map((identifier) => ({ request: { identifier } })),
  dismissNotificationAsync: (...args: unknown[]) => mockDismiss(...(args as [])),
  scheduleNotificationAsync: (...args: unknown[]) => mockSchedule(...(args as [])),
};
jest.mock('@/reminders/load-notifications', () => ({ loadNotifications: async () => mockNotifications }));

const DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT';
function reminder(actionIdentifier: string, identifier = 'notif-1') {
  return {
    actionIdentifier,
    notification: {
      request: { identifier, content: { data: { type: 'period-reminder', memberId: 'member-jen', reminderId: 'r1' } } },
    },
  };
}

function Probe() {
  useNotificationResponses();
  return null;
}

async function mount() {
  await render(<Probe />);
  // Let the dynamic import and the launch-response check settle.
  await act(async () => { for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); });
}

// The hook tells a fresh press from a replay and a duplicate by time.
let now = 1_000_000;

/** A press `afterMs` later; by default long after start-up and any earlier press. */
async function press(response: unknown, afterMs = 5000) {
  now += afterMs;
  await act(async () => {
    mockListener?.(response);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

let appState: AppStateStatus = 'active';
let appStateListener: ((next: AppStateStatus) => void) | null = null;

beforeEach(() => {
  jest.clearAllMocks();
  now = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  jest.replaceProperty(Platform, 'OS', 'android');
  mockListener = null;
  mockLastResponse = null;
  mockPresented = ['notif-1'];
  appState = 'active';
  // jest-expo mocks currentState as a plain value; make it follow appState.
  Object.defineProperty(AppState, 'currentState', { configurable: true, get: () => appState });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListener = listener as (next: AppStateStatus) => void;
    return { remove: () => { appStateListener = null; } } as ReturnType<typeof AppState.addEventListener>;
  });
  mockRpc.mockResolvedValue({
    data: { period_id: 'p1', start_date: '2026-12-19', already_logged: false, member_name: 'Jendric', is_self: false },
    error: null,
  });
});

it("opens Home on the member's card when the reminder is tapped", async () => {
  await mount();
  await press(reminder(DEFAULT_ACTION));
  expect(mockNavigate).toHaveBeenCalledWith({ pathname: '/', params: { member: 'member-jen', at: String(now) } });
  expect(mockRpc).not.toHaveBeenCalled();
});

it('opens the card for the tap that launched the app, once', async () => {
  mockLastResponse = reminder(DEFAULT_ACTION);
  await mount();
  // Android also hands the launching tap to the listener.
  await press(reminder(DEFAULT_ACTION), 0);
  expect(mockNavigate).toHaveBeenCalledTimes(1);
});

it('answers Started today pressed while Lunari is open and refreshes the data', async () => {
  await mount();
  await press(reminder('started-today'));
  expect(mockRpc).toHaveBeenCalledWith('log_period_start_from_reminder', expect.objectContaining({ p_member_id: 'member-jen' }));
  expect(mockDismiss).toHaveBeenCalledWith('notif-1');
  expect(mockSchedule).toHaveBeenCalled();
  expect(mockRefreshPeriods).toHaveBeenCalled();
  expect(mockRefreshPredictions).toHaveBeenCalled();
});

it('does not answer again a press the background task already handled', async () => {
  // The task removed the reminder.
  mockPresented = [];
  await mount();
  await press(reminder('started-today'));
  expect(mockRpc).not.toHaveBeenCalled();
  expect(mockSchedule).not.toHaveBeenCalled();
  expect(mockRefreshPeriods).toHaveBeenCalled();
});

it('never answers a press replayed when Lunari starts, even if the reminder is still showing', async () => {
  // A press made while Lunari was closed whose background answer failed: the
  // reminder stays. Answering it now would log a start dated today.
  mockLastResponse = reminder('started-today');
  await mount();
  await press(reminder('started-today', 'notif-2'), 100);
  expect(mockRpc).not.toHaveBeenCalled();
  expect(mockRefreshPeriods).toHaveBeenCalled();
});

it('lets Started today be pressed again after a failure', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
  await mount();
  await press(reminder('started-today'));
  await press(reminder('started-today'));
  expect(mockRpc).toHaveBeenCalledTimes(2);
  expect(mockDismiss).toHaveBeenCalledTimes(1);
});

it('opens Home each time a confirmation is tapped', async () => {
  const confirmation = {
    actionIdentifier: DEFAULT_ACTION,
    notification: {
      request: { identifier: 'period-logged-member-jen', content: { data: { type: 'period-logged', memberId: 'member-jen' } } },
    },
  };
  await mount();
  await press(confirmation);
  await press(confirmation);
  expect(mockNavigate).toHaveBeenCalledTimes(2);
});

it('leaves a press made in the background to the task and refreshes on return', async () => {
  appState = 'background';
  await mount();
  await press(reminder('started-today'));
  expect(mockRpc).not.toHaveBeenCalled();
  expect(mockRefreshPeriods).not.toHaveBeenCalled();

  await act(async () => { appStateListener?.('active'); });
  expect(mockRefreshPeriods).toHaveBeenCalled();
  expect(mockRefreshPredictions).toHaveBeenCalled();
});

it('does nothing on web', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  await mount();
  expect(mockListener).toBeNull();
});
