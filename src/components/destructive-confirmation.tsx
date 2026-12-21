import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius, spacing } from '@/theme/tokens';

export function DestructiveConfirmation({ title, detail, action, busy, error, onCancel, onConfirm }: {
  title: string;
  detail?: string;
  action: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <View style={styles.body}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {detail ? <Text style={styles.hint}>{detail}</Text> : null}
      <Text style={styles.hint}>This can’t be undone.</Text>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={onCancel} style={styles.button}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action}
          accessibilityState={{ busy }}
          disabled={busy}
          onPress={onConfirm}
          style={[styles.button, styles.confirm]}
        >
          <Text style={styles.confirmText}>{busy ? 'Saving…' : action}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.sm, paddingVertical: spacing.sm },
  title: { fontFamily: fonts.display.extraBold, fontSize: 18, color: colors.mutedPlum },
  hint: { fontFamily: fonts.body.regular, fontSize: 13, color: colors.plumSoft },
  error: { fontFamily: fonts.body.regular, fontSize: 13, color: colors.error },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, justifyContent: 'flex-end' },
  button: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.blush,
  },
  confirm: { backgroundColor: colors.error },
  cancelText: { fontFamily: fonts.body.semiBold, color: colors.berry },
  confirmText: { fontFamily: fonts.body.semiBold, color: colors.white },
});
