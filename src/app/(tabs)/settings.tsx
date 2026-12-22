import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useRef, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { DaysOffSection } from '@/days-off/days-off-section';
import { Screen } from '@/components/screen';
import { YourDataSection } from '@/data-rights/your-data-section';
import { AccountSection } from '@/household/account-section';
import { formatHouseholdError } from '@/household/api';
import { buildInviteShareMessage, buildInviteShareUrl } from '@/household/invite';
import { MemberColorSwatches, useMemberColorChange } from '@/household/member-color-swatches';
import { usePeriods } from '@/periods/periods-context';
import { describeUsualPeriodLength } from '@/predictions/usual-period-length';
import { RemindersSection } from '@/reminders/reminders-section';
import { useShellLayout } from '@/shell/use-shell-layout';
import { getMemberColorHex, getMemberColorLabel } from '@/theme/member-colors';
import { colors, fonts, radius, spacing } from '@/theme/tokens';
import { isPlanner, ROLE_LABELS, trackedMembers } from '@/household/roles';
import type { Member } from '@/household/types';
import { VersionFooter } from '@/updates/version-footer';

export default function SettingsScreen() {
  const {
    household,
    member,
    members,
    error,
    refreshHousehold,
    updateMemberCycleLength,
    renameHousehold,
    renameSelf,
    setMemberRole,
  } = useAuth();
  const viewOnly = isPlanner(member);
  const { periods } = usePeriods();
  const desktop = useShellLayout() === 'desktop';
  const [feedback, setFeedback] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [savingCycleIds, setSavingCycleIds] = useState<Record<string, boolean>>({});
  const savingCycleIdsRef = useRef<Set<string>>(new Set());
  const [cycleError, setCycleError] = useState<string | null>(null);
  const [savingRole, setSavingRole] = useState(false);
  const savingRoleRef = useRef(false);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [editingHousehold, setEditingHousehold] = useState(false);
  const [editingSelf, setEditingSelf] = useState(false);
  const colorChange = useMemberColorChange();

  const inviteCode = household?.invite_code ?? '';
  const shareUrl = inviteCode ? buildInviteShareUrl(inviteCode) : '';

  const showTempFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 2500);
  };

  const copyWithFeedback = async (value: string, successMessage: string) => {
    try {
      const copied = await Clipboard.setStringAsync(value);
      showTempFeedback(copied === false ? 'Could not copy to clipboard' : successMessage);
    } catch {
      showTempFeedback('Could not copy to clipboard');
    }
  };

  const handleCopyCode = async () => {
    if (!inviteCode) return;
    await copyWithFeedback(inviteCode, 'Invite code copied');
  };

  const handleShareLink = async () => {
    if (!household || !inviteCode) return;
    const message = buildInviteShareMessage(household.name, inviteCode, shareUrl);
    if (Platform.OS === 'web') {
      await copyWithFeedback(shareUrl, 'Invite link copied');
      return;
    }
    try {
      await Share.share({ message, url: shareUrl, title: `Join ${household.name} on Lunari` });
    } catch {
      await copyWithFeedback(shareUrl, 'Invite link copied');
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshHousehold();
    } finally {
      setRefreshing(false);
    }
  };

  const handleAdjustCycle = async (targetMemberId: string, nextLength: number) => {
    if (savingCycleIdsRef.current.has(targetMemberId)) return;
    savingCycleIdsRef.current.add(targetMemberId);
    const clamped = Math.min(45, Math.max(18, nextLength));
    setSavingCycleIds((prev) => ({ ...prev, [targetMemberId]: true }));
    setCycleError(null);
    try {
      await updateMemberCycleLength(targetMemberId, clamped);
    } catch (err) {
      setCycleError(formatHouseholdError(err));
    } finally {
      savingCycleIdsRef.current.delete(targetMemberId);
      setSavingCycleIds((prev) => {
        if (!prev[targetMemberId]) return prev;
        const next = { ...prev };
        delete next[targetMemberId];
        return next;
      });
    }
  };

  const handleSwitchRole = async (target: Member) => {
    if (savingRoleRef.current) return;
    savingRoleRef.current = true;
    setSavingRole(true);
    setRoleError(null);
    try {
      await setMemberRole(target.id, isPlanner(target) ? 'member' : 'planner');
    } catch (err) {
      setRoleError(formatHouseholdError(err));
    } finally {
      savingRoleRef.current = false;
      setSavingRole(false);
    }
  };

  const trackedPeople = trackedMembers(members);

  const subtitle = member
    ? `Signed in with Google as ${member.display_name}`
    : household?.name;

  return (
    <Screen title="Settings" subtitle={subtitle} keyboardAware>
      <View style={[styles.grid, desktop && styles.gridDesktop]}>
        <View style={[styles.column, desktop && styles.columnDesktop]}>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Household</Text>
            <View style={styles.card}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Rename household"
                accessibilityValue={{ text: household?.name }}
                accessibilityState={{ expanded: editingHousehold }}
                disabled={!household || !member || editingHousehold}
                onPress={() => setEditingHousehold(true)}
                style={({ pressed }) => [styles.setRow, pressed && styles.pressed]}
              >
                <Text style={styles.rowLabel}>Name</Text>
                <Text style={styles.householdName}>{household?.name ?? 'Your household'}</Text>
              </Pressable>
              {editingHousehold && household ? (
                <RenameField
                  key={household.id}
                  label="Household name"
                  currentName={household.name}
                  onSave={renameHousehold}
                  onClose={() => setEditingHousehold(false)}
                />
              ) : null}

              <View style={styles.setRow}>
                <Text style={styles.rowLabel}>Invite code</Text>
                <View style={styles.codeInline}>
                  <Text selectable style={styles.codeValue}>
                    {inviteCode || '------'}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Copy code"
                    onPress={handleCopyCode}
                    style={({ pressed }) => [styles.iconChip, pressed && styles.pressed]}
                  >
                    <Ionicons name="copy-outline" size={14} color={colors.berry} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.setRow}>
                <Text style={[styles.rowLabel, styles.rowFlex]}>
                  New members sign in with Google, then enter the code
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Share link"
                  onPress={handleShareLink}
                  style={({ pressed }) => [styles.softButton, pressed && styles.pressed]}
                >
                  <Text style={styles.softButtonText}>Share link</Text>
                </Pressable>
              </View>

              <View style={[styles.setRow, styles.setRowLast]}>
                <Text style={styles.rowLabel}>Sharing</Text>
                <Text style={styles.sharingText}>
                  Everyone sees all dates, flow, symptoms and notes. Members can edit them.
                </Text>
              </View>

              {feedback ? <Text style={styles.feedbackText}>{feedback}</Text> : null}
            </View>
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Members &amp; colours</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Refresh members"
                disabled={refreshing}
                onPress={handleRefresh}
                style={styles.refreshButton}
              >
                <Ionicons name="refresh-outline" size={15} color={colors.berry} />
                <Text style={styles.refreshText}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              {error ? (
                <Text accessibilityRole="alert" style={styles.errorText}>
                  {error}
                </Text>
              ) : null}

              {members.map((item, idx) => {
                const isYou = item.id === member?.id;
                const dotColor = getMemberColorHex(item.color);
                const colorLabel = getMemberColorLabel(item.color);
                const tracked = !isPlanner(item);
                const isLast = idx === members.length - 1;
                return (
                  <View
                    key={item.id}
                    testID={`settings-member-${item.id}`}
                    style={[styles.setRow, styles.memberColorRow, isLast && styles.setRowLast]}
                  >
                    <View style={[styles.memberLeft, styles.memberHeading]}>
                      {tracked ? (
                        <View
                          accessibilityLabel={`${colorLabel} colour`}
                          style={[styles.colorDot, { backgroundColor: dotColor }]}
                        />
                      ) : null}
                      <Text style={styles.memberName}>{item.display_name}</Text>
                      {tracked ? <Text style={styles.memberColor}>· {colorLabel}</Text> : null}
                      {isYou ? <Text style={styles.youBadge}>you</Text> : null}
                      <RoleChip
                        member={item}
                        disabled={savingRole}
                        onPress={viewOnly ? undefined : () => { void handleSwitchRole(item); }}
                      />
                    </View>
                    {tracked && !viewOnly ? (
                      <MemberColorSwatches
                        disabled={colorChange.savingIds.has(item.id)}
                        member={item}
                        members={members}
                        onPick={(color) => {
                          void colorChange.changeColor(item, color);
                        }}
                      />
                    ) : null}
                    {isYou && (editingSelf ? (
                      <RenameField
                        label="Your name"
                        currentName={item.display_name}
                        onSave={renameSelf}
                        onClose={() => setEditingSelf(false)}
                      />
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setEditingSelf(true)}
                        style={({ pressed }) => [styles.softButton, pressed && styles.pressed]}
                      >
                        <Text style={styles.softButtonText}>Edit name</Text>
                      </Pressable>
                    ))}
                  </View>
                );
              })}

              {/* Below the rows so a status line never moves the swatches. */}
              {roleError ? <Text accessibilityRole="alert" style={styles.errorText}>{roleError}</Text> : null}
              {colorChange.error ? (
                <Text accessibilityRole="alert" style={styles.errorText}>
                  {colorChange.error}
                </Text>
              ) : colorChange.message ? (
                <Text accessibilityLiveRegion="polite" style={styles.feedbackText}>
                  {colorChange.message}
                </Text>
              ) : null}

              <Text style={styles.hint}>
                Each member&apos;s colour is the same on everyone&apos;s phone: calendar dots, cards, planner and
                history.{viewOnly ? '' : ' Colours already in use are greyed out.'}
              </Text>
              <Text style={styles.hint}>
                Members log and edit. Planners can view everything and use the Planner. Their own
                periods are hidden, not deleted, until they are a Member again.
                {viewOnly ? ' Only a Member can change roles.' : ' Tap a role to switch it.'}
              </Text>
            </View>
          </View>

          <AccountSection />
        </View>

        <View style={[styles.column, desktop && styles.columnDesktop]}>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Cycle lengths</Text>
            <View style={styles.card}>
              {cycleError ? (
                <Text accessibilityRole="alert" style={styles.errorText}>
                  {cycleError}
                </Text>
              ) : null}

              {trackedPeople.map((item, idx) => {
                const dotColor = getMemberColorHex(item.color);
                const memberPeriods = periods.filter((p) => p.member_id === item.id);
                const isLast = idx === trackedPeople.length - 1;
                const busy = Boolean(savingCycleIds[item.id]);

                return (
                  <View key={item.id} style={[styles.setRow, isLast && styles.setRowLast]}>
                    <View style={styles.cycleLeft}>
                      <View style={styles.memberLeft}>
                        <View style={[styles.colorDot, { backgroundColor: dotColor }]} />
                        <Text style={styles.memberName}>{item.display_name}</Text>
                      </View>
                      <Text style={styles.cycleSub}>{describeUsualPeriodLength(memberPeriods, item.period_length_override)}</Text>
                    </View>

                    {viewOnly ? <Text style={styles.stepperVal}>{item.cycle_length}</Text> : (
                      <View style={styles.stepper}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Decrease ${item.display_name}'s cycle length`}
                          disabled={busy || item.cycle_length <= 18}
                          onPress={() => {
                            void handleAdjustCycle(item.id, item.cycle_length - 1);
                          }}
                          style={({ pressed }) => [
                            styles.stepperBtn,
                            (busy || item.cycle_length <= 18) && styles.stepperBtnDisabled,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text style={styles.stepperBtnText}>−</Text>
                        </Pressable>
                        <Text style={styles.stepperVal}>{item.cycle_length}</Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Increase ${item.display_name}'s cycle length`}
                          disabled={busy || item.cycle_length >= 45}
                          onPress={() => {
                            void handleAdjustCycle(item.id, item.cycle_length + 1);
                          }}
                          style={({ pressed }) => [
                            styles.stepperBtn,
                            (busy || item.cycle_length >= 45) && styles.stepperBtnDisabled,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text style={styles.stepperBtnText}>+</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              })}

              <Text style={styles.hint}>
                Default 26 days. Predictor: Fixed cycle v1. An AI predictor can replace it later without changing these screens.
              </Text>
            </View>
          </View>

          {member ? <RemindersSection key={`reminders-${member.id}`} member={member} /> : null}
          <DaysOffSection />
          {member ? <YourDataSection key={`your-data-${member.id}`} /> : null}
        </View>
      </View>
      <VersionFooter />
    </Screen>
  );
}

/** A person's role. Members tap it to switch the role; Planners only see it. */
function RoleChip({ member, disabled, onPress }: { member: Member; disabled: boolean; onPress?: () => void }) {
  const label = ROLE_LABELS[member.role];
  if (!onPress) return <Text style={[styles.roleChip, styles.roleChipText]}>{label}</Text>;
  const next = isPlanner(member) ? ROLE_LABELS.member : ROLE_LABELS.planner;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${member.display_name}'s role: ${label}. Make a ${next}`}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.roleChip, (pressed || disabled) && styles.pressed]}
    >
      <Text style={styles.roleChipText}>{label}</Text>
    </Pressable>
  );
}

function RenameField({ label, currentName, onSave, onClose }: {
  label: string;
  currentName: string;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(currentName);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const save = async () => {
    if (savingRef.current) return;
    const name = draft.trim();
    if (!name || Array.from(name).length > 80) {
      setError('Enter a name with 1 to 80 characters.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await onSave(name);
      onClose();
    } catch (err) {
      setError(formatHouseholdError(err));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <View style={styles.renameForm}>
      <Text style={styles.rowLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="words"
        editable={!saving}
        onChangeText={(value) => {
          setDraft(value);
          setError(null);
        }}
        style={styles.nameInput}
        value={draft}
      />
      {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
      <View style={styles.renameActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save name"
          disabled={saving}
          onPress={() => { void save(); }}
          style={({ pressed }) => [styles.softButton, (pressed || saving) && styles.pressed]}
        >
          <Text style={styles.softButtonText}>{saving ? 'Saving…' : 'Save name'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={saving}
          onPress={onClose}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
        >
          <Text style={styles.secondaryButtonText}>Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: spacing.md },
  gridDesktop: { flexDirection: 'row', alignItems: 'flex-start', gap: 28 },
  column: { gap: spacing.md },
  columnDesktop: { flex: 1 },
  section: { gap: 8 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontFamily: fonts.display.extraBold,
    fontSize: 16,
    color: colors.mutedPlum,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 6,
    shadowColor: colors.berry,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  // Prototype: name and colour above, swatches below.
  memberColorRow: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 7,
  },
  setRowLast: {
    borderBottomWidth: 0,
  },
  rowLabel: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.mutedPlum,
  },
  rowFlex: {
    flex: 1,
  },
  householdName: {
    fontFamily: fonts.body.bold,
    fontSize: 13,
    color: colors.mutedPlum,
    flexShrink: 1,
    textAlign: 'right',
  },
  renameForm: {
    alignSelf: 'stretch',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  nameInput: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    fontFamily: fonts.body.regular,
    fontSize: 14,
    color: colors.mutedPlum,
  },
  renameActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  codeInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  codeValue: {
    fontFamily: fonts.display.extraBold,
    fontSize: 16,
    letterSpacing: 2,
    color: colors.berry,
  },
  iconChip: {
    backgroundColor: colors.blush,
    borderRadius: radius.pill,
    padding: 6,
  },
  softButton: {
    backgroundColor: colors.blush,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  softButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
  },
  secondaryButton: {
    backgroundColor: colors.white,
    borderColor: colors.berry,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  secondaryButtonText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
  },
  sharingText: {
    flex: 1,
    textAlign: 'right',
    fontFamily: fonts.body.regular,
    fontSize: 12,
    color: colors.plumSoft,
  },
  pressed: { opacity: 0.78 },
  feedbackText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
    paddingBottom: 8,
  },
  errorText: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    color: colors.error,
    paddingVertical: 6,
  },
  refreshButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  refreshText: {
    fontFamily: fonts.body.semiBold,
    fontSize: 12,
    color: colors.berry,
  },
  memberLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    flexWrap: 'wrap',
  },
  // Full width, so the role chip sits at the row's right edge.
  memberHeading: { alignSelf: 'stretch' },
  colorDot: {
    width: 9,
    height: 9,
    borderRadius: radius.pill,
  },
  memberName: {
    fontFamily: fonts.body.bold,
    fontSize: 13,
    color: colors.mutedPlum,
    flexShrink: 1,
  },
  memberColor: {
    fontFamily: fonts.body.regular,
    fontSize: 12,
    color: colors.plumSoft,
  },
  youBadge: {
    fontFamily: fonts.body.bold,
    fontSize: 10,
    textTransform: 'uppercase',
    color: colors.berry,
    backgroundColor: colors.blush,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  roleChip: {
    marginLeft: 'auto',
    borderWidth: 1,
    borderColor: colors.dustyRose,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  roleChipText: { fontFamily: fonts.body.semiBold, fontSize: 11, color: colors.berry },
  hint: {
    fontFamily: fonts.body.regular,
    fontSize: 11,
    lineHeight: 16,
    color: colors.plumSoft,
    paddingTop: 4,
    paddingBottom: 8,
  },
  cycleLeft: {
    flex: 1,
    gap: 2,
  },
  cycleSub: {
    fontFamily: fonts.body.regular,
    fontSize: 11,
    color: colors.plumSoft,
    paddingLeft: 15,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepperBtn: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.dustyRose,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    opacity: 0.4,
  },
  stepperBtnText: {
    fontFamily: fonts.body.bold,
    fontSize: 15,
    color: colors.berry,
    lineHeight: 18,
  },
  stepperVal: {
    fontFamily: fonts.display.bold,
    fontSize: 14,
    color: colors.mutedPlum,
    minWidth: 22,
    textAlign: 'center',
  },
});
