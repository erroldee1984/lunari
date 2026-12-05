import { EmptyState, Screen } from '@/components/screen';

export default function HomeScreen() {
  return (
    <Screen title="Home" subtitle="In sync with your natural rhythm.">
      <EmptyState
        icon="calendar-outline"
        title="Your family calendar will live here"
        body="Once your household is set up, everyone's logged and estimated periods appear on a shared month calendar, with a card for each member below it."
      />
    </Screen>
  );
}
