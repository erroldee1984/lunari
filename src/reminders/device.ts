import type { SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import type { DevicePushToken } from 'expo-notifications';
import { Platform } from 'react-native';

import { getDeviceTimezone } from '@/household/api';
import { getSupabase } from '@/lib/supabase';
import { loadNotifications } from '@/reminders/load-notifications';
import { loadStorage } from '@/reminders/load-storage';
import { registerReminderCategory, REMINDER_ACTION_TASK } from '@/reminders/notification-actions';

const INSTALLATION_KEY = 'lunari.reminder-installation-id';
const CHANNEL = 'lunari-reminders';

let generation = 0;
let disconnecting = false;
let queued: Promise<unknown> = Promise.resolve();
let creatingInstallationId: Promise<string> | undefined;

function serialize<T>(run: () => Promise<T>): Promise<T> {
  const next = queued.then(run);
  queued = next.catch(() => {});
  return next;
}

async function readInstallationId() {
  const storage = await loadStorage();
  return storage.getItem(INSTALLATION_KEY);
}

function getInstallationId(): Promise<string> {
  creatingInstallationId ??= (async () => {
    const existing = await readInstallationId();
    if (existing) return existing;

    const { randomUUID } = await import('expo-crypto');
    const storage = await loadStorage();
    const id = randomUUID();
    await storage.setItem(INSTALLATION_KEY, id);
    return id;
  })().catch((error) => {
    creatingInstallationId = undefined;
    throw error;
  });
  return creatingInstallationId;
}

async function unregister(client: SupabaseClient) {
  const id = await readInstallationId();
  if (!id) return;
  const { error } = await client.rpc('unregister_reminder_device', { p_device_id: id });
  if (error) throw error;
}

// Revoke while the current session is still available. An already started
// device write finishes before revocation, and a pending token fetch is ignored.
export async function signOutWithReminderCleanup(client: SupabaseClient) {
  if (Platform.OS !== 'android') return client.auth.signOut({ scope: 'local' });

  disconnecting = true;
  generation += 1;
  try {
    return await serialize(async () => {
      try {
        await unregister(client);
      } catch {
        throw new Error('Could not disconnect reminders on this device. Check your connection and try signing out again.');
      }
      return client.auth.signOut({ scope: 'local' });
    });
  } finally {
    disconnecting = false;
  }
}

async function prepareNotifications() {
  const notifications = await loadNotifications();
  await notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Period reminders',
    importance: notifications.AndroidImportance.HIGH,
    lockscreenVisibility: notifications.AndroidNotificationVisibility.PRIVATE,
  });
  // Android keeps both between launches; registering again is harmless. A
  // category failure only loses the buttons, so it must not stop registration.
  try {
    await registerReminderCategory(notifications);
  } catch {
    // The next sync tries again.
  }
  // Reminders arrive as silent pushes that the background task presents, so a
  // failure here must stop device setup rather than dropping reminders.
  await notifications.registerTaskAsync(REMINDER_ACTION_TASK);
  return notifications;
}

/** Whether this phone already allows Lunari notifications, without prompting. */
export async function getReminderPermission(): Promise<boolean> {
  const notifications = await loadNotifications();
  return (await notifications.getPermissionsAsync()).granted;
}

export async function requestReminderPermission(): Promise<boolean> {
  const notifications = await prepareNotifications();
  const existing = await notifications.getPermissionsAsync();
  if (existing.granted) return true;
  return (await notifications.requestPermissionsAsync()).granted;
}

export async function openReminderBatterySettings(): Promise<void> {
  const { ActivityAction, startActivityAsync } = await import('expo-intent-launcher');
  await startActivityAsync(ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
}

export async function syncAndroidReminderDevice(memberId: string, devicePushToken?: DevicePushToken): Promise<string | null> {
  if (Platform.OS !== 'android' || disconnecting) return null;
  const expectedGeneration = generation;
  const client = getSupabase();
  if (!client) return null;
  const notifications = await prepareNotifications();
  const { granted } = await notifications.getPermissionsAsync();
  if (!granted) {
    return serialize(async () => {
      if (generation === expectedGeneration) await unregister(client);
      return null;
    });
  }

  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) throw new Error('No Expo project is configured for reminders.');
  const token = await notifications.getExpoPushTokenAsync({ projectId, devicePushToken });
  const deviceId = await getInstallationId();
  const timezone = getDeviceTimezone();

  return serialize(async () => {
    if (generation !== expectedGeneration || disconnecting) return null;
    const { error } = await client.rpc('register_reminder_device', {
      p_member_id: memberId,
      p_device_id: deviceId,
      p_token: token.data,
      p_timezone: timezone,
    });
    if (error) throw error;
    return timezone;
  });
}
