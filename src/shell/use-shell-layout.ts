import { useWindowDimensions } from 'react-native';

import { shellLayoutFor, type ShellLayout } from './layout';

export function useShellLayout(): ShellLayout {
  const { width } = useWindowDimensions();
  return shellLayoutFor(width);
}
