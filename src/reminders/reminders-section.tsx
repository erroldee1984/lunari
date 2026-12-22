import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { BrandSwitch } from '@/components/brand-switch';
import { CONTROL_HEIGHT, TimeField } from '@/components/time-field';
import { isPlanner, trackedMembers } from '@/household/roles';
import type { Member } from '@/household/types';
import { getSupabase } from '@/lib/supabase';
import { getReminderFollows, setReminderFollow, setReminderTime } from '@/reminders/api';
import { NotificationSetup } from '@/reminders/notification-setup';
import { colors, fonts, radius } from '@/theme/tokens';

export function RemindersSection({ member }: { member: Member }) {
  const { members, refreshHousehold } = useAuth();
  const savedTime = member.reminder_time.slice(0, 5);
  const [draft, setDraft] = useState<string | null>(null);
  const [follows, setFollows] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const client = getSupabase();
    const request = client ? getReminderFollows(client) : Promise.reject();
    void request.then(
      (rows) => { if (active) setFollows(rows); },
      () => { if (active) setLoadError(true); },
    );
    return () => { active = false; };
  }, [loadAttempt]);

  const saveTime = async () => {
    const time = draft?.trim();
    if (!time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setError('Enter a time in 24-hour format, such as 08:00.');
      return;
    }
    const client = getSupabase();
    if (!client) return;
    setBusy('time');
    setError(null);
    setSavedMessage(null);
    try {
      await setReminderTime(client, time);
      await refreshHousehold();
      setDraft(null);
      setSavedMessage(`Saved. Reminders now come at ${time}.`);
    } catch {
      setError('Could not save your reminder time. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const toggleFollow = async (id: string, enabled: boolean) => {
    const client = getSupabase();
    if (!client) return;
    setBusy(id);
    setError(null);
    try {
      await setReminderFollow(client, id, enabled);
      setFollows((current) => enabled ? [...(current ?? []), id] : current?.filter((item) => item !== id) ?? []);
    } catch {
      setError('Could not update who you follow. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>Reminders</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.label}>Remind me at</Text>
            <Text style={styles.sub}>Time zone: {member.timezone.replaceAll('_', ' ')}</Text>
          </View>
          <View style={styles.timeControls}>
            <TimeField
              accessibilityLabel="Reminder time (24-hour)"
              disabled={!!busy}
              value={draft ?? savedTime}
              onChange={(value) => { setDraft(value); setError(null); setSavedMessage(null); }}
            />
            <Pressable accessibilityRole="button" disabled={!!busy || draft === null || draft === savedTime} onPress={saveTime} style={styles.button}>
              <Text style={styles.buttonText}>{busy === 'time' ? 'Saving…' : 'Save time'}</Text>
            </Pressable>
          </View>
        </View>
        {savedMessage ? (
          <Text accessibilityLiveRegion="polite" style={[styles.note, styles.saved]}>{savedMessage}</Text>
        ) : null}
        {isPlanner(member) ? null : (
          <View style={styles.row}>
            <Text style={styles.label}>My own period</Text>
            <Text style={styles.value}>Always on</Text>
          </View>
        )}
        {trackedMembers(members).filter((item) => item.id !== member.id).map((item) => (
          <View style={styles.row} key={item.id}>
            <Text style={styles.label}>Follow {item.display_name}</Text>
            <BrandSwitch
              accessibilityLabel={`Follow ${item.display_name}`}
              disabled={follows === null || busy !== null}
              value={follows?.includes(item.id) ?? false}
              onValueChange={(next) => { void toggleFollow(item.id, next); }}
            />
          </View>
        ))}
        <View style={styles.footer}>
          {loadError ? (
            <Pressable accessibilityRole="button" onPress={() => {
              setLoadError(false);
              setLoadAttempt((current) => current + 1);
            }}>
              <Text accessibilityRole="alert" style={styles.error}>Could not load follows. Try again.</Text>
            </Pressable>
          ) : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Text style={styles.hint}>Starts 3 days before the estimate and repeats daily until anyone logs the start.</Text>
          {Platform.OS === 'web' ? <Text style={styles.hint}>Push reminders are sent to your Android devices.</Text> : <NotificationSetup />}
        </View>
      </View>
    </View>
  );
}

// Card and rows match the other Settings cards (settings.tsx setRow): label on
// the left, control on the right, each centred in an evenly padded row.
const styles = StyleSheet.create({
  section: { gap: 8 },
  title: { fontFamily: fonts.display.extraBold, fontSize: 16, color: colors.mutedPlum },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderColor: colors.line,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 6,
    shadowColor: colors.berry,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  rowText: { flexShrink: 1 },
  label: { flexShrink: 1, fontFamily: fonts.body.regular, fontSize: 13, color: colors.mutedPlum },
  sub: { fontFamily: fonts.body.regular, fontSize: 11, color: colors.plumSoft, marginTop: 2 },
  value: { fontFamily: fonts.body.regular, fontSize: 12, color: colors.plumSoft },
  footer: { gap: 8, paddingTop: 10, paddingBottom: 6 },
  hint: { fontFamily: fonts.body.regular, fontSize: 11, lineHeight: 16, color: colors.plumSoft },
  note: { paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.line },
  saved: { fontFamily: fonts.body.semiBold, fontSize: 12, lineHeight: 16, color: colors.good },
  timeControls: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  // Same height as the time dropdowns beside it.
  button: {
    height: CONTROL_HEIGHT,
    justifyContent: 'center',
    backgroundColor: colors.blush,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
  },
  buttonText: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.berry },
  error: { fontFamily: fonts.body.regular, fontSize: 12, color: colors.error },
});
