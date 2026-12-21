import { Fragment } from 'react';
import { KeyboardAvoidingView, Platform, type ViewProps } from 'react-native';

export { ScrollView as FormScrollView } from 'react-native';
export const FormKeyboardProvider = Fragment;

export function SheetKeyboardView(props: ViewProps) {
  return <KeyboardAvoidingView {...props} behavior={Platform.OS === 'ios' ? 'padding' : undefined} />;
}
