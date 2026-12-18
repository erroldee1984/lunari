import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { DateField } from '@/components/date-field';
import { TimeField } from '@/components/time-field';

type PickerEvent = { type: 'set' | 'dismissed' };
type OpenArgs = { value: Date; mode: string; is24Hour?: boolean; onChange: (event: PickerEvent, date?: Date) => void };

const mockOpen = jest.fn<void, [OpenArgs]>();
jest.mock('@react-native-community/datetimepicker', () => ({
  DateTimePickerAndroid: { open: (args: OpenArgs) => mockOpen(args) },
}));

/** Simulates the user choosing `picked` in the native Android dialog. */
function pickInDialog(picked: Date) {
  const args = mockOpen.mock.calls.at(-1)![0];
  args.onChange({ type: 'set' }, picked);
}

describe('Android date and time pickers', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockOpen.mockClear();
  });

  test('a date field shows the date and opens the native date picker at that date', async () => {
    const onChange = jest.fn();
    await render(
      <DateField accessibilityLabel="Start date" label="Started" onChange={onChange} today="2026-12-18" value="2026-11-20" />,
    );

    expect(screen.getByText('Fri, Nov 20, 2026')).toBeTruthy();
    expect(screen.queryByPlaceholderText('YYYY-MM-DD')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Start date: Fri, Nov 20, 2026. Change date' }));
    const { value, mode } = mockOpen.mock.calls[0][0];
    expect(mode).toBe('date');
    expect([value.getFullYear(), value.getMonth(), value.getDate()]).toEqual([2026, 10, 20]);

    // A local-midnight date in the dialog must come back as the same calendar day.
    pickInDialog(new Date(2026, 11, 3));
    expect(onChange).toHaveBeenCalledWith('2026-12-03');
  });

  test('dismissing the date picker leaves the date unchanged', async () => {
    const onChange = jest.fn();
    await render(<DateField accessibilityLabel="End date" label="Ended" onChange={onChange} today="2026-12-18" value="2026-12-18" />);

    await fireEvent.press(screen.getByRole('button', { name: 'End date: Fri, Dec 18, 2026. Change date' }));
    mockOpen.mock.calls[0][0].onChange({ type: 'dismissed' }, undefined);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('an empty or disabled date field still behaves', async () => {
    const onChange = jest.fn();
    const { rerender } = await render(
      <DateField accessibilityLabel="Day off date" label="Date" onChange={onChange} today="2026-12-18" value="" />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Day off date: not set. Change date' }));
    const { value } = mockOpen.mock.calls[0][0];
    expect([value.getFullYear(), value.getMonth(), value.getDate()]).toEqual([2026, 11, 18]);

    await rerender(
      <DateField accessibilityLabel="Day off date" disabled label="Date" onChange={onChange} today="2026-12-18" value="2026-12-21" />,
    );
    mockOpen.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: 'Day off date: Mon, Dec 21, 2026. Change date' }));
    expect(mockOpen).not.toHaveBeenCalled();
  });

  test('the −1d / Today / +1d shortcuts still work next to the picker', async () => {
    const onChange = jest.fn();
    await render(<DateField accessibilityLabel="Start date" label="Started" onChange={onChange} today="2026-12-18" value="2026-12-01" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Start date: −1 day' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Start date: Today' }));
    expect(onChange.mock.calls).toEqual([['2026-11-30'], ['2026-12-18']]);
  });

  test('a time field opens a 24-hour time picker and returns HH:MM', async () => {
    const onChange = jest.fn();
    await render(<TimeField accessibilityLabel="Reminder time" onChange={onChange} value="08:00" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Reminder time: 08:00. Change time' }));
    const { value, mode, is24Hour } = mockOpen.mock.calls[0][0];
    expect([mode, is24Hour, value.getHours(), value.getMinutes()]).toEqual(['time', true, 8, 0]);

    pickInDialog(new Date(2026, 11, 18, 21, 5));
    expect(onChange).toHaveBeenCalledWith('21:05');
  });
});

describe('web date and time inputs', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'web');
  });

  test('a web date field has −1d / Today / +1d shortcuts, like Android', async () => {
    const onChange = jest.fn();
    await render(
      <DateField accessibilityLabel="Vacation from" label="From" onChange={onChange} today="2026-12-19" value="2026-12-31" />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Vacation from: +1 day' }));
    expect(onChange).toHaveBeenLastCalledWith('2027-01-01');
    await fireEvent.press(screen.getByRole('button', { name: 'Vacation from: −1 day' }));
    expect(onChange).toHaveBeenLastCalledWith('2026-12-30');
    await fireEvent.press(screen.getByRole('button', { name: 'Vacation from: Today' }));
    expect(onChange).toHaveBeenLastCalledWith('2026-12-19');
  });

  test('a disabled web date field hides its shortcuts', async () => {
    await render(
      <DateField accessibilityLabel="Start date" disabled label="Started" onChange={jest.fn()} today="2026-12-19" value="2026-12-19" />,
    );
    expect(screen.queryByRole('button', { name: 'Start date: Today' })).toBeNull();
  });

  test('the web time field always shows 24-hour time, whatever the browser locale', async () => {
    const onChange = jest.fn();
    await render(<TimeField accessibilityLabel="Reminder time (24-hour)" onChange={onChange} value="21:05" />);

    const hour = screen.getByLabelText('Reminder time (24-hour): hour');
    const minute = screen.getByLabelText('Reminder time (24-hour): minute');
    expect(hour.props.value).toBe('21');
    expect(minute.props.value).toBe('05');
    // Hours run 00–23, so the evening needs no AM/PM.
    expect(hour.props.children.map((option: { props: { value: string } }) => option.props.value)).toEqual(
      Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')),
    );

    hour.props.onChange({ target: { value: '09' } });
    expect(onChange).toHaveBeenLastCalledWith('09:05');
    minute.props.onChange({ target: { value: '30' } });
    expect(onChange).toHaveBeenLastCalledWith('21:30');
  });
});
