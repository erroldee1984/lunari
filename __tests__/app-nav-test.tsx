import { fireEvent, render, screen } from '@testing-library/react-native';
import { AppNav } from '@/shell/app-nav';
import { NAV_ITEMS, type NavItem } from '@/shell/nav-items';

async function setup(layout: 'phone' | 'desktop', activeKey: NavItem['key'] = 'index') {
  const onSelect = jest.fn();
  const onLog = jest.fn();
  await render(
    <AppNav layout={layout} items={NAV_ITEMS} activeKey={activeKey} onSelect={onSelect} onLog={onLog} />,
  );
  return { onSelect, onLog };
}

describe('<AppNav />', () => {
  test('lists Home, Planner, History and Settings in that order', () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(['Home', 'Planner', 'History', 'Settings']);
  });

  test.each(['phone', 'desktop'] as const)('%s: every destination is a selectable tab', async (layout) => {
    const { onSelect } = await setup(layout);
    for (const item of NAV_ITEMS) {
      await fireEvent.press(await screen.findByRole('tab', { name: item.label }));
      expect(onSelect).toHaveBeenLastCalledWith(item.key);
    }
    expect(onSelect).toHaveBeenCalledTimes(NAV_ITEMS.length);
  });

  test.each(['phone', 'desktop'] as const)('%s: the log action is reachable and fires onLog', async (layout) => {
    const { onLog, onSelect } = await setup(layout);
    await fireEvent.press(await screen.findByRole('button', { name: 'Log a period' }));
    expect(onLog).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('marks only the active destination as selected', async () => {
    await setup('phone', 'planner');
    expect(await screen.findByRole('tab', { name: 'Planner', selected: true })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Home', selected: false })).toBeTruthy();
  });

  test('desktop sidebar shows the Lunari brand and a labelled log button; phone bar does not show the brand', async () => {
    await setup('desktop');
    expect(await screen.findByText('Lunari')).toBeTruthy();
    expect(screen.getByText('Log a period')).toBeTruthy();
    await screen.unmount();

    await setup('phone');
    expect(screen.queryByText('Lunari')).toBeNull();
  });
});
