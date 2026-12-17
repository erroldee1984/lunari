import type { Member } from '@/household/types';
import { MEMBER_COLORS, type MemberColorKey } from '@/theme/member-colors';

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
  target: Pick<Member, 'id' | 'color'>,
  members: readonly Pick<Member, 'id' | 'display_name' | 'color'>[],
): MemberColorOption[] {
  return MEMBER_COLORS.map((c) => ({
    key: c.key,
    label: c.label,
    hex: c.hex,
    selected: target.color === c.key,
    takenBy: members.find((m) => m.id !== target.id && m.color === c.key)?.display_name ?? null,
  }));
}
