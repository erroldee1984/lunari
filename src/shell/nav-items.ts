import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type NavItem = {
  /** Route name inside the (tabs) group. */
  key: 'index' | 'planner' | 'history' | 'settings';
  label: string;
  icon: IconName;
};

export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'index', label: 'Home', icon: 'home-outline' },
  { key: 'planner', label: 'Planner', icon: 'sunny-outline' },
  { key: 'history', label: 'History', icon: 'list-outline' },
  { key: 'settings', label: 'Settings', icon: 'settings-outline' },
];
