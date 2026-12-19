import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { getSupabase } from '@/lib/supabase';
import { getTodayIsoDate } from '@/periods/dates';
import { usePeriods } from '@/periods/periods-context';
import { usePredictions } from '@/predictions/predictions-context';
import { loadNotifications } from '@/reminders/load-notifications';
import { answerReminder, parseReminderResponse } from '@/reminders/notification-actions';

/**
 * Handles reminder notifications once the household is loaded: a tap opens
 * Home on that member's card, and a button pressed while Lunari is in front
 * is answered here. Presses made while Lunari was in the background or closed
 * already ran in the background task, so they only refresh the data.
 */
// The launch response and the listener can both report the same tap.
const DUPLICATE_MS = 3000;
// Android hands the listener presses made while Lunari was closed as soon as
// it is added. The background task already answered those.
const REPLAY_MS = 1500;

export function useNotificationResponses() {
  const { status } = useAuth();
  const { refreshPeriods } = usePeriods();
  const { refreshPredictions } = usePredictions();
  const ready = status === 'ready';
  const lastHandled = useRef(new Map<string, number>());

  useEffect(() => {
    if (Platform.OS !== 'android' || !ready) return;
    let active = true;
    let refreshOnReturn = false;
    let listeningSince = Number.POSITIVE_INFINITY;
    let subscription: { remove: () => void } | undefined;
    const refresh = () => {
      void refreshPeriods();
      void refreshPredictions();
    };

    void loadNotifications().then((notifications) => {
      if (!active) return;
      const handle = async (response: unknown, fromLaunch: boolean) => {
        const answer = parseReminderResponse(response);
        if (!answer) return;
        const now = Date.now();
        const key = `${answer.notificationId}:${answer.action}`;
        if (now - (lastHandled.current.get(key) ?? Number.NEGATIVE_INFINITY) < DUPLICATE_MS) return;
        lastHandled.current.set(key, now);

        if (answer.action === 'open') {
          // `at` makes a repeat tap on the same member outline the card again.
          router.navigate({ pathname: '/', params: { member: answer.memberId, at: String(now) } });
          return;
        }
        if (AppState.currentState !== 'active') {
          refreshOnReturn = true;
          return;
        }
        // A press made while Lunari was closed or in the background already
        // ran in the background task; never answer it again here (a failed
        // one could otherwise log a start days later, dated that day).
        if (fromLaunch || now - listeningSince < REPLAY_MS) {
          refresh();
          return;
        }
        // Belt and braces: the task removes a reminder it answered.
        const presented = await notifications.getPresentedNotificationsAsync();
        if (!presented.some((item) => item.request.identifier === answer.notificationId)) {
          refresh();
          return;
        }
        await answerReminder(answer, { client: getSupabase(), notifications, today: getTodayIsoDate() });
        if (active) refresh();
      };

      void notifications.getLastNotificationResponseAsync().then((response) => {
        if (!response || !active) return;
        void notifications.clearLastNotificationResponseAsync();
        void handle(response, true);
      });
      listeningSince = Date.now();
      subscription = notifications.addNotificationResponseReceivedListener((response) => {
        void handle(response, false);
      });
    }).catch(() => {});

    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active' && refreshOnReturn) {
        refreshOnReturn = false;
        refresh();
      }
    });
    return () => {
      active = false;
      subscription?.remove();
      appState.remove();
    };
  }, [ready, refreshPeriods, refreshPredictions]);
}
