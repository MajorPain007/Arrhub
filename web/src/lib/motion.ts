export function cssMs(value: string): number {
  const m = /^\s*(\d*\.?\d+)(ms|s)\s*$/.exec(value);
  if (!m) return 0;
  return Number(m[1]) * (m[2] === 's' ? 1000 : 1);
}

export function tweenAt(from: number, to: number, elapsed: number, duration: number): number {
  if (duration <= 0 || elapsed >= duration) return to;
  if (elapsed <= 0) return from;
  const t = elapsed / duration;
  return from + (to - from) * (1 - (1 - t) ** 3);
}

export const durationOf = (name: string): number => cssMs(getComputedStyle(document.documentElement).getPropertyValue(name));
