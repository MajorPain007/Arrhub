import { contrast } from './contrast.ts';

const fallback: [number, number, number] = [40, 48, 60];

export function averageRgb(data: Uint8ClampedArray): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    n++;
  }
  return n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : fallback;
}

const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

export function spineOf(rgb: [number, number, number]): { bg: string; fg: string } {
  const bg = `#${hex(rgb[0])}${hex(rgb[1])}${hex(rgb[2])}`;
  return { bg, fg: contrast('#ffffff', bg) >= contrast('#000000', bg) ? '#ffffff' : '#000000' };
}
