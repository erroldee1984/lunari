import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, spacing } from '@/theme/tokens';
import { formatVersionLine, readAppVersionInfo } from '@/updates/app-version';

export function VersionFooter() {
  const line = formatVersionLine(readAppVersionInfo());

  return (
    <View testID="settings-version-footer" style={styles.footer}>
      <Text style={styles.text}>{line}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  text: {
    fontFamily: fonts.body.regular,
    fontSize: 11,
    lineHeight: 16,
    color: colors.plumSoft,
    textAlign: 'center',
  },
});
