import * as Updates from 'expo-updates';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, spacing } from '@/theme/tokens';
import { formatVersionLine, readAppVersionInfo } from '@/updates/app-version';

export function VersionFooter() {
  if (Platform.OS === 'web') {
    return <VersionFooterView line={formatVersionLine(readAppVersionInfo())} />;
  }
  return <NativeVersionFooter />;
}

function NativeVersionFooter() {
  const { currentlyRunning, isUpdatePending } = Updates.useUpdates();
  const [restarting, setRestarting] = useState(false);

  const baseInfo = readAppVersionInfo();
  const updatedAt =
    !currentlyRunning.isEmbeddedLaunch && currentlyRunning.createdAt != null
      ? currentlyRunning.createdAt
      : baseInfo.updatedAt;
  const line = formatVersionLine({ version: baseInfo.version, updatedAt });

  const handleRestart = async () => {
    if (restarting) return;
    setRestarting(true);
    try {
      await Updates.reloadAsync();
    } catch {
      setRestarting(false);
    }
  };

  return (
    <VersionFooterView
      line={line}
      updatePending={isUpdatePending}
      restarting={restarting}
      onRestart={handleRestart}
    />
  );
}

function VersionFooterView({
  line,
  updatePending = false,
  restarting = false,
  onRestart,
}: {
  line: string;
  updatePending?: boolean;
  restarting?: boolean;
  onRestart?: () => void;
}) {
  return (
    <View testID="settings-version-footer" style={styles.footer}>
      <Text style={styles.text}>{line}</Text>
      {updatePending && onRestart ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Update ready · Restart"
          disabled={restarting}
          onPress={onRestart}
          style={({ pressed }) => [styles.actionButton, (pressed || restarting) && styles.pressed]}
        >
          <Text style={styles.actionText}>
            {restarting ? 'Restarting…' : 'Update ready · Restart'}
          </Text>
        </Pressable>
      ) : null}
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
  actionButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  actionText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 11,
    lineHeight: 16,
    color: colors.berry,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
});
