export type Period = {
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
};
