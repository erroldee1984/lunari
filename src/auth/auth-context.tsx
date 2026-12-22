import type { Session, User } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { startGoogleSignIn } from '@/auth/google-auth';
import {
  createHouseholdRpc,
  fetchHouseholdState,
  formatHouseholdError,
  isNotInHouseholdError,
  joinHouseholdRpc,
  leaveHouseholdRpc,
  previewHouseholdInviteRpc,
  setMemberRoleRpc,
  updateHouseholdNameRow,
  updateMemberColorRow,
  updateMemberCycleLengthRow,
  updateMemberNameRow,
} from '@/household/api';
import { normalizeInviteCode } from '@/household/invite';
import { readPendingInviteCode, writePendingInviteCode } from '@/household/pending-invite-storage';
import { isLastMemberError, isViewOnlyError } from '@/household/roles';
import type { Household, InvitePreview, Member, MemberRole } from '@/household/types';
import { getSupabase } from '@/lib/supabase';
import { signOutWithReminderCleanup } from '@/reminders/device';
import type { MemberColorKey } from '@/theme/member-colors';

export type AuthStatus = 'loading' | 'unconfigured' | 'signed-out' | 'needs-household' | 'error' | 'ready';

export type AuthContextValue = {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  household: Household | null;
  member: Member | null;
  members: Member[];
  pendingInviteCode: string | null;
  error: string | null;
  setPendingInviteCode: (code: string | null) => Promise<void>;
  signInWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refreshHousehold: () => Promise<void>;
  createHousehold: (input: { householdName: string; displayName: string }) => Promise<void>;
  previewInvite: (inviteCode: string) => Promise<InvitePreview>;
  joinHousehold: (input: { inviteCode: string; displayName: string; role: MemberRole }) => Promise<void>;
  renameHousehold: (name: string) => Promise<void>;
  renameSelf: (name: string) => Promise<void>;
  leaveHousehold: () => Promise<void>;
  updateMemberCycleLength: (memberId: string, cycleLength: number) => Promise<void>;
  /** Change any household member's colour (Members only); it must not be in use by another member. */
  updateMemberColor: (memberId: string, color: MemberColorKey) => Promise<void>;
  /** Make anyone a Member or a Planner. Members only; a household keeps at least one Member. */
  setMemberRole: (memberId: string, role: MemberRole) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() => (getSupabase() ? 'loading' : 'unconfigured'));
  const [session, setSession] = useState<Session | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [member, setMember] = useState<Member | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [pendingInviteCode, setPendingInviteCodeState] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const mutationRevisionRef = useRef(0);
  const currentUserIdRef = useRef<string | null>(null);
  const pendingInviteTouchedRef = useRef(false);

  const setPendingInviteCode = useCallback(async (code: string | null) => {
    pendingInviteTouchedRef.current = true;
    const normalized = code ? normalizeInviteCode(code) : null;
    setPendingInviteCodeState(normalized);
    await writePendingInviteCode(normalized);
  }, []);

  const loadForSession = useCallback(async (nextSession: Session | null) => {
    const client = getSupabase();
    if (!client) return;

    const requestId = ++requestIdRef.current;

    if (!nextSession?.user) {
      currentUserIdRef.current = null;
      setSession(null);
      setHousehold(null);
      setMember(null);
      setMembers([]);
      setError(null);
      setStatus('signed-out');
      return;
    }

    const sameUser = currentUserIdRef.current === nextSession.user.id;
    currentUserIdRef.current = nextSession.user.id;
    setSession(nextSession);
    if (!sameUser) {
      setHousehold(null);
      setMember(null);
      setMembers([]);
      setError(null);
    }
    setStatus((prev) => (prev === 'ready' && sameUser ? 'ready' : 'loading'));

    try {
      let state;
      do {
        const revision = mutationRevisionRef.current;
        state = await fetchHouseholdState(client, nextSession.user.id);
        if (requestId !== requestIdRef.current) return;
        if (revision === mutationRevisionRef.current) break;
      } while (true);

      if (!state) {
        setHousehold(null);
        setMember(null);
        setMembers([]);
        setError(null);
        setStatus('needs-household');
        return;
      }

      setHousehold(state.household);
      setMember(state.member);
      setMembers(state.members);
      setError(null);
      setStatus('ready');
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(formatHouseholdError(err));
      setStatus((prev) => (prev === 'ready' && sameUser ? 'ready' : 'error'));
    }
  }, []);

  useEffect(() => {
    const client = getSupabase();
    if (!client) return;

    let active = true;
    let initDone = false;
    let hasAuthEvent = false;
    let bufferedSession: Session | null = null;

    const { data: subscription } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      if (!initDone) {
        hasAuthEvent = true;
        bufferedSession = nextSession;
        return;
      }
      void loadForSession(nextSession);
    });

    Promise.all([client.auth.getSession(), readPendingInviteCode()])
      .then(([{ data }, savedCode]) => {
        if (!active) return;
        if (!pendingInviteTouchedRef.current && savedCode) {
          setPendingInviteCodeState(savedCode);
        }
        initDone = true;
        const initialSession = hasAuthEvent ? bufferedSession : (data.session ?? null);
        void loadForSession(initialSession);
      })
      .catch(() => {
        if (!active) return;
        initDone = true;
        void loadForSession(hasAuthEvent ? bufferedSession : null);
      });

    return () => {
      active = false;
      requestIdRef.current += 1;
      subscription.subscription.unsubscribe();
    };
  }, [loadForSession]);

  const refreshHousehold = useCallback(async () => {
    const client = getSupabase();
    if (!client) return;
    const activeSession = session ?? (await client.auth.getSession()).data.session;
    if (!activeSession) return;
    await loadForSession(activeSession);
  }, [loadForSession, session]);

  const signInWithGoogle = useCallback(async () => {
    const client = getSupabase();
    if (!client) return { ok: false, error: 'Supabase is not configured.' };
    setError(null);
    try {
      const result = await startGoogleSignIn(client);
      if (!result.ok) {
        setError(result.error);
        return { ok: false, error: result.error };
      }
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not start Google sign-in.';
      setError(message);
      return { ok: false, error: message };
    }
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabase();
    if (!client) return;
    try {
      const { error: signOutError } = await signOutWithReminderCleanup(client);
      if (signOutError) throw signOutError;
    } catch (err) {
      setError(formatHouseholdError(err));
    } finally {
      await setPendingInviteCode(null);
    }
  }, [setPendingInviteCode]);

  const createHousehold = useCallback(
    async (input: { householdName: string; displayName: string }) => {
      const client = getSupabase();
      if (!client) throw new Error('Supabase is not configured.');
      await createHouseholdRpc(client, input);
      await setPendingInviteCode(null);
      const activeSession = session ?? (await client.auth.getSession()).data.session;
      await loadForSession(activeSession);
    },
    [loadForSession, session, setPendingInviteCode],
  );

  const previewInvite = useCallback(async (inviteCode: string) => {
    const client = getSupabase();
    if (!client) throw new Error('Supabase is not configured.');
    return previewHouseholdInviteRpc(client, inviteCode);
  }, []);

  const joinHousehold = useCallback(
    async (input: { inviteCode: string; displayName: string; role: MemberRole }) => {
      const client = getSupabase();
      if (!client) throw new Error('Supabase is not configured.');
      await joinHouseholdRpc(client, input);
      await setPendingInviteCode(null);
      const activeSession = session ?? (await client.auth.getSession()).data.session;
      await loadForSession(activeSession);
    },
    [loadForSession, session, setPendingInviteCode],
  );

  const updateMemberCycleLength = useCallback(
    async (memberId: string, cycleLength: number) => {
      const client = getSupabase();
      if (!client) throw new Error('Supabase is not configured.');
      const userId = currentUserIdRef.current;
      let updated: Member;
      try {
        updated = await updateMemberCycleLengthRow(client, memberId, cycleLength);
      } catch (err) {
        // Made a Planner since the household loaded: reload it, which hides the edit controls.
        if (isViewOnlyError(err)) await refreshHousehold().catch(() => {});
        throw err;
      }
      if (currentUserIdRef.current !== userId) return;
      mutationRevisionRef.current += 1;
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? { ...m, cycle_length: updated.cycle_length } : m)));
      setMember((prev) => (prev?.id === updated.id ? { ...prev, cycle_length: updated.cycle_length } : prev));
    },
    [refreshHousehold],
  );

  const renameHousehold = useCallback(async (name: string) => {
    const client = getSupabase();
    if (!client || !household || !member) throw new Error('Your household is unavailable.');
    const savedName = await updateHouseholdNameRow(client, household.id, name);
    if (currentUserIdRef.current !== member.auth_user_id) return;

    mutationRevisionRef.current += 1;
    setHousehold((prev) => (prev?.id === household.id ? { ...prev, name: savedName } : prev));
    await refreshHousehold();
  }, [household, member, refreshHousehold]);

  const renameSelf = useCallback(async (name: string) => {
    const client = getSupabase();
    if (!client || !member) throw new Error('Your member profile is unavailable.');
    const displayName = await updateMemberNameRow(client, member.id, name);
    if (currentUserIdRef.current !== member.auth_user_id) return;

    mutationRevisionRef.current += 1;
    setMember((prev) => (prev?.id === member.id ? { ...prev, display_name: displayName } : prev));
    setMembers((prev) => prev.map((item) => (item.id === member.id ? { ...item, display_name: displayName } : item)));
    await refreshHousehold();
  }, [member, refreshHousehold]);

  const leaveHousehold = useCallback(async () => {
    const client = getSupabase();
    if (!client || !member) throw new Error('Your household is unavailable.');
    const userId = member.auth_user_id;
    try {
      await leaveHouseholdRpc(client);
    } catch (err) {
      if (!isNotInHouseholdError(err)) {
        if (isLastMemberError(err)) await refreshHousehold().catch(() => {});
        throw err;
      }
    }
    if (currentUserIdRef.current !== userId) return;

    requestIdRef.current += 1;
    mutationRevisionRef.current += 1;
    setHousehold(null);
    setMember(null);
    setMembers([]);
    setError(null);
    setStatus('needs-household');
    await setPendingInviteCode(null).catch(() => {});
  }, [member, refreshHousehold, setPendingInviteCode]);

  const updateMemberColor = useCallback(
    async (memberId: string, color: MemberColorKey) => {
      const client = getSupabase();
      if (!client) throw new Error('Supabase is not configured.');
      const userId = currentUserIdRef.current;
      try {
        const updated = await updateMemberColorRow(client, memberId, color);
        if (currentUserIdRef.current !== userId) return;
        mutationRevisionRef.current += 1;
        setMembers((prev) => prev.map((m) => (m.id === updated.id ? { ...m, color: updated.color } : m)));
        setMember((prev) => (prev?.id === updated.id ? { ...prev, color: updated.color } : prev));
      } catch (err) {
        // Another device may have taken the colour since this list loaded: reload it.
        await refreshHousehold().catch(() => {});
        throw err;
      }
    },
    [refreshHousehold],
  );

  const setMemberRole = useCallback(
    async (memberId: string, role: MemberRole) => {
      const client = getSupabase();
      if (!client) throw new Error('Supabase is not configured.');
      const userId = currentUserIdRef.current;
      try {
        await setMemberRoleRpc(client, memberId, role);
      } catch (err) {
        // Someone may have changed roles since this list loaded: reload it.
        await refreshHousehold().catch(() => {});
        throw err;
      }
      if (currentUserIdRef.current !== userId) return;
      mutationRevisionRef.current += 1;
      setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, role } : m)));
      setMember((prev) => (prev?.id === memberId ? { ...prev, role } : prev));
    },
    [refreshHousehold],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      user: session?.user ?? null,
      household,
      member,
      members,
      pendingInviteCode,
      error,
      setPendingInviteCode,
      signInWithGoogle,
      signOut,
      refreshHousehold,
      createHousehold,
      previewInvite,
      joinHousehold,
      renameHousehold,
      renameSelf,
      leaveHousehold,
      updateMemberCycleLength,
      updateMemberColor,
      setMemberRole,
    }),
    [
      status,
      session,
      household,
      member,
      members,
      pendingInviteCode,
      error,
      setPendingInviteCode,
      signInWithGoogle,
      signOut,
      refreshHousehold,
      createHousehold,
      previewInvite,
      joinHousehold,
      renameHousehold,
      renameSelf,
      leaveHousehold,
      updateMemberCycleLength,
      updateMemberColor,
      setMemberRole,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
