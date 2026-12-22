import { getTodayIsoDate } from '@/periods/dates';
import { NOT_YET, REMINDER_ACTION_TASK, REMINDER_CATEGORY, STARTED_TODAY } from '@/reminders/notification-actions';

type TaskFn = (body: { data: unknown }) => Promise<void>;
let registeredTask: { name: string; fn: TaskFn } | null = null;

const mockDefineTask = jest.fn((name: string, fn: TaskFn) => {
  registeredTask = { name, fn };
});
const mockRpc = jest.fn(async (..._args: unknown[]) => ({
  data: {
    start_date: getTodayIsoDate(),
    already_logged: false,
    member_name: 'Jendric',
    is_self: false,
  },
  error: null,
}));
const mockScheduleNotificationAsync = jest.fn(async (..._args: unknown[]) => 'scheduled-id');
const mockDismissNotificationAsync = jest.fn(async (..._args: unknown[]) => undefined);

jest.mock('expo-task-manager', () => ({
  defineTask: (name: string, fn: TaskFn) => mockDefineTask(name, fn),
}));
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));
jest.mock('@/reminders/load-notifications', () => ({
  loadNotifications: async () => ({
    scheduleNotificationAsync: (...args: unknown[]) => mockScheduleNotificationAsync(...args),
    dismissNotificationAsync: (...args: unknown[]) => mockDismissNotificationAsync(...args),
  }),
}));

function loadTaskOn(os: 'android' | 'web') {
  registeredTask = null;
  jest.resetModules();
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- load the isolated react-native instance for this module registry
    const { Platform: isolatedPlatform } = require('react-native');
    jest.replaceProperty(isolatedPlatform, 'OS', os);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- re-evaluate top-level Platform.OS task registration
    require('@/reminders/reminder-action-task');
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Android reminder background task', () => {
  const pushData = {
    type: 'period-reminder',
    memberId: 'member-jen',
    reminderId: 'rem-42',
    reminderTitle: 'Lunari reminder',
    reminderBody: "Jendric's period may start today (estimate).",
  };

  it('presents a silent push as a local notification with reminder buttons', async () => {
    loadTaskOn('android');
    expect(registeredTask?.name).toBe(REMINDER_ACTION_TASK);

    await registeredTask!.fn({ data: { data: { dataString: JSON.stringify(pushData) }, notification: null } });

    expect(mockScheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: 'reminder-rem-42',
      content: {
        title: 'Lunari reminder',
        body: "Jendric's period may start today (estimate).",
        data: { type: 'period-reminder', memberId: 'member-jen', reminderId: 'rem-42' },
        categoryIdentifier: REMINDER_CATEGORY,
      },
      trigger: { channelId: 'lunari-reminders' },
    });
    expect(mockDismissNotificationAsync).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it.each([
    ['a Planner gets the same reminder without buttons', { canLog: false }, false],
    ['a Member gets the buttons', { canLog: true }, true],
    ['a push from before roles gets the buttons', {}, true],
  ])('%s', async (_name, extra, hasButtons) => {
    loadTaskOn('android');

    await registeredTask!.fn({
      data: { data: { dataString: JSON.stringify({ ...pushData, ...extra }) }, notification: null },
    });

    expect(mockScheduleNotificationAsync).toHaveBeenCalledTimes(1);
    const { identifier, content, trigger } = mockScheduleNotificationAsync.mock.calls[0][0] as {
      identifier: string;
      content: Record<string, unknown>;
      trigger: unknown;
    };
    expect(identifier).toBe('reminder-rem-42');
    expect(trigger).toEqual({ channelId: 'lunari-reminders' });
    expect(content).toMatchObject({
      title: 'Lunari reminder',
      body: "Jendric's period may start today (estimate).",
      data: { type: 'period-reminder', memberId: 'member-jen', reminderId: 'rem-42' },
    });
    // Android draws the buttons only from the category.
    if (hasButtons) {
      expect(content.categoryIdentifier).toBe(REMINDER_CATEGORY);
    } else {
      expect('categoryIdentifier' in content).toBe(false);
    }
  });

  it('falls back to data.body when dataString is missing', async () => {
    loadTaskOn('android');

    await registeredTask!.fn({ data: { data: { body: JSON.stringify(pushData) }, notification: null } });

    expect(mockScheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(mockScheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: 'reminder-rem-42',
        content: expect.objectContaining({ categoryIdentifier: REMINDER_CATEGORY }),
      }),
    );
  });

  it('dismisses without logging when Not yet is pressed on the shown reminder', async () => {
    loadTaskOn('android');

    await registeredTask!.fn({
      data: {
        actionIdentifier: NOT_YET,
        notification: {
          request: {
            identifier: 'reminder-rem-42',
            content: { data: { type: 'period-reminder', memberId: 'member-jen', reminderId: 'rem-42' } },
          },
        },
      },
    });

    expect(mockDismissNotificationAsync).toHaveBeenCalledWith('reminder-rem-42');
    expect(mockScheduleNotificationAsync).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('logs the start, dismisses, and confirms when Started today is pressed', async () => {
    loadTaskOn('android');

    await registeredTask!.fn({
      data: {
        actionIdentifier: STARTED_TODAY,
        notification: {
          request: {
            identifier: 'reminder-rem-42',
            content: { data: { type: 'period-reminder', memberId: 'member-jen', reminderId: 'rem-42' } },
          },
        },
      },
    });

    expect(mockRpc).toHaveBeenCalledWith('log_period_start_from_reminder', {
      p_member_id: 'member-jen',
      p_start_date: getTodayIsoDate(),
    });
    expect(mockDismissNotificationAsync).toHaveBeenCalledWith('reminder-rem-42');
    expect(mockScheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: 'period-logged-member-jen',
        content: expect.objectContaining({ title: 'Period start logged' }),
      }),
    );
  });

  it('ignores malformed payloads and notification body taps', async () => {
    loadTaskOn('android');

    await registeredTask!.fn({ data: { data: { dataString: '{bad json' }, notification: null } });
    await registeredTask!.fn({
      data: {
        actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
        notification: {
          request: {
            identifier: 'reminder-rem-42',
            content: { data: { type: 'period-reminder', memberId: 'member-jen', reminderId: 'rem-42' } },
          },
        },
      },
    });

    expect(mockScheduleNotificationAsync).not.toHaveBeenCalled();
    expect(mockDismissNotificationAsync).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('does not register the Android background task on web', () => {
    loadTaskOn('web');
    expect(mockDefineTask).not.toHaveBeenCalled();
  });
});
