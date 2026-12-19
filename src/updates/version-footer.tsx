import * as Updates from 'expo-updates';
import { useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, spacing } from '@/theme/tokens';
import { STABLE_APK_DOWNLOAD_URL } from '@/updates/apk-release-check';
import {
  formatVersionLine,
  readAppVersionInfo,
  readInstalledApkVersion,
} from '@/updates/app-version';
import { useNewApkNotice } from '@/updates/use-new-apk-notice';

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
  const newerApkVersion = useNewApkNotice(readInstalledApkVersion());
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

  const handleDownloadApk = () => {
    void Linking.openURL(STABLE_APK_DOWNLOAD_URL).catch(() => {});
  };

  return (
    <VersionFooterView
      line={line}
      updatePending={isUpdatePending}
      restarting={restarting}
      onRestart={handleRestart}
      newerApkVersion={newerApkVersion}
      onDownloadApk={handleDownloadApk}
    />
  );
}

function VersionFooterView({
  line,
  updatePending = false,
  restarting = false,
  onRestart,
  newerApkVersion = null,
  onDownloadApk,
}: {
  line: string;
  updatePending?: boolean;
  restarting?: boolean;
  onRestart?: () => void;
  newerApkVersion?: string | null;
  onDownloadApk?: () => void;
}) {
  const restartLabel = restarting ? 'Restarting…' : 'Update ready · Restart';
  const downloadLabel = newerApkVersion
    ? `New version ${newerApkVersion} available · Download`
    : null;

  return (
    <View testID="settings-version-footer" style={styles.footer}>
      <Text style={styles.text}>{line}</Text>
      {updatePending && onRestart ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={restartLabel}
          disabled={restarting}
          onPress={onRestart}
          style={({ pressed }) => [styles.actionButton, (pressed || restarting) && styles.pressed]}
        >
          <Text style={styles.actionText}>{restartLabel}</Text>
        </Pressable>
      ) : null}
      {downloadLabel && onDownloadApk ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={downloadLabel}
          onPress={onDownloadApk}
          style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
        >
          <Text style={styles.actionText}>{downloadLabel}</Text>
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
