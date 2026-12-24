type Click = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean; target: unknown };

export function leaveTarget(e: Click, dirty: boolean, current: string): string | null {
  if (!dirty || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const href = (e.target as Element).closest?.('a[href^="#/"]')?.getAttribute('href') ?? null;
  return href === current ? null : href;
}

let hold: (() => boolean) | null = null;

export function holdNavigation(fn: () => boolean): () => void {
  hold = fn;
  return () => {
    if (hold === fn) hold = null;
  };
}

export const navigationHeld = (): boolean => hold?.() ?? false;
