import Ionicons from '@expo/vector-icons/Ionicons';

import { EmptyState, Screen } from '@/components/screen';
import { colors } from '@/theme/tokens';

export default function SettingsScreen() {
  return (
    <Screen title="Settings">
      <EmptyState
        icon={<Ionicons name="settings-outline" size={32} color={colors.berry} />}
        title="Household settings are on the way"
        body="Members and colours, cycle lengths, reminders, days off and your data controls will be managed here."
      />
    </Screen>
  );
}
