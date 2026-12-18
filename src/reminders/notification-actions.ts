import { formatShortDate } from '@/periods/dates';

/** Category sent with every reminder push (expo-notifications rejects ':' and '-'). */
export const REMINDER_CATEGORY = 'periodreminder';
export const STARTED_TODAY = 'started-today';
export const NOT_YET = 'not-yet';
/** Android runs this task when a reminder button is pressed while Lunari is not in front. */
export const REMINDER_ACTION_TASK = 'lunari-reminder-actions';
const CHANNEL = 'lunari-reminders';

export type ReminderAnswer = {
  action: 'started-today' | 'not-yet' | 'open';
  memberId: string;
  notificationId: string;
};

type NotificationsApi = {
  dismissNotificationAsync: (identifier: string) => Promise<void>;
  scheduleNotificationAsync: (request: {
    identifier: string;
    content: { title: string; body: string; data: Record<string, string> };
    trigger: { channelId: string };
  }) => Promise<string>;
  setNotificationCategoryAsync: (
    identifier: string,
    actions: { identifier: string; buttonTitle: string; options: { opensAppToForeground: boolean } }[],
  ) => Promise<unknown>;
};

type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
};

export function registerReminderCategory(notifications: Pick<NotificationsApi, 'setNotificationCategoryAsync'>) {
  return notifications.setNotificationCategoryAsync(REMINDER_CATEGORY, [
    { identifier: STARTED_TODAY, buttonTitle: 'Started today', options: { opensAppToForeground: false } },
    { identifier: NOT_YET, buttonTitle: 'Not yet', options: { opensAppToForeground: false } },
  ]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function contentData(content: Record<string, unknown>): Record<string, unknown> | null {
  if (isRecord(content.data)) return content.data;
  // Android's background task gets the push data as a JSON string.
  if (typeof content.dataString === 'string') {
    try {
      const parsed: unknown = JSON.parse(content.dataString);
      return isRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Reads a notification response (from the listener or the background task)
 * into what the user asked for, or null when it is not a Lunari reminder.
 */
export function parseReminderResponse(response: unknown): ReminderAnswer | null {
  if (!isRecord(response) || typeof response.actionIdentifier !== 'string') return null;
  const request = isRecord(response.notification) ? response.notification.request : null;
  if (!isRecord(request) || typeof request.identifier !== 'string' || !isRecord(request.content)) return null;
  const data = contentData(request.content);
  if (!data || typeof data.memberId !== 'string' || !data.memberId) return null;

  const base = { memberId: data.memberId, notificationId: request.identifier };
  const isButton = response.actionIdentifier === STARTED_TODAY || response.actionIdentifier === NOT_YET;
  if (data.type === 'period-reminder') {
    return { ...base, action: isButton ? (response.actionIdentifier as 'started-today' | 'not-yet') : 'open' };
  }
  if (data.type === 'period-logged' && !isButton) return { ...base, action: 'open' };
  return null;
}

type LoggedStart = {
  start_date: string;
  already_logged: boolean;
  member_name: string;
  is_self: boolean;
};

function confirmationText(result: LoggedStart) {
  const owner = result.is_self ? 'Your' : `${result.member_name}'s`;
  const date = formatShortDate(result.start_date, false);
  return result.already_logged
    ? { title: 'Already logged', body: `${owner} period start was already logged for ${date}.` }
    : { title: 'Period start logged', body: `${owner} period start is logged for today (${date}). Reminders stop for everyone.` };
}

/**
 * Carries out a reminder button press. Not yet only dismisses (the next day's
 * reminder still comes); Started today logs the start dated `today` and posts
 * a confirmation. A failed log keeps the reminder so it can be pressed again.
 */
export async function answerReminder(
  answer: ReminderAnswer,
  deps: { client: RpcClient | null; notifications: Omit<NotificationsApi, 'setNotificationCategoryAsync'>; today: string },
): Promise<'dismissed' | 'logged' | 'already-logged' | 'failed'> {
  const { client, notifications, today } = deps;
  if (answer.action === 'not-yet') {
    await notifications.dismissNotificationAsync(answer.notificationId);
    return 'dismissed';
  }
  if (answer.action !== 'started-today') return 'dismissed';

  const confirm = (text: { title: string; body: string }) =>
    notifications.scheduleNotificationAsync({
      identifier: `period-logged-${answer.memberId}`,
      content: { ...text, data: { type: 'period-logged', memberId: answer.memberId } },
      trigger: { channelId: CHANNEL },
    });

  let result: LoggedStart | null = null;
  try {
    const response = client
      ? await client.rpc('log_period_start_from_reminder', { p_member_id: answer.memberId, p_start_date: today })
      : null;
    if (response && !response.error && isRecord(response.data)) result = response.data as LoggedStart;
  } catch {
    result = null;
  }

  if (!result) {
    await confirm({ title: 'Could not log the start', body: 'Open Lunari to log it, or press Started today again.' });
    return 'failed';
  }
  await notifications.dismissNotificationAsync(answer.notificationId);
  await confirm(confirmationText(result));
  return result.already_logged ? 'already-logged' : 'logged';
}
