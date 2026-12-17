// Brand-compatible member colour palette from docs/lunari-design.md (8 unique colours).

export const MEMBER_COLORS = [
  { key: 'berry', label: 'Berry', hex: '#C65F86' },
  { key: 'plum', label: 'Plum', hex: '#705260' },
  { key: 'lavender', label: 'Lavender', hex: '#8E7CC3' },
  { key: 'teal', label: 'Teal', hex: '#3F8F8C' },
  { key: 'coral', label: 'Coral', hex: '#D9785F' },
  { key: 'gold', label: 'Gold', hex: '#B8892E' },
  { key: 'sky', label: 'Sky', hex: '#4F86C6' },
  { key: 'sage', label: 'Sage', hex: '#6E9A5B' },
] as const;

export type MemberColorKey = (typeof MEMBER_COLORS)[number]['key'];

const COLOR_BY_KEY = new Map<string, (typeof MEMBER_COLORS)[number]>(
  MEMBER_COLORS.map((item) => [item.key, item]),
);

export function getMemberColorHex(key: string): string {
  return COLOR_BY_KEY.get(key)?.hex ?? MEMBER_COLORS[0].hex;
}

export function getMemberColorLabel(key: string): string {
  return COLOR_BY_KEY.get(key)?.label ?? MEMBER_COLORS[0].label;
}

export type MemberColorOption = {
  key: MemberColorKey;
  label: string;
  hex: string;
  /** The member's current colour. */
  selected: boolean;
  /** Name of the other household member using this colour, or null when it is free. */
  takenBy: string | null;
};

/**
 * The 8 colours as choices for one member: their own is selected, and colours another
 * household member already uses are taken (colours are unique per household).
 */
export function getColorOptions(
  target: { id: string; color: string },
  members: readonly { id: string; display_name: string; color: string }[],
): MemberColorOption[] {
  return MEMBER_COLORS.map((c) => ({
    key: c.key,
    label: c.label,
    hex: c.hex,
    selected: target.color === c.key,
    takenBy: members.find((m) => m.id !== target.id && m.color === c.key)?.display_name ?? null,
  }));
}
