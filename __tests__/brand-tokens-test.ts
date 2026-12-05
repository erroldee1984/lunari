// The brand pack's design-tokens file is the published contract for Lunari's
// look; the app's theme must carry exactly those values.
import brandTokens from '../lunari_brand_pack/tokens/lunari-design-tokens.json';
import { colors, radius, spacing, fonts, fontNames, fontStack } from '@/theme/tokens';

const px = (value: string) => Number(value.replace('px', ''));

describe('theme tokens', () => {
  test('brand colours match the brand pack', () => {
    expect(colors).toMatchObject(brandTokens.color);
  });

  test('radii match the brand pack (px values as numbers)', () => {
    expect(radius).toEqual({
      sm: px(brandTokens.radius.sm),
      md: px(brandTokens.radius.md),
      lg: px(brandTokens.radius.lg),
      pill: px(brandTokens.radius.pill),
    });
  });

  test('spacing scale matches the brand pack', () => {
    expect(spacing).toEqual({
      xs: px(brandTokens.spacing.xs),
      sm: px(brandTokens.spacing.sm),
      md: px(brandTokens.spacing.md),
      lg: px(brandTokens.spacing.lg),
      xl: px(brandTokens.spacing.xl),
    });
  });

  test('display and body font families are the brand pairing', () => {
    expect(fontNames.display.regular).toMatch(/^NunitoSans/);
    expect(fontNames.body.regular).toMatch(/^Inter/);
    expect(fonts.display.regular).toMatch(/^NunitoSans/);
    expect(fonts.body.regular).toMatch(/^Inter/);
  });

  test('on web, every font falls back to the brand pack system stack', () => {
    expect(fontStack('Inter_400Regular', 'web')).toBe(`Inter_400Regular, ${brandTokens.typography.fallback}`);
  });

  test('on Android the registered font name is used as-is', () => {
    expect(fontStack('Inter_400Regular', 'android')).toBe('Inter_400Regular');
  });
});
