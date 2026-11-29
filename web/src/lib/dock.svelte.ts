class Dock {
  slot = $state.raw<HTMLElement | null>(null);
  tools = $state(0);
}

export const dock = new Dock();
