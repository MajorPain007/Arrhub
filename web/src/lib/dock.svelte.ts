class Dock {
  slot = $state.raw<HTMLElement | null>(null);
  seg = $state(0);
  rest = $state(0);
  barWidth = $state(0);
}

export const dock = new Dock();
