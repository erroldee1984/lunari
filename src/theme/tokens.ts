import { Platform } from 'react-native';

// Lunari design tokens. Values come from lunari_brand_pack/tokens/ (the brand
// contract, checked by __tests__/brand-tokens-test.ts); a few UI-only shades
// derived from the palette are added below it.

export const colors = {
  // Brand pack palette
  babyPink: '#F8C6D6',
  blush: '#FCE8EF',
  dustyRose: '#EFA5BE',
  berry: '#C65F86',
  mutedPlum: '#705260',
  warmIvory: '#FFF9FA',
  // UI shades
  white: '#FFFFFF',
  line: '#F3D3DE',
  plumSoft: 'rgba(112, 82, 96, 0.7)',
  // Error messages
  error: '#B4234F',
  // Planner badges (docs/lunari-visual.html .badge.good / .badge.warn)
  goodSoft: '#E6F2EF',
  good: '#2F6F6B',
  warnSoft: '#FBE9DE',
  warn: '#9A5A2E',
} as const;

export const radius = { sm: 12, md: 18, lg: 28, pill: 999 } as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;

// Brand pack typography fallback (lunari_brand_pack/tokens, typography.fallback).
export const FONT_FALLBACK = 'system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';

/** fontFamily value for a registered font: on web, append the brand's system fallback stack. */
export function fontStack(name: string, platform: string): string {
  return platform === 'web' ? `${name}, ${FONT_FALLBACK}` : name;
}

// Font family names as registered by useFonts in the root layout (src/theme/fonts.ts).
export const fontNames = {
  display: {
    regular: 'NunitoSans_400Regular',
    bold: 'NunitoSans_700Bold',
    extraBold: 'NunitoSans_800ExtraBold',
  },
  body: {
    regular: 'Inter_400Regular',
    semiBold: 'Inter_600SemiBold',
    bold: 'Inter_700Bold',
  },
} as const;

const stack = (name: string) => fontStack(name, Platform.OS);

// fontFamily values to use in styles.
export const fonts = {
  display: {
    regular: stack(fontNames.display.regular),
    bold: stack(fontNames.display.bold),
    extraBold: stack(fontNames.display.extraBold),
  },
  body: {
    regular: stack(fontNames.body.regular),
    semiBold: stack(fontNames.body.semiBold),
    bold: stack(fontNames.body.bold),
  },
};
