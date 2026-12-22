import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { MemberRole } from '@/household/types';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

const QUESTION = 'How will you use Lunari?';

const CHOICES: readonly { role: MemberRole; title: string; description: string }[] = [
  {
    role: 'member',
    title: 'I track my cycle',
    description: 'Join as a Member. Lunari tracks your periods, and you can log and edit.',
  },
  {
    role: 'planner',
    title: 'I’m just planning',
    description: 'Join as a Planner. You aren’t tracked, and you can view everything and use the Planner.',
  },
];

/** Asks someone joining a household for their role. Nothing is chosen for them. */
export function RoleChoice({
  value,
  disabled = false,
  onChange,
}: {
  value: MemberRole | null;
  disabled?: boolean;
  onChange: (role: MemberRole) => void;
}) {
  return (
    <View accessibilityLabel={QUESTION} accessibilityRole="radiogroup" style={styles.group}>
      <Text style={styles.question}>{QUESTION}</Text>
      {CHOICES.map((choice) => {
        const selected = choice.role === value;
        return (
          <Pressable
            key={choice.role}
            // One label, because web screen readers never get an accessibilityHint.
            accessibilityLabel={`${choice.title}. ${choice.description}`}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            aria-checked={selected}
            disabled={disabled}
            onPress={() => onChange(choice.role)}
            style={[styles.option, selected && styles.optionSelected]}
          >
            <Text style={[styles.title, selected && styles.titleSelected]}>{choice.title}</Text>
            <Text style={styles.description}>{choice.description}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  question: { fontFamily: fonts.body.semiBold, fontSize: 13, color: colors.mutedPlum },
  option: {
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 2,
    backgroundColor: colors.white,
  },
  optionSelected: { borderColor: colors.berry, backgroundColor: colors.blush },
  title: { fontFamily: fonts.body.semiBold, fontSize: 14, color: colors.mutedPlum },
  titleSelected: { color: colors.berry },
  description: { fontFamily: fonts.body.regular, fontSize: 12, lineHeight: 17, color: colors.plumSoft },
});
