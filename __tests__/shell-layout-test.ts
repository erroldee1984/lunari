import { SHELL_BREAKPOINT, shellLayoutFor } from '@/shell/layout';

// Design decision (docs/lunari-design.md, desktop web layout): phones get a
// bottom tab bar, wide web screens get a left sidebar.
describe('shellLayoutFor', () => {
  test.each([
    [320, 'phone'],
    [390, 'phone'],
    [SHELL_BREAKPOINT - 1, 'phone'],
    [SHELL_BREAKPOINT, 'desktop'],
    [1280, 'desktop'],
  ] as const)('width %i -> %s', (width, expected) => {
    expect(shellLayoutFor(width)).toBe(expected);
  });

  test('the breakpoint sits between a large phone and a laptop window', () => {
    expect(SHELL_BREAKPOINT).toBeGreaterThan(430);
    expect(SHELL_BREAKPOINT).toBeLessThanOrEqual(1024);
  });
});
