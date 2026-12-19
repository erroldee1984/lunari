import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { exportMyPeriods, fetchBackupStatus, type BackupStatus } from '@/data-rights/api';
import { formatPeriodCsv } from '@/data-rights/period-csv';
import { savePeriodCsv } from '@/data-rights/save-csv';
import { getSupabase } from '@/lib/supabase';
import { usePeriods } from '@/periods/periods-context';
import { colors, fonts, radius } from '@/theme/tokens';

export function YourDataSection() {
  const { deleteMyPeriodData } = usePeriods();
  const [backup, setBackup] = useState<BackupStatus | 'unavailable' | null>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const pending = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const client = getSupabase();
    let cancelled = false;
    const request = client ? fetchBackupStatus(client) : Promise.resolve('unavailable' as const);
    void request.then(
      (result) => { if (!cancelled) setBackup(result); },
      () => { if (!cancelled) setBackup('unavailable'); },
    );
    return () => {
      cancelled = true;
      mounted.current = false;
    };
  }, []);

  const run = async (action: 'export' | 'delete') => {
    if (pending.current) return;
    pending.current = true;
    setBusy(action);
    setFeedback(undefined);
    try {
      if (action === 'delete') {
        await deleteMyPeriodData();
        setConfirming(false);
        setFeedback({ text: 'Your period data was deleted.' });
      } else {
        const client = getSupabase();
        if (!client) throw new Error('Supabase is unavailable.');
        const periods = await exportMyPeriods(client);
        if (!mounted.current) return;
        const result = await savePeriodCsv(formatPeriodCsv(periods));
        if (result !== 'cancelled') {
          setFeedback({ text: result === 'saved' ? 'CSV saved.' : 'CSV download started.' });
        }
      }
    } catch {
      setFeedback({
        text: action === 'delete' ? 'Could not confirm deletion. Try again.' : 'Could not export your data. Try again.',
        error: true,
      });
    } finally {
      pending.current = false;
      setBusy(null);
    }
  };

  const status = backup === 'unavailable' ? null : backup;
  const lastSuccess = status?.last_success_at;
  const latestFailed = status?.last_attempt_succeeded === false;
  const backupDate = lastSuccess
    ? new Date(lastSuccess).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    })
    : null;
  let backupLabel = 'No successful backup yet';
  if (backup === 'unavailable') backupLabel = 'Status unavailable';
  else if (backup === undefined) backupLabel = 'Checking…';
  else if (backupDate) backupLabel = `Last backup ${backupDate}`;

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>Your data</Text>
      <View style={styles.card}>
        <View style={styles.statusRow}>
          <Text style={styles.body}>Weekly backup</Text>
          <Text style={styles.value}>{backupLabel}</Text>
        </View>
        <View style={styles.content}>
          {latestFailed || status?.overdue ? (
            <Text accessibilityRole="alert" style={[styles.body, styles.error]}>
              {latestFailed ? 'The latest backup failed.' : 'The weekly backup is overdue.'}
            </Text>
          ) : null}
          {confirming ? (
            <>
              <Text accessibilityRole="alert" style={styles.body}>
                Delete your periods, flow, symptoms, notes, and predictions from Lunari? This can’t be undone.
                Existing private backups may still contain this data until they expire.
              </Text>
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" disabled={busy !== null} onPress={() => setConfirming(false)} style={styles.button}>
                  <Text style={styles.buttonText}>Cancel</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={busy !== null} onPress={() => run('delete')} style={[styles.button, styles.softButton]}>
                  <Text style={[styles.buttonText, styles.error]}>{busy === 'delete' ? 'Deleting…' : 'Confirm deletion'}</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={busy !== null} onPress={() => run('export')} style={styles.button}>
                <Text style={styles.buttonText}>{busy === 'export' ? 'Exporting…' : 'Export my data (CSV)'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={busy !== null} onPress={() => {
                setFeedback(undefined);
                setConfirming(true);
              }} style={[styles.button, styles.softButton]}>
                <Text style={styles.buttonText}>Delete my data</Text>
              </Pressable>
            </View>
          )}
          {feedback ? (
            <Text accessibilityRole={feedback.error ? 'alert' : undefined} accessibilityLiveRegion="polite" style={[styles.body, feedback.error && styles.error]}>
              {feedback.text}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  title: { fontFamily: fonts.display.extraBold, fontSize: 16, color: colors.mutedPlum },
  // Card and row match the other Settings cards (settings.tsx setRow).
  card: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    shadowColor: colors.berry,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  value: { fontFamily: fonts.body.regular, fontSize: 12, color: colors.plumSoft },
  content: { gap: 10, paddingTop: 10, paddingBottom: 6 },
  body: { fontFamily: fonts.body.regular, fontSize: 12, lineHeight: 18, color: colors.mutedPlum },
  error: { color: colors.error },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.berry, paddingHorizontal: 12, paddingVertical: 6 },
  buttonText: { fontFamily: fonts.body.semiBold, fontSize: 12, color: colors.berry },
  softButton: { backgroundColor: colors.blush, borderColor: colors.blush },
});
