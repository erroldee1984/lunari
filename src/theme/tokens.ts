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
} as const;

export const radius = { sm: 12, md: 18, lg: 28, pill: 999 } as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;

// Font family names as registered by useFonts in the root layout.
export const fonts = {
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

// Member colours (docs/lunari-design.md, member colours). Used from #6 onwards.
export const memberPalette = [
  { name: 'Berry', hex: '#C65F86' },
  { name: 'Plum', hex: '#705260' },
  { name: 'Lavender', hex: '#8E7CC3' },
  { name: 'Teal', hex: '#3F8F8C' },
  { name: 'Coral', hex: '#D9785F' },
  { name: 'Gold', hex: '#B8892E' },
  { name: 'Sky', hex: '#4F86C6' },
  { name: 'Sage', hex: '#6E9A5B' },
] as const;
