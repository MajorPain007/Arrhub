type Rgb = [number, number, number];

function parse(color: string): { rgb: Rgb; a: number } {
  const c = color.trim().toLowerCase();
  const hex = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((x) => x + x).join('') : hex[1];
    return { rgb: [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb, a: 1 };
  }
  const f = c.match(/^rgba?\(([^)]+)\)$/);
  if (!f) throw new Error(`unknown color ${color}`);
  const n = f[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return { rgb: [n[0], n[1], n[2]], a: n[3] ?? 1 };
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(parse(a).rgb), luminance(parse(b).rgb)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function composite(fg: string, bg: string): string {
  const f = parse(fg);
  const b = parse(bg).rgb;
  return '#' + f.rgb.map((v, i) => Math.round(v * f.a + b[i] * (1 - f.a)).toString(16).padStart(2, '0')).join('');
}
