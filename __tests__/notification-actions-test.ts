import {
  answerReminder,
  parseReminderPush,
  NOT_YET,
  parseReminderResponse,
  registerReminderCategory,
  REMINDER_CATEGORY,
  showReminder,
  STARTED_TODAY,
} from '@/reminders/notification-actions';

const DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT';

// Shapes as expo-notifications delivers them: the foreground listener parses
// the push data into `data`; Android's background task passes the raw JSON
// string in `dataString`.
function response(actionIdentifier: string, content: Record<string, unknown>) {
  return { actionIdentifier, notification: { request: { identifier: 'notif-1', content } } };
}
const reminderData = { type: 'period-reminder', memberId: 'member-jen', reminderId: 'rem-1' };

function fakeNotifications() {
  return {
    dismissNotificationAsync: jest.fn(async () => {}),
    scheduleNotificationAsync: jest.fn(async (_request: { content: { title: string; body: string } }) => 'confirmation-id'),
    setNotificationCategoryAsync: jest.fn(async () => ({})),
  };
}

function fakeClient(result: { data?: unknown; error?: unknown }) {
  return { rpc: jest.fn(async () => ({ data: result.data ?? null, error: result.error ?? null })) };
}

describe('parseReminderResponse', () => {
  it('reads a Started today press from the background task payload', () => {
    expect(
      parseReminderResponse(response(STARTED_TODAY, { dataString: JSON.stringify(reminderData) })),
    ).toEqual({ action: 'started-today', memberId: 'member-jen', notificationId: 'notif-1' });
  });

  it('reads Not yet and a tap on the body from the listener payload', () => {
    expect(parseReminderResponse(response(NOT_YET, { data: reminderData }))?.action).toBe('not-yet');
    expect(parseReminderResponse(response(DEFAULT_ACTION, { data: reminderData }))).toEqual({
      action: 'open',
      memberId: 'member-jen',
      notificationId: 'notif-1',
    });
  });

  it('opens the member card from a tap on the logged confirmation', () => {
    expect(
      parseReminderResponse(response(DEFAULT_ACTION, { data: { type: 'period-logged', memberId: 'member-jen' } }))
        ?.action,
    ).toBe('open');
  });

  it('ignores other notifications and malformed payloads', () => {
    expect(parseReminderResponse(response(DEFAULT_ACTION, { data: { type: 'something-else', memberId: 'x' } }))).toBeNull();
    expect(parseReminderResponse(response(STARTED_TODAY, { dataString: '{not json' }))).toBeNull();
    expect(parseReminderResponse(response(STARTED_TODAY, { data: { type: 'period-reminder' } }))).toBeNull();
    expect(parseReminderResponse(response(STARTED_TODAY, { data: { type: 'period-logged', memberId: 'x' } }))).toBeNull();
    expect(parseReminderResponse(null)).toBeNull();
  });
});

describe('registerReminderCategory', () => {
  it('adds Started today and Not yet buttons that answer without opening the app', async () => {
    const notifications = fakeNotifications();
    await registerReminderCategory(notifications);
    expect(notifications.setNotificationCategoryAsync).toHaveBeenCalledWith(REMINDER_CATEGORY, [
      { identifier: STARTED_TODAY, buttonTitle: 'Started today', options: { opensAppToForeground: false } },
      { identifier: NOT_YET, buttonTitle: 'Not yet', options: { opensAppToForeground: false } },
    ]);
    // expo-notifications warns that ':' and '-' break category identifiers.
    expect(REMINDER_CATEGORY).not.toMatch(/[:-]/);
  });
});

