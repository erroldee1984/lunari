import { EmptyState, Screen } from '@/components/screen';

export default function HistoryScreen() {
  return (
    <Screen title="History" subtitle="Everything logged, newest first">
      <EmptyState
        icon="list-outline"
        title="Nothing logged yet"
        body="Every period logged for anyone in your household will be listed here, with who logged it."
      />
    </Screen>
  );
}
