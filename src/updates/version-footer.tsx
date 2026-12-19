import * as Updates from 'expo-updates';
import { useRef, useState } from 'react';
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
  const restartingRef = useRef(false);

  const baseInfo = readAppVersionInfo();
  const updatedAt =
    !currentlyRunning.isEmbeddedLaunch && currentlyRunning.createdAt != null
      ? currentlyRunning.createdAt
      : baseInfo.updatedAt;
  const line = formatVersionLine({ version: baseInfo.version, updatedAt });

  const handleRestart = async () => {
    if (restartingRef.current) return;
    restartingRef.current = true;
    setRestarting(true);
    try {
      await Updates.reloadAsync();
    } catch {
      restartingRef.current = false;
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
  const actionLabel = restarting ? 'Restarting…' : 'Update ready · Restart';

  return (
    <View testID="settings-version-footer" style={styles.footer}>
      <Text style={styles.text}>{line}</Text>
      {updatePending && onRestart ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          disabled={restarting}
          onPress={onRestart}
          style={({ pressed }) => [styles.actionButton, (pressed || restarting) && styles.pressed]}
        >
          <Text style={styles.actionText}>{actionLabel}</Text>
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
