import { Fragment } from 'react';
import { KeyboardAvoidingView, Platform, View, type ViewProps } from 'react-native';

import { spacing } from '@/theme/tokens';

export { ScrollView as FormScrollView } from 'react-native';
export const FormKeyboardProvider = Fragment;

export function SheetKeyboardView(props: ViewProps) {
  return <KeyboardAvoidingView {...props} behavior={Platform.OS === 'ios' ? 'padding' : undefined} />;
}

/** The space under a sheet's content, clear of the system bar. */
export function SheetBottomSpace({ inset }: { inset: number }) {
  return <View testID="sheet-bottom-space" style={{ height: inset + spacing.md }} />;
}
