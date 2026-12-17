import { getColorOptions } from '@/household/member-color-options';

const members = [
  { id: 'm-lyn', display_name: 'Lyn', color: 'berry' },
  { id: 'm-carla', display_name: 'Carla', color: 'teal' },
  { id: 'm-dani', display_name: 'Dani', color: 'sky' },
] as const;

describe('getColorOptions', () => {
  test('offers the 8 palette colours in the design-doc order with their hex values', () => {
    // Palette from docs/lunari-design.md (Routine choices › member colours).
    expect(getColorOptions(members[0], members).map((o) => `${o.label} ${o.hex}`)).toEqual([
      'Berry #C65F86',
      'Plum #705260',
      'Lavender #8E7CC3',
      'Teal #3F8F8C',
      'Coral #D9785F',
      'Gold #B8892E',
      'Sky #4F86C6',
      'Sage #6E9A5B',
    ]);
  });

  test("marks the member's current colour and names who uses each taken one", () => {
    const options = getColorOptions(members[0], members);
    expect(options.filter((o) => o.selected).map((o) => o.key)).toEqual(['berry']);
    expect(options.filter((o) => o.takenBy).map((o) => `${o.key}:${o.takenBy}`)).toEqual([
      'teal:Carla',
      'sky:Dani',
    ]);
    // The member's own colour is not "taken": it is theirs.
    expect(options.find((o) => o.key === 'berry')?.takenBy).toBeNull();
  });

  test('is worked out for whichever member is being changed', () => {
    const options = getColorOptions(members[1], members);
    expect(options.find((o) => o.selected)?.key).toBe('teal');
    expect(options.filter((o) => o.takenBy).map((o) => o.key)).toEqual(['berry', 'sky']);
  });
});
