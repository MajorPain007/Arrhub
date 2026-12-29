import type { ComponentProps } from 'svelte';
import type Icon from '../components/Icon.svelte';

export type Tool = { label: string; icon: ComponentProps<typeof Icon>['name']; onclick: () => void; pressed?: boolean; disabled?: boolean; group?: number; danger?: boolean; part?: number; end?: boolean; mark?: boolean };

export function fitCount(widths: number[], available: number, gap: number, more: number): number {
  const total = (n: number) => widths.slice(0, n).reduce((sum, w) => sum + w, 0) + gap * Math.max(0, n - 1);
  if (widths.length > 0 && total(widths.length) <= available) return widths.length;
  for (let n = widths.length - 1; n > 0; n--) if (total(n) + gap + more <= available) return n;
  return 0;
}

export const roomFor = (bar: number, padding: number, segments: number, trail: number, gap: number): number => bar - padding - (segments > 0 ? segments + gap : 0) - trail - gap;

export type BarMode = { search: 'full' | 'mid' | 'icon'; tiny: boolean; squeeze: boolean };

const steps: [number, BarMode][] = [
  [632, { search: 'full', tiny: false, squeeze: false }],
  [532, { search: 'mid', tiny: false, squeeze: false }],
  [426, { search: 'icon', tiny: false, squeeze: false }],
  [362, { search: 'icon', tiny: true, squeeze: false }],
];

export const barMode = (width: number): BarMode => steps.find(([need]) => width >= need)?.[1] ?? { search: 'icon', tiny: true, squeeze: true };
