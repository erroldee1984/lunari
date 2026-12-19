import { Platform } from 'react-native';

import { requestReminderPermission, syncAndroidReminderDevice } from '@/reminders/device';
import { REMINDER_ACTION_TASK } from '@/reminders/notification-actions';

const mockRpc = jest.fn(async (..._args: unknown[]) => ({ data: null, error: null }));
const mockSetNotificationChannelAsync = jest.fn(async (..._args: unknown[]) => null);
const mockSetNotificationCategoryAsync = jest.fn(async (..._args: unknown[]) => ({}));
const mockRegisterTaskAsync = jest.fn(async (..._args: unknown[]) => undefined);
const mockGetPermissionsAsync = jest.fn(async () => ({ granted: true }));
const mockRequestPermissionsAsync = jest.fn(async () => ({ granted: true }));
const mockGetExpoPushTokenAsync = jest.fn(async (..._args: unknown[]) => ({ data: 'ExponentPushToken[test]' }));
const mockStorageGetItem = jest.fn(async (..._args: unknown[]) => 'device-1');
const mockStorageSetItem = jest.fn(async (..._args: unknown[]) => undefined);

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { easConfig: { projectId: 'project-1' } },
}));
jest.mock('@/household/api', () => ({
  getDeviceTimezone: () => 'Asia/Manila',
}));
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ rpc: (...args: unknown[]) => mockRpc(...args) }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (...args: unknown[]) => mockStorageGetItem(...args),
    setItem: (...args: unknown[]) => mockStorageSetItem(...args),
  },
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => 'device-generated',
}));
jest.mock('@/reminders/load-notifications', () => ({
  loadNotifications: async () => ({
    AndroidImportance: { HIGH: 4 },
    AndroidNotificationVisibility: { PRIVATE: 0 },
    setNotificationChannelAsync: (...args: unknown[]) => mockSetNotificationChannelAsync(...args),
    setNotificationCategoryAsync: (...args: unknown[]) => mockSetNotificationCategoryAsync(...args),
    registerTaskAsync: (...args: unknown[]) => mockRegisterTaskAsync(...args),
    getPermissionsAsync: () => mockGetPermissionsAsync(),
    requestPermissionsAsync: () => mockRequestPermissionsAsync(),
    getExpoPushTokenAsync: (...args: unknown[]) => mockGetExpoPushTokenAsync(...args),
  }),
}));

beforeEach(() => {
  jest.resetAllMocks();
  jest.replaceProperty(Platform, 'OS', 'android');
  mockSetNotificationChannelAsync.mockResolvedValue(null);
  mockSetNotificationCategoryAsync.mockResolvedValue({});
  mockRegisterTaskAsync.mockResolvedValue(undefined);
  mockGetPermissionsAsync.mockResolvedValue({ granted: true });
  mockRequestPermissionsAsync.mockResolvedValue({ granted: true });
  mockGetExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[test]' });
  mockRpc.mockResolvedValue({ data: null, error: null });
  mockStorageGetItem.mockResolvedValue('device-1');
  mockStorageSetItem.mockResolvedValue(undefined);
});

describe('syncAndroidReminderDevice', () => {
  it('rejects and skips device registration when background task registration fails', async () => {
    const failure = new Error('task registration failed');
    mockRegisterTaskAsync.mockRejectedValueOnce(failure);

    await expect(syncAndroidReminderDevice('member-1')).rejects.toThrow(failure);

    expect(mockRegisterTaskAsync).toHaveBeenCalledWith(REMINDER_ACTION_TASK);
    expect(mockGetExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('still registers the background task and device when category registration fails', async () => {
    mockSetNotificationCategoryAsync.mockRejectedValueOnce(new Error('category failed'));

    await expect(syncAndroidReminderDevice('member-1')).resolves.toBe('Asia/Manila');

    expect(mockRegisterTaskAsync).toHaveBeenCalledWith(REMINDER_ACTION_TASK);
    expect(mockRpc).toHaveBeenCalledWith('register_reminder_device', {
      p_member_id: 'member-1',
      p_device_id: 'device-1',
      p_token: 'ExponentPushToken[test]',
      p_timezone: 'Asia/Manila',
    });
  });
});

describe('requestReminderPermission', () => {
  it('rejects when background task registration fails so setup surfaces the error', async () => {
    const failure = new Error('task registration failed');
    mockRegisterTaskAsync.mockRejectedValueOnce(failure);

    await expect(requestReminderPermission()).rejects.toThrow(failure);

    expect(mockRegisterTaskAsync).toHaveBeenCalledWith(REMINDER_ACTION_TASK);
    expect(mockGetPermissionsAsync).not.toHaveBeenCalled();
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('still registers the background task and checks permission when category registration fails', async () => {
    mockSetNotificationCategoryAsync.mockRejectedValueOnce(new Error('category failed'));

    await expect(requestReminderPermission()).resolves.toBe(true);

    expect(mockRegisterTaskAsync).toHaveBeenCalledWith(REMINDER_ACTION_TASK);
    expect(mockGetPermissionsAsync).toHaveBeenCalledTimes(1);
  });
});
