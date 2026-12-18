import type { DevicePushToken } from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { syncAndroidReminderDevice } from '@/reminders/device';

export function useReminderDevice() {
  const { member, refreshHousehold, status } = useAuth();
  const memberId = member?.id;
  const timezone = member?.timezone;

  useEffect(() => {
    if (Platform.OS !== 'android' || status !== 'ready' || !memberId) return;
    let active = true;
    let refreshing = false;
    let pending = false;
    let pendingToken: DevicePushToken | undefined;
    let tokenSubscription: { remove: () => void } | undefined;
    const sync = async (token?: DevicePushToken) => {
      if (!active) return;
      if (refreshing) {
        pending = true;
        if (token) pendingToken = token;
        return;
      }
      refreshing = true;
      try {
        const updatedTimezone = await syncAndroidReminderDevice(memberId, token);
        if (active && updatedTimezone && updatedTimezone !== timezone) await refreshHousehold();
      } catch {
        // The Settings permission button can retry and displays registration errors.
      } finally {
        refreshing = false;
        if (pending) {
          pending = false;
          const nextToken = pendingToken;
          pendingToken = undefined;
          void sync(nextToken);
        }
      }
    };

    void import('expo-notifications').then((notifications) => {
      if (!active) return;
      notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      tokenSubscription = notifications.addPushTokenListener((token) => { void sync(token); });
      void sync();
    }).catch(() => {});

    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') void sync();
    });
    return () => {
      active = false;
      tokenSubscription?.remove();
      appState.remove();
    };
  }, [memberId, refreshHousehold, status, timezone]);
}
