export const FLOW_LABELS = { light: 'Light', medium: 'Medium', heavy: 'Heavy' } as const;
export type PeriodFlow = keyof typeof FLOW_LABELS;

export const PERIOD_SYMPTOMS = [
  'Cramps', 'Headache', 'Bloating', 'Tired', 'Mood swings', 'Back pain', 'Acne',
] as const;

export type PeriodSymptom = (typeof PERIOD_SYMPTOMS)[number];

export type PeriodDay = { date: string; flow: PeriodFlow };
export type PeriodDaySymptom = { date: string; tag: PeriodSymptom };

export type PeriodDetails = {
  note?: string | null;
  period_days?: PeriodDay[];
  period_symptoms?: { tag: PeriodSymptom }[];
  period_day_symptoms?: PeriodDaySymptom[];
};

export type Period = PeriodDetails & {
  id: string;
  member_id: string;
  start_date: string;
  end_date: string | null;
  note: string | null;
  logged_by_member_id: string | null;
  updated_by_member_id: string | null;
  created_at: string;
  updated_at: string;
};

export type PeriodInput = {
  memberId: string;
  startDate: string;
  endDate: string | null;
  details?: { flows?: PeriodDay[]; symptoms?: PeriodSymptom[]; note?: string };
};
