import { Switch, type SwitchProps } from 'react-native';

import { colors } from '@/theme/tokens';

/**
 * React Native for Web colours an "on" thumb with its own `activeThumbColor`
 * prop (default teal) and ignores `thumbColor` there, so set both.
 */
const webOnlyProps = { activeThumbColor: colors.white } as Partial<SwitchProps>;

/** A switch in Lunari colours: berry track when on, white thumb, on every platform. */
export function BrandSwitch(props: Omit<SwitchProps, 'thumbColor' | 'trackColor'>) {
  return (
    <Switch
      {...webOnlyProps}
      {...props}
      thumbColor={colors.white}
      trackColor={{ false: colors.line, true: colors.berry }}
    />
  );
}
