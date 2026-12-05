import { Image, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, spacing } from '@/theme/tokens';

const symbol = require('../../assets/lunari-symbol.png');

// Symbol is 256x234; keep its aspect ratio.
const ASPECT = 256 / 234;

export function BrandSymbol({ size = 34 }: { size?: number }) {
  return (
    <Image
      source={symbol}
      style={{ width: size * ASPECT, height: size }}
      resizeMode="contain"
      accessibilityIgnoresInvertColors
      accessible={false}
    />
  );
}

export function BrandLockup({ size = 34 }: { size?: number }) {
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="Lunari">
      <BrandSymbol size={size} />
      <Text style={[styles.word, { fontSize: size * 0.65 }]}>Lunari</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  word: { fontFamily: fonts.display.extraBold, color: colors.berry, letterSpacing: 0.2 },
});
