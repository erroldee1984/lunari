import Ionicons from '@expo/vector-icons/Ionicons';

import { EmptyState, Screen } from '@/components/screen';
import { colors } from '@/theme/tokens';

export default function HistoryScreen() {
  return (
    <Screen title="History" subtitle="Everything logged, newest first">
      <EmptyState
        icon={<Ionicons name="list-outline" size={32} color={colors.berry} />}
        title="Nothing logged yet"
        body="Every period logged for anyone in your household will be listed here, with who logged it."
      />
    </Screen>
  );
}
