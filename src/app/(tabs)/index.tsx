import Ionicons from '@expo/vector-icons/Ionicons';

import { EmptyState, Screen } from '@/components/screen';
import { colors } from '@/theme/tokens';

export default function HomeScreen() {
  return (
    <Screen title="Home" subtitle="In sync with your natural rhythm.">
      <EmptyState
        icon={<Ionicons name="calendar-outline" size={32} color={colors.berry} />}
        title="Your family calendar will live here"
        body="Once your household is set up, everyone's logged and estimated periods appear on a shared month calendar, with a card for each member below it."
      />
    </Screen>
  );
}
