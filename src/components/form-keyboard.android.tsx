import { useCallback, type ComponentProps } from 'react';
import type { ScrollView, ViewProps } from 'react-native';
import {
  KeyboardAvoidingView,
  KeyboardAwareScrollView,
  KeyboardProvider,
  useReanimatedKeyboardAnimation,
  type KeyboardAwareScrollViewRef,
} from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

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

/** The space under a sheet's content: clears the navigation bar, and gives way 1:1 as the keyboard covers it. */
export function SheetBottomSpace({ inset }: { inset: number }) {
  const { height } = useReanimatedKeyboardAnimation();
  const closed = inset + spacing.md;
  const open = spacing.sm;
  // Floating and toolbar keyboards report height 0 with progress 1, so reading height keeps the gap.
  const style = useAnimatedStyle(() => ({ height: Math.max(open, closed + height.value) }));
  return <Animated.View testID="sheet-bottom-space" style={style} />;
}
