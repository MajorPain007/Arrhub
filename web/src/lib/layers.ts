export type Layer = { src: string; loaded: boolean; on: boolean };

const keep = 3;

export function want(layers: Layer[], src: string): Layer[] {
  if (!src || layers.some((l) => l.src === src)) return layers;
  return [...layers.slice(1 - keep), { src, loaded: false, on: false }];
}

export function mark(layers: Layer[], src: string): Layer[] {
  return layers.map((l) => (l.src === src ? { ...l, loaded: true } : l));
}

export function drop(layers: Layer[], src: string): Layer[] {
  return layers.filter((l) => l.src !== src);
}

export function settle(layers: Layer[], wanted: string): Layer[] {
  return layers.map((l) => {
    const on = !!wanted && l.src === wanted && l.loaded;
    return l.on === on ? l : { ...l, on };
  });
}
