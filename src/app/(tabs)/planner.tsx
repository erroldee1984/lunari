import Ionicons from '@expo/vector-icons/Ionicons';

import { EmptyState, Screen } from '@/components/screen';
import { colors } from '@/theme/tokens';

export default function PlannerScreen() {
  return (
    <Screen title="Planner" subtitle="Find days when everyone coming is free">
      <EmptyState
        icon={<Ionicons name="sunny-outline" size={32} color={colors.berry} />}
        title="Plan a swim or a trip"
        body="Pick who's coming and Lunari will list free weekends and holidays, or rank the best dates for a vacation in a range you choose."
      />
    </Screen>
  );
}
