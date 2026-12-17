/** A public holiday imported from Nager.Date into `public.holidays`. */
export type Holiday = {
  country: string;
  date: string;
  name: string;
  source: string;
  imported_at: string;
};

/** A household's custom day off (school break, leave day) in `public.custom_days_off`. */
export type CustomDayOff = {
  id: string;
  household_id: string;
  date: string;
  label: string;
  added_by_member_id: string | null;
  created_at: string;
};
