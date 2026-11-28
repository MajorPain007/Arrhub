export function fitCount(widths: number[], available: number, gap: number, more: number): number {
  const total = (n: number) => widths.slice(0, n).reduce((sum, w) => sum + w, 0) + gap * Math.max(0, n - 1);
  if (widths.length > 0 && total(widths.length) <= available) return widths.length;
  for (let n = widths.length - 1; n > 0; n--) if (total(n) + gap + more <= available) return n;
  return 0;
}

export const roomFor = (bar: number, padding: number, segments: number, trail: number, gap: number): number => bar - padding - (segments > 0 ? segments + gap : 0) - trail - gap;
