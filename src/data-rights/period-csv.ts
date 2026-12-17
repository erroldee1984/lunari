import type { ExportPeriod } from '@/data-rights/api';

function csvCell(value: string): string {
  // CSV quoting alone does not stop spreadsheet apps interpreting a note as a
  // formula. Prefix formula-like text, then quote and escape it as usual.
  const text = /^(?:[\t\r\n]|\s*[-=+@\uFF1D\uFF0B\uFF0D\uFF20])/u.test(value) ? `'${value}` : value;
  return /[",\r\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function formatPeriodCsv(periods: readonly ExportPeriod[]): string {
  const lines = ['period_id,start_date,end_date,flow_date,flow,symptoms,note'];
  for (const period of periods) {
    const days = period.period_days.length ? period.period_days : [null];
    const symptoms = period.period_symptoms.map(({ tag }) => tag).join('; ');
    for (const day of days) {
      lines.push([
        period.id, period.start_date, period.end_date ?? '', day?.date ?? '', day?.flow ?? '',
        symptoms, period.note ?? '',
      ].map(csvCell).join(','));
    }
  }
  return `${lines.join('\r\n')}\r\n`;
}
