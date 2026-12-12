import type { Session, User } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { startGoogleSignIn } from '@/auth/google-auth';
import {
  createHouseholdRpc,
  fetchHouseholdState,
  formatHouseholdError,
  joinHouseholdRpc,
  previewHouseholdInviteRpc,
} from '@/household/api';
import { normalizeInviteCode } from '@/household/invite';
import { readPendingInviteCode, writePendingInviteCode } from '@/household/pending-invite-storage';
import type { Household, InvitePreview, Member } from '@/household/types';
import { getSupabase } from '@/lib/supabase';

export type AuthStatus = 'loading' | 'unconfigured' | 'signed-out' | 'needs-household' | 'ready';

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
  joinHousehold: (input: { inviteCode: string; displayName: string }) => Promise<void>;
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

  const setPendingInviteCode = useCallback(async (code: string | null) => {
    const normalized = code ? normalizeInviteCode(code) : null;
    setPendingInviteCodeState(normalized);
    await writePendingInviteCode(normalized);
  }, []);

  const loadForSession = useCallback(async (nextSession: Session | null) => {
    const client = getSupabase();
    if (!client) return;

    setSession(nextSession);
    if (!nextSession?.user) {
      setHousehold(null);
      setMember(null);
      setMembers([]);
      setError(null);
      setStatus('signed-out');
      return;
    }

    try {
      const state = await fetchHouseholdState(client, nextSession.user.id);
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
      setError(formatHouseholdError(err));
      setStatus('needs-household');
    }
  }, []);

  useEffect(() => {
    const client = getSupabase();
    if (!client) return;

    let active = true;

    Promise.all([client.auth.getSession(), readPendingInviteCode()]).then(([{ data }, savedCode]) => {
      if (!active) return;
      if (savedCode) setPendingInviteCodeState(savedCode);
      void loadForSession(data.session ?? null);
    });

    const { data: subscription } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (active) void loadForSession(nextSession);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadForSession]);

  const refreshHousehold = useCallback(async () => {
    if (!session) return;
    await loadForSession(session);
  }, [loadForSession, session]);

  const signInWithGoogle = useCallback(async () => {
    const client = getSupabase();
    if (!client) return { ok: false, error: 'Supabase is not configured.' };
    setError(null);
    const result = await startGoogleSignIn(client);
    if (!result.ok) {
      setError(result.error);
      return { ok: false, error: result.error };
    }
    return { ok: true };
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabase();
    if (!client) return;
    await client.auth.signOut();
    await setPendingInviteCode(null);
  }, [setPendingInviteCode]);

  const createHousehold = useCallback(
    async (input: { householdName: string; displayName: string }) => {
      const client = getSupabase();
      if (!client) throw new Error('Supabase is not configured.');
      await createHouseholdRpc(client, input);
      await setPendingInviteCode(null);
      await loadForSession(session);
    },
    [loadForSession, session, setPendingInviteCode],
  );

  const previewInvite = useCallback(async (inviteCode: string) => {
    const client = getSupabase();
    if (!client) throw new Error('Supabase is not configured.');
    return previewHouseholdInviteRpc(client, inviteCode);
  }, []);

  const joinHousehold = useCallback(
    async (input: { inviteCode: string; displayName: string }) => {
      const client = getSupabase();
      if (!client) throw new Error('Supabase is not configured.');
      await joinHouseholdRpc(client, input);
      await setPendingInviteCode(null);
      await loadForSession(session);
    },
    [loadForSession, session, setPendingInviteCode],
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
