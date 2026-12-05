import { EmptyState, Screen } from '@/components/screen';

export default function PlannerScreen() {
  return (
    <Screen title="Planner" subtitle="Find days when everyone coming is free">
      <EmptyState
        icon="sunny-outline"
        title="Plan a swim or a trip"
        body="Pick who's coming and Lunari will list free weekends and holidays, or rank the best dates for a vacation in a range you choose."
      />
    </Screen>
  );
}
