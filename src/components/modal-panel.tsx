import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SheetKeyboardView } from '@/components/form-keyboard';
import { useShellLayout } from '@/shell/use-shell-layout';
import { colors, radius, spacing } from '@/theme/tokens';

/** Close a transparent-modal route, falling back to Home when it was opened directly. */
export function closeModalPanel() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}

/**
 * The shell of a panel route (log, day details, member colour): a bottom sheet on
 * phones and a centred dialog on desktop, over a dimmed backdrop that dismisses it.
 * The surface's testID is `<name>-bottom-sheet` or `<name>-dialog`.
 * Use a regular ScrollView for long forms so the body can shrink with the sheet.
 */
export function ModalPanel({
  name,
  onDismiss,
  dismissDisabled = false,
  children,
}: {
  name: string;
  onDismiss: () => void;
  dismissDisabled?: boolean;
  children: ReactNode;
}) {
  const desktop = useShellLayout() === 'desktop';
  const insets = useSafeAreaInsets();

  return (
    <SheetKeyboardView style={[styles.overlay, desktop ? styles.overlayDesktop : styles.overlayPhone]}>
      <Pressable
        accessibilityLabel="Dismiss"
        accessibilityRole="button"
        disabled={dismissDisabled}
        onPress={onDismiss}
        style={styles.backdrop}
      />

      <View
        testID={desktop ? `${name}-dialog` : `${name}-bottom-sheet`}
        style={[
          styles.surface,
          desktop
            ? styles.dialogSurface
            : [styles.sheetSurface, { paddingBottom: Math.max(insets.bottom, spacing.md) }],
        ]}
      >
        {!desktop ? <View style={styles.handle} /> : null}
        {children}
      </View>
    </SheetKeyboardView>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, position: 'relative' },
  overlayDesktop: { justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
  overlayPhone: { justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(112, 82, 96, 0.35)',
  },
  surface: {
    backgroundColor: colors.warmIvory,
    borderColor: colors.line,
    borderWidth: 1,
    maxHeight: '88%',
  },
  dialogSurface: {
    width: '100%',
    maxWidth: 500,
    borderRadius: radius.lg,
    paddingHorizontal: 22,
    paddingVertical: 18,
    shadowColor: colors.mutedPlum,
    shadowOpacity: 0.28,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  sheetSurface: {
    width: '100%',
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderBottomWidth: 0,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.dustyRose,
    marginBottom: 12,
  },
});
