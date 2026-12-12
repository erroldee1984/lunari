export type Prediction = {
  id: string;
  member_id: string;
  cycle_index: number;
  predicted_start: string;
  predicted_end: string;
  buffer_before_days: number;
  buffer_after_days: number;
  days_late: number;
  confidence: number | null;
  predictor: string;
  predictor_version: string;
  based_on_period_id: string | null;
  computed_at: string;
  is_active: boolean;
};
