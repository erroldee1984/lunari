/** Groups rows (periods, predictions) by `member_id`, keeping their order. */
export function groupByMember<T extends { member_id: string }>(rows: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.member_id);
    if (list) list.push(row);
    else map.set(row.member_id, [row]);
  }
  return map;
}
