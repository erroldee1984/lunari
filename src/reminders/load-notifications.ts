/** Loads expo-notifications only where it is used (Android), never at web start-up. */
export function loadNotifications() {
  return import('expo-notifications');
}
