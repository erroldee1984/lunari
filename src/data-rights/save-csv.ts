import { Directory } from 'expo-file-system';
import { Platform } from 'react-native';

export async function savePeriodCsv(csv: string): Promise<'download' | 'saved' | 'cancelled'> {
  const filename = `lunari-periods-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=UTF-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    try {
      anchor.click();
    } finally {
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return 'download';
  }

  let directory: Directory;
  try {
    directory = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ERR_PICKER_CANCELLED') {
      return 'cancelled';
    }
    throw error;
  }

  const file = directory.createFile(filename, 'text/csv');
  try {
    await file.write(csv);
  } catch (error) {
    try {
      file.delete();
    } catch {
      // Keep the write error as the user-facing failure.
    }
    throw error;
  }
  return 'saved';
}
