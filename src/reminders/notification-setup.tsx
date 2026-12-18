import { useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { openReminderBatterySettings, requestReminderPermission, syncAndroidReminderDevice } from '@/reminders/device';
import { colors, fonts, radius } from '@/theme/tokens';

export function NotificationSetup() {
  const { member, refreshHousehold } = useAuth();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  if (Platform.OS !== 'android') return null;

  const enable = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const granted = await requestReminderPermission();
      if (!granted) {
        setFeedback('To allow reminders, turn on notifications for Lunari in Android app settings.');
        return;
      }
      if (member) {
        const timezone = await syncAndroidReminderDevice(member.id);
        if (!timezone) throw new Error('Could not register the device.');
        if (timezone !== member.timezone) await refreshHousehold();
      }
      setFeedback('Notifications allowed.');
    } catch {
      setFeedback('Could not set up reminders on this device. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const openBatterySettings = async () => {
    try {
      await openReminderBatterySettings();
    } catch {
      setFeedback('In Android Settings, find Lunari under Apps and allow unrestricted battery use.');
    }
  };

  return (
    <View style={styles.root}>
      <Text style={styles.text}>Allow notifications to get daily period reminders on this phone.</Text>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={enable} style={styles.button}>
          <Text style={styles.buttonText}>{busy ? 'Setting up…' : 'Allow notifications'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={openBatterySettings} style={styles.button}>
          <Text style={styles.buttonText}>Battery settings</Text>
        </Pressable>
      </View>
      <Text style={styles.text}>In Battery settings, choose Lunari and turn off battery optimisation so Android can deliver reminders reliably.</Text>
      {feedback ? <Text accessibilityLiveRegion="polite" style={styles.text}>{feedback}</Text> : null}
      {feedback?.includes('Android app settings') ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => { void Linking.openSettings().catch(() => setFeedback('Open Android Settings and find Lunari under Apps.')); }}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Open app settings</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8, alignItems: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  text: { fontFamily: fonts.body.regular, fontSize: 11, lineHeight: 16, color: colors.plumSoft },
  button: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.blush },
  buttonText: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.berry },
});
