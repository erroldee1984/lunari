import { Pressable, StyleSheet, Text } from 'react-native';

import { closeModalPanel, ModalPanel } from '@/components/modal-panel';
import { colors, fonts, radius } from '@/theme/tokens';

/** Shown to a Planner who reaches an editing panel by its address. */
export function ViewOnlyPanel({ name }: { name: string }) {
  return (
    <ModalPanel name={name} onDismiss={closeModalPanel}>
      <Text accessibilityRole="header" style={styles.title}>Planner · view only</Text>
      <Text style={styles.body}>
        Planners can see everything here but not change it. A Member can change your role in Settings.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={closeModalPanel}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Text style={styles.buttonText}>Close</Text>
      </Pressable>
    </ModalPanel>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.display.extraBold, fontSize: 18, color: colors.mutedPlum },
  body: { fontFamily: fonts.body.regular, fontSize: 13, lineHeight: 19, color: colors.plumSoft, marginTop: 6 },
  button: {
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 9,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginTop: 18,
  },
  buttonText: { fontFamily: fonts.body.semiBold, fontSize: 13, color: colors.white },
  pressed: { opacity: 0.8 },
});
