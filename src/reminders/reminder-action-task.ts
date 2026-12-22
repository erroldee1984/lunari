import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { getSupabase } from '@/lib/supabase';
import { getTodayIsoDate } from '@/periods/dates';
import { loadNotifications } from '@/reminders/load-notifications';
import {
  answerReminder,
  parseReminderPush,
  parseReminderResponse,
  REMINDER_ACTION_TASK,
  showReminder,
} from '@/reminders/notification-actions';

// Defined when the bundle loads (see index.ts), because Android starts the
// bundle headless to run it, even when Lunari is closed:
// - for every reminder push (a silent data push), to show the reminder,
//   with its buttons unless it is for a Planner;
// - when a reminder button is pressed while Lunari is in the background or
//   closed. When Lunari is in front, the response listener in
//   useNotificationResponses handles the press instead.
if (Platform.OS === 'android') {
  TaskManager.defineTask(REMINDER_ACTION_TASK, async ({ data }) => {
    const reminder = parseReminderPush(data);
    if (reminder) {
      await showReminder(reminder, await loadNotifications());
      return;
    }
    const answer = parseReminderResponse(data);
    if (!answer || answer.action === 'open') return;
    const notifications = await loadNotifications();
    // The date is the presser's local today, as when logging in the app.
    await answerReminder(answer, { client: getSupabase(), notifications, today: getTodayIsoDate() });
  });
}
