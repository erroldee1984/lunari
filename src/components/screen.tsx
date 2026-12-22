import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode, Ref } from 'react';
import { ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandSymbol } from '@/components/brand-logo';
import { FormScrollView } from '@/components/form-keyboard';
import { useShellLayout } from '@/shell/use-shell-layout';
import { colors, fonts, radius, spacing } from '@/theme/tokens';

type ScreenProps = {
  title: string;
  subtitle?: string;
  /** A small label under the subtitle, such as Home's "Planner · view only". */
  label?: string;
  /** Shown at the right of the title, such as Home's signed-in avatar. */
  accessory?: ReactNode;
  /** For screens that scroll to a part of themselves, such as Home to a member card. */
  scrollRef?: Ref<ScrollViewInstance>;
  keyboardAware?: boolean;
  children?: ReactNode;
};

/** Page frame shared by every screen: brand header, title and scrollable body. */
export function Screen({ title, subtitle, label, accessory, scrollRef, keyboardAware = false, children }: ScreenProps) {
  const layout = useShellLayout();
  const insets = useSafeAreaInsets();
  const desktop = layout === 'desktop';
  const PageScrollView = keyboardAware ? FormScrollView : ScrollView;
  return (
    <PageScrollView
      ref={scrollRef}
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        desktop ? styles.contentDesktop : { paddingTop: insets.top + spacing.sm },
      ]}
    >
      <View style={styles.header}>
        {!desktop && <BrandSymbol size={34} />}
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={[styles.title, desktop && styles.titleDesktop]}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          {label ? <Text style={styles.label}>{label}</Text> : null}
        </View>
        {accessory}
      </View>
      {children}
    </PageScrollView>
  );
}

/** A friendly placeholder card for sections that later tickets fill in. */
export function EmptyState({
  icon,
  title,
  body,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  body: string;
}) {
  return (
    <View style={styles.card}>
      <Ionicons name={icon} size={32} color={colors.berry} />
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardBody}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.warmIvory },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  // Fills the window beside the sidebar, as in docs/lunari-visual.html; very wide
  // windows centre it so lines and calendar cells don't stretch without limit.
  contentDesktop: { paddingHorizontal: 36, paddingTop: spacing.lg, maxWidth: 1600, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: spacing.sm },
  headerText: { flex: 1 },
  title: { fontFamily: fonts.display.extraBold, fontSize: 22, color: colors.berry },
  titleDesktop: { fontSize: 28 },
  subtitle: { fontFamily: fonts.body.regular, fontSize: 12, color: colors.plumSoft, marginTop: 2 },
  label: {
    alignSelf: 'flex-start',
    fontFamily: fonts.body.bold,
    fontSize: 10,
    color: colors.berry,
    backgroundColor: colors.blush,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    marginTop: 4,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardTitle: { fontFamily: fonts.display.bold, fontSize: 16, color: colors.mutedPlum, textAlign: 'center' },
  cardBody: {
    fontFamily: fonts.body.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.plumSoft,
    textAlign: 'center',
    maxWidth: 420,
  },
});
