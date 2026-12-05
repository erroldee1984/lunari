import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { EmptyState, Screen } from '@/components/screen';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

export default function LogScreen() {
  return (
    <Screen title="Log a period">
      <EmptyState
        icon={<Ionicons name="water-outline" size={32} color={colors.berry} />}
        title="Logging is coming soon"
        body="You'll be able to log a start and end date for anyone in your household from here."
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
      >
        <Text style={styles.buttonText}>Close</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: 'center',
    borderWidth: 1.5,
    borderColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 9,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.white,
  },
  buttonText: { color: colors.berry, fontFamily: fonts.body.semiBold, fontSize: 14 },
});
