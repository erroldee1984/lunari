// Supabase Edge Function: Predictor v1 ("Fixed cycle v1").
//
// This is the swappable server-side Predictor seam (docs/lunari-design.md Q7).
// It can be invoked:
//   * via a Supabase Database Webhook on public.periods (payload.record / payload.old_record),
//   * directly with { "member_id": "<uuid>" }, or
//   * nightly with { "all": true } to recompute every member.
//
// Auth: requires a service credential (Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>
// or PREDICTOR_WEBHOOK_SECRET via x-webhook-secret / Bearer) or a household member's
// Supabase JWT (scoped to their household; { "all": true } requires a service credential).
//
// Replacing Fixed cycle v1 with an AI Predictor later means swapping the
// predict() implementation behind this endpoint while writing the same
// public.predictions schema with a new predictor / predictor_version.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  DEFAULT_CYCLE_LENGTH,
  PREDICTOR_NAME,
  PREDICTOR_VERSION,
  predict,
  type PredictorPeriodHistory,
} from '../../../src/predictor/fixed-cycle-v1.ts';

type MemberRow = {
  id: string;
  household_id: string;
  cycle_length: number;
  period_length_override: number | null;
  timezone: string | null;
};

type WebhookPayload = {
  member_id?: unknown;
  all?: unknown;
  record?: { member_id?: unknown };
  old_record?: { member_id?: unknown };
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function todayInTimezone(timezone: string | null): string {
  const tz = timezone && timezone.trim().length > 0 ? timezone : 'Asia/Manila';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Fall back to UTC date below.
  }
  return new Date().toISOString().slice(0, 10);
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const webhookSecret = Deno.env.get('PREDICTOR_WEBHOOK_SECRET');
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Missing Supabase server credentials' }, 500);
  }

  const bearerToken = extractBearerToken(req);
  const headerSecret = req.headers.get('x-webhook-secret')?.trim() ?? null;
  const isServiceCaller =
    (bearerToken !== null && constantTimeEqual(bearerToken, serviceRoleKey)) ||
    (Boolean(webhookSecret) &&
      ((headerSecret !== null && constantTimeEqual(headerSecret, webhookSecret!)) ||
        (bearerToken !== null && constantTimeEqual(bearerToken, webhookSecret!))));

  const client = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let callerHouseholdId: string | null = null;
  if (!isServiceCaller) {
    if (!bearerToken) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }
    const { data: authData, error: authError } = await client.auth.getUser(bearerToken);
    if (authError || !authData?.user) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { data: callerMember, error: callerError } = await client
      .from('members')
      .select('id, household_id')
      .eq('auth_user_id', authData.user.id)
      .maybeSingle();

    if (callerError) {
      console.error('Failed to authorize predictor caller', callerError);
      return jsonResponse({ error: 'Failed to authorize caller' }, 500);
    }
    if (!callerMember) {
      return jsonResponse({ error: 'Forbidden' }, 403);
    }
    callerHouseholdId = callerMember.household_id as string;
  }

  let payload: WebhookPayload = {};
  try {
    const text = await req.text();
    if (text.trim().length > 0) {
      const parsed = JSON.parse(text);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return jsonResponse({ error: 'Invalid JSON body' }, 400);
      }
      payload = parsed as WebhookPayload;
    }
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (payload.all !== undefined && typeof payload.all !== 'boolean') {
    return jsonResponse({ error: 'Invalid all flag' }, 400);
  }

  const targetIds = new Set<string>();
  const rawCandidates: unknown[] = [
    payload.member_id,
    payload.record?.member_id,
    payload.old_record?.member_id,
  ];
  for (const candidate of rawCandidates) {
    if (candidate === undefined || candidate === null) continue;
    if (typeof candidate !== 'string') {
      return jsonResponse({ error: 'Invalid member_id' }, 400);
    }
    const trimmed = candidate.trim();
    if (trimmed.length === 0) continue;
    if (!UUID_RE.test(trimmed)) {
      return jsonResponse({ error: 'Invalid member_id' }, 400);
    }
    targetIds.add(trimmed);
  }

  if (payload.all === true) {
    if (!isServiceCaller) {
      return jsonResponse({ error: 'Forbidden' }, 403);
    }
    if (targetIds.size > 0) {
      return jsonResponse({ error: 'Cannot combine all with member_id' }, 400);
    }
  } else if (targetIds.size === 0) {
    return jsonResponse({ error: 'Missing member_id or all: true' }, 400);
  }

  let membersQuery = client
    .from('members')
    .select('id, household_id, cycle_length, period_length_override, timezone');

  if (payload.all !== true) {
    membersQuery = membersQuery.in('id', Array.from(targetIds));
  }

  const { data: members, error: membersError } = await membersQuery;
  if (membersError) {
    console.error('Failed to load members for predictor', membersError);
    return jsonResponse({ error: 'Failed to load members' }, 500);
  }

  const targetMembers = (members ?? []) as MemberRow[];
  if (
    !isServiceCaller &&
    (targetMembers.length !== targetIds.size ||
      targetMembers.some((m) => m.household_id !== callerHouseholdId))
  ) {
    return jsonResponse({ error: 'Forbidden' }, 403);
  }

  let updatedMembers = 0;
  let writtenRows = 0;

  for (const member of targetMembers) {
    const { data: history, error: historyError } = await client
      .from('periods')
      .select('id, start_date, end_date, created_at, note, period_days(date, flow), period_symptoms(tag)')
      .eq('member_id', member.id)
      .order('start_date', { ascending: false });

    if (historyError) {
      console.error('Failed to load period history for member', member.id, historyError);
      return jsonResponse({ error: 'Failed to load period history' }, 500);
    }

    const drafts = predict(
      { id: member.id },
      (history ?? []) as PredictorPeriodHistory[],
      {
        cycleLength: member.cycle_length ?? DEFAULT_CYCLE_LENGTH,
        periodLengthOverride: member.period_length_override,
        today: todayInTimezone(member.timezone),
      },
    );

    if (drafts.length === 0) {
      const { error: deleteError } = await client
        .from('predictions')
        .delete()
        .eq('member_id', member.id)
        .eq('predictor', PREDICTOR_NAME)
        .eq('predictor_version', PREDICTOR_VERSION);

      if (deleteError) {
        console.error('Failed to clear predictions for member', member.id, deleteError);
        return jsonResponse({ error: 'Failed to save predictions' }, 500);
      }
    } else {
      const nowIso = new Date().toISOString();
      const rows = drafts.map((d) => ({
        ...d,
        member_id: member.id,
        computed_at: nowIso,
        is_active: true,
      }));
      const { error: upsertError } = await client
        .from('predictions')
        .upsert(rows, { onConflict: 'member_id,predictor,predictor_version,cycle_index' });

      if (upsertError) {
        console.error('Failed to save predictions for member', member.id, upsertError);
        return jsonResponse({ error: 'Failed to save predictions' }, 500);
      }
      writtenRows += rows.length;
    }

    updatedMembers += 1;
  }

  return jsonResponse(
    {
      ok: true,
      predictor: PREDICTOR_NAME,
      predictor_version: PREDICTOR_VERSION,
      updated_members: updatedMembers,
      written_rows: writtenRows,
    },
    200,
  );
});
