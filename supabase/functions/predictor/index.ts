// Supabase Edge Function: Predictor v1 ("Fixed cycle v1").
//
// This is the swappable server-side Predictor seam (docs/lunari-design.md Q7).
// It can be invoked:
//   * via a Supabase Database Webhook on public.periods (payload.record / payload.old_record),
//   * directly with { "member_id": "<uuid>" }, or
//   * nightly with { "all": true } (or an empty body) to recompute every member.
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
  cycle_length: number;
  period_length_override: number | null;
  timezone: string | null;
};

type WebhookPayload = {
  member_id?: string;
  all?: boolean;
  record?: { member_id?: string };
  old_record?: { member_id?: string };
};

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
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Missing Supabase server credentials' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let payload: WebhookPayload = {};
  try {
    const text = await req.text();
    if (text.trim().length > 0) {
      payload = JSON.parse(text) as WebhookPayload;
    }
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const client = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const targetIds = new Set<string>();
  if (payload.member_id) targetIds.add(payload.member_id);
  if (payload.record?.member_id) targetIds.add(payload.record.member_id);
  if (payload.old_record?.member_id) targetIds.add(payload.old_record.member_id);

  let membersQuery = client
    .from('members')
    .select('id, cycle_length, period_length_override, timezone');

  if (!payload.all && targetIds.size > 0) {
    membersQuery = membersQuery.in('id', Array.from(targetIds));
  }

  const { data: members, error: membersError } = await membersQuery;
  if (membersError) {
    return new Response(JSON.stringify({ error: membersError.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let updatedMembers = 0;
  let writtenRows = 0;

  for (const member of (members ?? []) as MemberRow[]) {
    const { data: history, error: historyError } = await client
      .from('periods')
      .select('id, start_date, end_date, created_at')
      .eq('member_id', member.id)
      .order('start_date', { ascending: false });

    if (historyError) {
      return new Response(JSON.stringify({ error: historyError.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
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

    const { error: deleteError } = await client
      .from('predictions')
      .delete()
      .eq('member_id', member.id)
      .eq('predictor', PREDICTOR_NAME)
      .eq('predictor_version', PREDICTOR_VERSION);

    if (deleteError) {
      return new Response(JSON.stringify({ error: deleteError.message }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (drafts.length > 0) {
      const nowIso = new Date().toISOString();
      const rows = drafts.map((d) => ({
        ...d,
        member_id: member.id,
        computed_at: nowIso,
        is_active: true,
      }));
      const { error: insertError } = await client.from('predictions').insert(rows);
      if (insertError) {
        return new Response(JSON.stringify({ error: insertError.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      writtenRows += rows.length;
    }

    updatedMembers += 1;
  }

  return new Response(
    JSON.stringify({
      ok: true,
      predictor: PREDICTOR_NAME,
      predictor_version: PREDICTOR_VERSION,
      updated_members: updatedMembers,
      written_rows: writtenRows,
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
});
