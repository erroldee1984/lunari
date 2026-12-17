/** Display names for holiday countries (`households.holiday_country`). v1 uses the Philippines. */
const COUNTRY_NAMES: Record<string, string> = { PH: 'Philippines' };

export const DEFAULT_HOLIDAY_COUNTRY = 'PH';

export function holidayCountryName(code: string | null): string {
  const key = (code ?? DEFAULT_HOLIDAY_COUNTRY).trim().toUpperCase();
  return COUNTRY_NAMES[key] ?? key;
}
