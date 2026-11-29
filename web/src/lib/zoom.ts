import { pinchTile, wheelTile } from './library.ts';

type Zoom = { get: () => number; set: (n: number) => void };

const gap = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

export function zoom(node: HTMLElement, o: Zoom) {
  let start = { tile: 0, dist: 0 };
  const wheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    o.set(wheelTile(o.get(), e.deltaY, e.deltaMode));
  };
  const down = (e: TouchEvent) => {
    if (e.touches.length === 2) start = { tile: o.get(), dist: gap(e.touches) };
  };
  const move = (e: TouchEvent) => {
    if (e.touches.length !== 2 || !start.dist) return;
    e.preventDefault();
    o.set(pinchTile(start.tile, start.dist, gap(e.touches)));
  };
  const up = (e: TouchEvent) => {
    if (e.touches.length < 2) start.dist = 0;
  };
  const block = (e: Event) => e.preventDefault();
  const on = { passive: false } as const;
  node.addEventListener('wheel', wheel, on);
  node.addEventListener('touchstart', down, { passive: true });
  node.addEventListener('touchmove', move, on);
  node.addEventListener('touchend', up);
  node.addEventListener('touchcancel', up);
  node.addEventListener('gesturestart', block);
  node.addEventListener('gesturechange', block);
  return {
    destroy() {
      node.removeEventListener('wheel', wheel);
      node.removeEventListener('touchstart', down);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('touchend', up);
      node.removeEventListener('touchcancel', up);
      node.removeEventListener('gesturestart', block);
      node.removeEventListener('gesturechange', block);
    },
  };
}

