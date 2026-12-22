import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BrandLockup } from '@/components/brand-logo';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

import type { ShellLayout } from './layout';
import type { NavItem } from './nav-items';

export type AppNavProps = {
  layout: ShellLayout;
  items: readonly NavItem[];
  activeKey: NavItem['key'];
  onSelect: (key: NavItem['key']) => void;
  /** Left out for a Planner, who can't log: the log button is then hidden. */
  onLog?: () => void;
  /** Bottom safe-area inset for the phone bar. */
  bottomInset?: number;
};

const LOG_LABEL = 'Log a period';

/**
 * The app's navigation chrome: a bottom tab bar with a central "+" log button
 * on phones, a left sidebar with the brand and a "Log a period" button on wide
 * screens (docs/lunari-design.md, desktop web layout).
 */
export function AppNav(props: AppNavProps) {
  return props.layout === 'desktop' ? <Sidebar {...props} /> : <BottomBar {...props} />;
}

function BottomBar({ items, activeKey, onSelect, onLog, bottomInset = 0 }: AppNavProps) {
  const half = Math.ceil(items.length / 2);
  const tab = (item: NavItem) => (
    <NavTab key={item.key} item={item} active={item.key === activeKey} onPress={() => onSelect(item.key)} variant="bar" />
  );
  return (
    <View style={[styles.bottomBar, { paddingBottom: bottomInset }]} accessibilityRole="tablist">
      {items.slice(0, half).map(tab)}
      {onLog ? <LogButton variant="bar" onPress={onLog} /> : null}
      {items.slice(half).map(tab)}
    </View>
  );
}

function Sidebar({ items, activeKey, onSelect, onLog }: AppNavProps) {
  return (
    <View style={styles.sidebar}>
      <View style={styles.brand}>
        <BrandLockup size={34} />
      </View>
      {onLog ? <LogButton variant="sidebar" onPress={onLog} /> : null}
      <View accessibilityRole="tablist" style={styles.sideList}>
        {items.map((item) => (
          <NavTab key={item.key} item={item} active={item.key === activeKey} onPress={() => onSelect(item.key)} variant="sidebar" />
        ))}
      </View>
    </View>
  );
}

/** Which chrome a control sits in: the phone bottom bar or the desktop sidebar. */
type Variant = 'bar' | 'sidebar';

function LogButton({ variant, onPress }: { variant: Variant; onPress: () => void }) {
  const bar = variant === 'bar';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={LOG_LABEL}
      onPress={onPress}
      style={({ pressed }) => [bar ? styles.fab : styles.logPill, pressed && styles.pressed]}
    >
      <Ionicons name="add" size={bar ? 30 : 20} color={colors.white} />
      {!bar && <Text style={styles.logPillText}>{LOG_LABEL}</Text>}
    </Pressable>
  );
}

function NavTab({
  item,
  active,
  onPress,
  variant,
}: {
  item: NavItem;
  active: boolean;
  onPress: () => void;
  variant: Variant;
}) {
  const compact = variant === 'bar';
  const tint = active ? colors.berry : colors.plumSoft;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        compact ? styles.bottomTab : styles.sideTab,
        !compact && active && styles.sideTabActive,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={item.icon} size={compact ? 22 : 20} color={tint} />
      <Text style={[compact ? styles.bottomLabel : styles.sideLabel, { color: tint }]}>{item.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    minHeight: 68,
  },
  bottomTab: { alignItems: 'center', gap: 3, width: 72, paddingVertical: spacing.sm },
  bottomLabel: { fontFamily: fonts.body.semiBold, fontSize: 11 },
  fab: {
    width: 54,
    height: 54,
    borderRadius: radius.pill,
    backgroundColor: colors.berry,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -26,
    shadowColor: colors.berry,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  sidebar: {
    width: 240,
    backgroundColor: colors.white,
    borderRightWidth: 1,
    borderRightColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 20,
    gap: spacing.xs,
  },
  brand: { paddingHorizontal: spacing.sm, paddingBottom: 18 },
  logPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.berry,
    borderRadius: radius.pill,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    marginBottom: 14,
  },
  logPillText: { color: colors.white, fontFamily: fonts.body.bold, fontSize: 14 },
  sideList: { gap: spacing.xs },
  sideTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: radius.sm,
  },
  sideTabActive: { backgroundColor: colors.blush },
  sideLabel: { fontFamily: fonts.body.semiBold, fontSize: 14 },
});
