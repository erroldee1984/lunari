import type { Period, PeriodInput } from '@/periods/types';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getTodayIsoDate(now: Date = new Date(), timeZone?: string): string {
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(now);
      const part = (type: string) => parts.find((item) => item.type === type)?.value;
      return `${part('year')}-${part('month')}-${part('day')}`;
    } catch {
      // Older profiles may contain a time zone the device does not recognise.
    }
  }
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
  if (!isValidIsoDate(iso)) return getTodayIsoDate();
  const [y, m, d] = iso.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = String(utc.getUTCFullYear()).padStart(4, '0');
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Whole calendar days from `fromIso` to `toIso` (negative when `toIso` is earlier). */
export function diffCalendarDays(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

export function computePeriodLengthDays(startDate: string, endDate: string | null): number | null {
  if (!endDate) return null;
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) return null;
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  if (endMs < startMs) return null;
  return Math.round((endMs - startMs) / 86_400_000) + 1;
}

export function formatShortDate(iso: string, includeYear = true): string {
  if (!isValidIsoDate(iso)) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const base = `${MONTH_NAMES[m - 1]} ${d}`;
  return includeYear ? `${base}, ${y}` : base;
}

export function formatPeriodDateRange(startDate: string, endDate: string | null): string {
  if (!endDate) {
    return `${formatShortDate(startDate)} – ongoing`;
  }
  if (startDate === endDate) {
    return formatShortDate(startDate);
  }
  const sameYear = startDate.slice(0, 4) === endDate.slice(0, 4);
  if (sameYear) {
    return `${formatShortDate(startDate, false)} – ${formatShortDate(endDate, true)}`;
  }
  return `${formatShortDate(startDate, true)} – ${formatShortDate(endDate, true)}`;
}

export function validatePeriodForm(params: {
  memberId: string;
  startDate: string;
  endDate: string;
  stillGoing: boolean;
}): { ok: true; value: PeriodInput } | { ok: false; error: string } {
  const memberId = params.memberId.trim();
  const startDate = params.startDate.trim();
  const endDate = params.endDate.trim();

  if (!memberId) {
    return { ok: false, error: 'Please pick a household member.' };
  }
  if (!isValidIsoDate(startDate)) {
    return { ok: false, error: 'Enter a valid start date (YYYY-MM-DD).' };
  }
  if (params.stillGoing) {
    return { ok: true, value: { memberId, startDate, endDate: null } };
  }
  if (!isValidIsoDate(endDate)) {
    return { ok: false, error: 'Enter a valid end date (YYYY-MM-DD), or turn on "Still going".' };
  }
  if (endDate < startDate) {
    return { ok: false, error: 'End date cannot be before start date.' };
  }

  return { ok: true, value: { memberId, startDate, endDate } };
}

export function sortPeriodsNewestFirst(periods: Period[]): Period[] {
  return [...periods].sort((a, b) => {
    if (a.start_date !== b.start_date) {
      return a.start_date > b.start_date ? -1 : 1;
    }
    if (a.created_at !== b.created_at) {
      return a.created_at > b.created_at ? -1 : 1;
    }
    return a.id < b.id ? -1 : 1;
  });
}
