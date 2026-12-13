type ScrollWindow = {
  history: { state: unknown; scrollRestoration: ScrollRestoration; replaceState(data: unknown, unused: string): void };
  scrollY: number;
  scrollTo(x: number, y: number): void;
  addEventListener(type: string, fn: () => void, options?: AddEventListenerOptions): void;
  removeEventListener(type: string, fn: () => void): void;
};

const inputs = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
const giveUp = 15_000;

export function keepScroll(win: ScrollWindow, watch: (fn: () => void) => () => void): () => void {
  const seen = new Map<string, number>();
  let key = '';
  let stop = () => {};
  win.history.scrollRestoration = 'manual';

  return function arrive() {
    if (key) seen.set(key, win.scrollY);
    stop();
    const state = win.history.state as { scroll?: string } | null;
    key = state?.scroll ?? '';
    if (!key) {
      key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
      win.history.replaceState({ ...state, scroll: key }, '');
    }
    const target = seen.get(key) ?? 0;
    win.scrollTo(0, target);
    if (target === 0) return;
    const quit = () => stop();
    const timer = setTimeout(quit, giveUp);
    let unwatch = () => {};
    stop = () => {
      unwatch();
      clearTimeout(timer);
      for (const t of inputs) win.removeEventListener(t, quit);
      stop = () => {};
    };
    for (const t of inputs) win.addEventListener(t, quit, { passive: true });
    unwatch = watch(() => {
      win.scrollTo(0, target);
      if (win.scrollY >= target - 1) stop();
    });
  };
}
