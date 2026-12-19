/** Loads AsyncStorage only where it is used (Android), never at module start-up. */
export async function loadStorage() {
  const { default: storage } = await import('@react-native-async-storage/async-storage');
  return storage;
}
