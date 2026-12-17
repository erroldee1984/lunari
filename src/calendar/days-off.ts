import { isWeekend, type MemberDayStatus } from '@/calendar/month';
import type { CustomDayOff, Holiday } from '@/days-off/types';

type DaysOffEntry = { holidays: string[]; customDays: { label: string; addedBy: string | null }[] };

/** Holidays and custom days off grouped by ISO date. */
export type DaysOffIndex = ReadonlyMap<string, DaysOffEntry>;

/** Why a day is a day off (docs/lunari-design.md Q9). */
export type OffDay = {
  weekend: boolean;
  holidays: string[];
  customDays: { label: string; addedBy: string | null }[];
  /** What a desktop cell shows: holiday names, or custom-day labels when there is no holiday. */
  names: string[];
  /** One-line description for the day panel, e.g. "Rizal Day" or "School break (added by Lyn)". */
  label: string;
};

export function buildDaysOffIndex(
  holidays: readonly Holiday[],
  customDaysOff: readonly CustomDayOff[],
  memberNames: ReadonlyMap<string, string>,
): DaysOffIndex {
  const index = new Map<string, DaysOffEntry>();
  const entryFor = (date: string) => {
    let entry = index.get(date);
    if (!entry) {
      entry = { holidays: [], customDays: [] };
      index.set(date, entry);
    }
    return entry;
  };
  for (const h of holidays) entryFor(h.date).holidays.push(h.name);
  for (const c of customDaysOff) {
    const addedBy = c.added_by_member_id ? (memberNames.get(c.added_by_member_id) ?? null) : null;
    entryFor(c.date).customDays.push({ label: c.label, addedBy });
  }
  return index;
}

/** A weekend, public holiday or custom day off; `null` for an ordinary weekday. */
export function getOffDay(date: string, index: DaysOffIndex): OffDay | null {
  const entry = index.get(date);
  const weekend = isWeekend(date);
  const holidays = entry?.holidays ?? [];
  const customDays = entry?.customDays ?? [];
  if (!weekend && holidays.length === 0 && customDays.length === 0) return null;

  const customLabels = customDays.map((c) => c.label);
  const names = holidays.length > 0 ? holidays : customLabels;
  let label: string;
  if (holidays.length === 0 && customDays.length === 1) {
    const only = customDays[0];
    label = only.addedBy ? `${only.label} (added by ${only.addedBy})` : only.label;
  } else {
    const all = [...holidays, ...customLabels];
    label = all.length > 0 ? all.join(' · ') : 'Weekend';
  }
  return { weekend, holidays, customDays, names, label };
}

/**
 * Free day rule (docs/lunari-design.md Terms, Q11): a day off on which no included
 * member has a logged period, predicted period or buffer day.
 */
export function isFreeDay(offDay: OffDay | null, includedStatuses: readonly MemberDayStatus[]): boolean {
  return offDay !== null && includedStatuses.every((status) => status === null);
}
