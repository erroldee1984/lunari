import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { formatHouseholdError } from '@/household/api';
import type { Member } from '@/household/types';
import { getColorOptions, getMemberColorLabel, type MemberColorKey } from '@/theme/member-colors';
import { colors, fonts } from '@/theme/tokens';

/**
 * Saves a member's new colour, one change per member at a time. `message` confirms
 * the change ("Lyn is now Teal.") and `error` explains a failure, e.g. when another
 * device took the colour first (the members list is reloaded in that case).
 */
export function useMemberColorChange() {
  const { updateMemberColor } = useAuth();
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(() => new Set());
  const savingRef = useRef(new Set<string>());
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const changeColor = useCallback(
    async (target: Member, color: MemberColorKey) => {
      if (target.color === color || savingRef.current.has(target.id)) return;
      savingRef.current.add(target.id);
      setSavingIds(new Set(savingRef.current));
      setError(null);
      setMessage(null);
      try {
        await updateMemberColor(target.id, color);
        setMessage(`${target.display_name} is now ${getMemberColorLabel(color)}.`);
      } catch (err) {
        setError(formatHouseholdError(err));
      } finally {
        savingRef.current.delete(target.id);
        setSavingIds(new Set(savingRef.current));
      }
    },
    [updateMemberColor],
  );

  return { changeColor, savingIds, message, error };
}

/**
 * The 8 member colours as round swatches. The member's colour has a ring and a tick;
 * colours another household member uses are faded and can't be picked.
 */
export function MemberColorSwatches({
  member,
  members,
  disabled = false,
  onPick,
}: {
  member: Member;
  members: readonly Member[];
  disabled?: boolean;
  onPick: (color: MemberColorKey) => void;
}) {
  return (
    <View
      accessibilityLabel={`${member.display_name}'s colour`}
      accessibilityRole="radiogroup"
      testID={`color-swatches-${member.id}`}
      style={styles.swatches}
    >
      {getColorOptions(member, members).map((option) => {
        const taken = option.takenBy !== null;
        return (
          <Pressable
            key={option.key}
            accessibilityLabel={taken ? `${option.label}, used by ${option.takenBy}` : option.label}
            accessibilityRole="radio"
            accessibilityState={{ checked: option.selected, disabled: taken || disabled }}
            disabled={taken || disabled}
            onPress={() => onPick(option.key)}
            style={[styles.ring, option.selected && { borderColor: option.hex }, taken && styles.taken]}
          >
            <View style={[styles.swatch, { backgroundColor: option.hex }]}>
              {option.selected ? <Text style={styles.tick}>✓</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  // A 2px ring with a 2px gap around the selected 26px swatch, as in the prototype.
  ring: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  tick: { fontFamily: fonts.body.bold, fontSize: 13, lineHeight: 16, color: colors.white },
  taken: { opacity: 0.22 },
});
