import type { ExportPeriod } from '@/data-rights/api';

function csvCell(value: string): string {
  // CSV quoting alone does not stop spreadsheet apps interpreting a note as a
  // formula. Prefix formula-like text, then quote and escape it as usual.
  const text = /^(?:[\t\r\n]|\s*[-=+@\uFF1D\uFF0B\uFF0D\uFF20])/u.test(value) ? `'${value}` : value;
  return /[",\r\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function formatPeriodCsv(periods: readonly ExportPeriod[]): string {
  const hasDatedSymptoms = periods.some((period) => period.period_day_symptoms?.length);
  const lines = [
    'period_id,start_date,end_date,flow_date,flow,symptoms,note' + (hasDatedSymptoms ? ',day_symptoms' : ''),
  ];
  for (const period of periods) {
    const flows = new Map(period.period_days.map(({ date, flow }) => [date, flow]));
    const tagsByDate = new Map<string, string[]>();
    for (const { date, tag } of period.period_day_symptoms ?? []) {
      const tags = tagsByDate.get(date) ?? [];
      tags.push(tag);
      tagsByDate.set(date, tags);
    }
    const dates = [...new Set([...flows.keys(), ...tagsByDate.keys()])].sort();
    const symptoms = period.period_symptoms.map(({ tag }) => tag).join('; ');
    for (const date of dates.length ? dates : ['']) {
      lines.push([
        period.id, period.start_date, period.end_date ?? '', date, flows.get(date) ?? '',
        symptoms, period.note ?? '',
        ...(hasDatedSymptoms ? [tagsByDate.get(date)?.join('; ') ?? ''] : []),
      ].map(csvCell).join(','));
    }
  }
  return `${lines.join('\r\n')}\r\n`;
}
