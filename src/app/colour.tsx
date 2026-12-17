import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { closeModalPanel, ModalPanel } from '@/components/modal-panel';
import { MemberColorSwatches, useMemberColorChange } from '@/household/member-color-swatches';
import { colors, fonts, radius } from '@/theme/tokens';

/** A member's colour picker, opened by tapping their ring on a Home card. */
export default function MemberColourScreen() {
  const { memberId } = useLocalSearchParams<{ memberId?: string }>();
  const { members } = useAuth();
  const { changeColor, savingIds, message, error } = useMemberColorChange();
  const target = members.find((m) => m.id === memberId) ?? null;

  return (
    <ModalPanel name="colour" onDismiss={closeModalPanel}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {target ? `${target.display_name}'s colour` : 'Member colour'}
        </Text>
        <Pressable
          accessibilityLabel="Close panel"
          accessibilityRole="button"
          onPress={closeModalPanel}
          style={styles.closeIcon}
        >
          <Ionicons name="close" size={20} color={colors.mutedPlum} />
        </Pressable>
      </View>

      {target ? (
        <>
          <Text style={styles.hint}>
            Used for {target.display_name}&apos;s dots on the calendar and everywhere else in the household.
          </Text>
          <MemberColorSwatches
            disabled={savingIds.has(target.id)}
            member={target}
            members={members}
            onPick={(color) => {
              void changeColor(target, color);
            }}
          />
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : message ? (
            <Text accessibilityLiveRegion="polite" style={styles.message}>
              {message}
            </Text>
          ) : null}
        </>
      ) : (
        <Text style={styles.hint}>This member is no longer in your household.</Text>
      )}

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={closeModalPanel}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
        >
          <Text style={styles.secondaryButtonText}>Done</Text>
        </Pressable>
      </View>
    </ModalPanel>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { fontFamily: fonts.display.extraBold, fontSize: 18, color: colors.mutedPlum, flex: 1 },
  closeIcon: { padding: 4 },
  hint: { fontFamily: fonts.body.regular, fontSize: 11, lineHeight: 15, color: colors.plumSoft, marginBottom: 14 },
  message: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.berry, marginTop: 10 },
  // Same error red as Settings.
  error: { fontFamily: fonts.body.regular, fontSize: 13, color: '#B4234F', marginTop: 10 },
  actions: { flexDirection: 'row', marginTop: 18 },
  secondaryButton: {
    flex: 1,
    backgroundColor: colors.white,
    borderColor: colors.berry,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  secondaryButtonText: { fontFamily: fonts.body.semiBold, fontSize: 13, color: colors.berry },
  pressed: { opacity: 0.8 },
});
