export type ShellLayout = 'phone' | 'desktop';

// Below this window width the app uses the phone shell (bottom tab bar);
// at or above it, the desktop shell (left sidebar).
export const SHELL_BREAKPOINT = 900;

export function shellLayoutFor(width: number): ShellLayout {
  return width >= SHELL_BREAKPOINT ? 'desktop' : 'phone';
}
