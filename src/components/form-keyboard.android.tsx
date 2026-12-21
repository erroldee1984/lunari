import { useCallback, type ComponentProps } from 'react';
import type { ScrollView, ViewProps } from 'react-native';
import {
  KeyboardAvoidingView,
  KeyboardAwareScrollView,
  KeyboardProvider,
  type KeyboardAwareScrollViewRef,
} from 'react-native-keyboard-controller';

import { spacing } from '@/theme/tokens';

export const FormKeyboardProvider = KeyboardProvider;

/** Use this for a screen containing text inputs. */
export function FormScrollView({ ref, ...props }: ComponentProps<typeof ScrollView>) {
  const setRef = useCallback((scrollView: KeyboardAwareScrollViewRef | null) => {
    if (typeof ref === 'function') return ref(scrollView);
    if (ref) ref.current = scrollView;
  }, [ref]);

  return (
    <KeyboardAwareScrollView
      ref={setRef}
      bottomOffset={spacing.sm}
      keyboardShouldPersistTaps="handled"
      {...props}
    />
  );
}

export function SheetKeyboardView(props: ViewProps) {
  // Android's ScrollView brings a focused child into view when its viewport shrinks.
  return <KeyboardAvoidingView {...props} automaticOffset behavior="height" />;
}
