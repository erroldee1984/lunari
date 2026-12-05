import { EmptyState, Screen } from '@/components/screen';

export default function SettingsScreen() {
  return (
    <Screen title="Settings">
      <EmptyState
        icon="settings-outline"
        title="Household settings are on the way"
        body="Members and colours, cycle lengths, reminders, days off and your data controls will be managed here."
      />
    </Screen>
  );
}
