import { render, screen } from '@testing-library/react-native';

import { BrandSwitch } from '@/components/brand-switch';

// react-native-web draws an "on" thumb in `activeThumbColor` and ignores
// `thumbColor` there (its default is teal #009688), so the brand white must be
// passed under that name too. Track colours come from the brand tokens.
test('a switch is berry with a white thumb when on, including on web', async () => {
  await render(<BrandSwitch accessibilityLabel="Still going" onValueChange={jest.fn()} value />);

  const props = screen.getByRole('switch', { name: 'Still going' }).props;
  expect(props.activeThumbColor).toBe('#FFFFFF');
  expect(props.thumbTintColor ?? props.thumbColor).toBe('#FFFFFF');
  expect(props.onTintColor ?? props.trackColor?.true).toBe('#C65F86');
});