describe('answerReminder', () => {
  const startedToday = { action: 'started-today', memberId: 'member-jen', notificationId: 'notif-1' } as const;

  it('Not yet only dismisses the notification', async () => {
    const notifications = fakeNotifications();
    const client = fakeClient({});
    const outcome = await answerReminder(
      { ...startedToday, action: 'not-yet' },
      { client, notifications, today: '2026-12-19' },
    );
    expect(outcome).toBe('dismissed');
    expect(notifications.dismissNotificationAsync).toHaveBeenCalledWith('notif-1');
    expect(client.rpc).not.toHaveBeenCalled();
    expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it("Started today logs the member's start dated today, dismisses and confirms", async () => {
    const notifications = fakeNotifications();
    const client = fakeClient({
      data: { period_id: 'p1', start_date: '2026-12-19', already_logged: false, member_name: 'Jendric', is_self: false },
    });
    const outcome = await answerReminder(startedToday, { client, notifications, today: '2026-12-19' });

    expect(outcome).toBe('logged');
    expect(client.rpc).toHaveBeenCalledWith('log_period_start_from_reminder', {
      p_member_id: 'member-jen',
      p_start_date: '2026-12-19',
    });
    expect(notifications.dismissNotificationAsync).toHaveBeenCalledWith('notif-1');
    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: 'period-logged-member-jen',
      content: {
        title: 'Period start logged',
        body: "Jendric's period start is logged for today (Dec 19). Reminders stop for everyone.",
        data: { type: 'period-logged', memberId: 'member-jen' },
      },
      trigger: { channelId: 'lunari-reminders' },
    });
  });

  it('words the confirmation for your own period', async () => {
    const notifications = fakeNotifications();
    const client = fakeClient({
      data: { period_id: 'p1', start_date: '2026-12-19', already_logged: false, member_name: 'Jendric', is_self: true },
    });
    await answerReminder(startedToday, { client, notifications, today: '2026-12-19' });
    expect(notifications.scheduleNotificationAsync.mock.calls[0][0].content.body).toBe(
      'Your period start is logged for today (Dec 19). Reminders stop for everyone.',
    );
  });

  it('says when someone already logged the start', async () => {
    const notifications = fakeNotifications();
    const client = fakeClient({
      data: { period_id: 'p1', start_date: '2026-12-18', already_logged: true, member_name: 'Jendric', is_self: false },
    });
    const outcome = await answerReminder(startedToday, { client, notifications, today: '2026-12-19' });
    expect(outcome).toBe('already-logged');
    expect(notifications.scheduleNotificationAsync.mock.calls[0][0].content).toMatchObject({
      title: 'Already logged',
      body: "Jendric's period start was already logged for Dec 18.",
    });
  });

  it('tells a Planner why their Started today was refused', async () => {
    const notifications = fakeNotifications();
    const message = 'You’re a Planner in this household, so you can view this but not change it.';
    const client = fakeClient({ error: { code: '42501', message, details: 'planner_view_only' } });
    const outcome = await answerReminder(startedToday, { client, notifications, today: '2026-12-19' });
    expect(outcome).toBe('failed');
    expect(notifications.scheduleNotificationAsync.mock.calls[0][0].content.body).toBe(message);
  });

  it('keeps the reminder and explains when the start cannot be logged', async () => {
    const notifications = fakeNotifications();
    const client = fakeClient({ error: { message: 'network down' } });
    const outcome = await answerReminder(startedToday, { client, notifications, today: '2026-12-19' });
    expect(outcome).toBe('failed');
    expect(notifications.dismissNotificationAsync).not.toHaveBeenCalled();
    expect(notifications.scheduleNotificationAsync.mock.calls[0][0].content).toMatchObject({
      title: 'Could not log the start',
      body: 'Open Lunari to log it, or press Started today again.',
    });
  });

  it('fails the same way when there is no Supabase client', async () => {
    const notifications = fakeNotifications();
    const outcome = await answerReminder(startedToday, { client: null, notifications, today: '2026-12-19' });
    expect(outcome).toBe('failed');
    expect(notifications.dismissNotificationAsync).not.toHaveBeenCalled();
  });
});

describe('reminders sent as silent pushes', () => {
  // As expo-notifications hands a data-only push to the background task on
  // Android: the Expo push `data` arrives as a JSON string in data.dataString.
  function silentPush(data: Record<string, unknown>) {
    return { data: { dataString: JSON.stringify(data), body: JSON.stringify(data) }, notification: null, messageId: 'm1' };
  }
  const pushData = {
    type: 'period-reminder',
    memberId: 'member-jen',
    reminderId: 'rem-1',
    reminderTitle: 'Lunari reminder',
    reminderBody: "Jendric's period may start today (estimate).",
  };

  it('reads the reminder from the push data', () => {
    expect(parseReminderPush(silentPush(pushData))).toEqual({
      memberId: 'member-jen',
      reminderId: 'rem-1',
      title: 'Lunari reminder',
      body: "Jendric's period may start today (estimate).",
      canLog: true,
    });
  });

  it('ignores button presses, other pushes and malformed data', () => {
    expect(parseReminderPush(response(STARTED_TODAY, { data: reminderData }))).toBeNull();
    expect(parseReminderPush(silentPush({ ...pushData, type: 'something-else' }))).toBeNull();
    expect(parseReminderPush(silentPush({ ...pushData, reminderBody: '' }))).toBeNull();
    expect(parseReminderPush({ data: { dataString: '{oops' }, notification: null })).toBeNull();
    expect(parseReminderPush(null)).toBeNull();
  });

  it('shows the reminder with the Started today / Not yet category, once per reminder', async () => {
    const notifications = fakeNotifications();
    await showReminder(parseReminderPush(silentPush(pushData))!, notifications);
    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: 'reminder-rem-1',
      content: {
        title: 'Lunari reminder',
        body: "Jendric's period may start today (estimate).",
        data: { type: 'period-reminder', memberId: 'member-jen', reminderId: 'rem-1' },
        categoryIdentifier: REMINDER_CATEGORY,
      },
      trigger: { channelId: 'lunari-reminders' },
    });
  });

  it('a shown reminder parses back into button answers', () => {
    const shown = response(NOT_YET, { data: { type: 'period-reminder', memberId: 'member-jen', reminderId: 'rem-1' } });
    expect(parseReminderResponse(shown)).toEqual({ action: 'not-yet', memberId: 'member-jen', notificationId: 'notif-1' });
  });
});
