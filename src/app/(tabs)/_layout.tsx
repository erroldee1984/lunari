import { Tabs, router } from 'expo-router';

import { useAuth } from '@/auth/auth-context';
import { isPlanner } from '@/household/roles';
import { AppNav } from '@/shell/app-nav';
import { NAV_ITEMS, type NavItem } from '@/shell/nav-items';
import { useShellLayout } from '@/shell/use-shell-layout';
import { colors } from '@/theme/tokens';

export default function TabsLayout() {
  const layout = useShellLayout();
  const viewOnly = isPlanner(useAuth().member);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarPosition: layout === 'desktop' ? 'left' : 'bottom',
        sceneStyle: { backgroundColor: colors.warmIvory },
      }}
      tabBar={({ state, navigateToTab, insets }) => (
        <AppNav
          layout={layout}
          items={NAV_ITEMS}
          activeKey={(state.routes[state.index]?.name ?? 'index') as NavItem['key']}
          onSelect={(name) => {
            const route = state.routes.find((r) => r.name === name);
            if (route) navigateToTab(route.key);
          }}
          onLog={viewOnly ? undefined : () => router.push('/log')}
          bottomInset={insets.bottom}
        />
      )}
    >
      {NAV_ITEMS.map((item) => (
        <Tabs.Screen key={item.key} name={item.key} options={{ title: item.label }} />
      ))}
    </Tabs>
  );
}
