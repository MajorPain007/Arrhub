import type { ComponentProps } from 'svelte';
import type Icon from '../components/Icon.svelte';

export type Tool = { label: string; icon: ComponentProps<typeof Icon>['name']; onclick: () => void; pressed?: boolean; disabled?: boolean; group?: number; danger?: boolean; part?: number; end?: boolean };

export function fitCount(widths: number[], available: number, gap: number, more: number): number {
  const total = (n: number) => widths.slice(0, n).reduce((sum, w) => sum + w, 0) + gap * Math.max(0, n - 1);
  if (widths.length > 0 && total(widths.length) <= available) return widths.length;
  for (let n = widths.length - 1; n > 0; n--) if (total(n) + gap + more <= available) return n;
  return 0;
}

export const roomFor = (bar: number, padding: number, segments: number, trail: number, gap: number): number => bar - padding - (segments > 0 ? segments + gap : 0) - trail - gap;

export type BarMode = { search: 'full' | 'mid' | 'icon'; tiny: boolean; segments: 'row' | 'menu'; squeeze: boolean };

const PAD = 32;
const GAP = 8;
const SEGMENT_MENU = 120;
const COST = {
  full: { search: 200, badge: 152 },
  mid: { search: 140, badge: 112 },
  icon: { search: 34, badge: 112 },
  tiny: { search: 34, badge: 48 },
};

export function slotNeed(mode: BarMode, seg: number, rest: number): number {
  const segment = mode.segments === 'menu' ? Math.min(seg, SEGMENT_MENU) : seg;
  return segment + rest + (segment > 0 && rest > 0 ? GAP : 0);
}

export function barNeed(mode: BarMode, seg: number, rest: number): number {
  const c = COST[mode.tiny ? 'tiny' : mode.search];
  const title = mode.squeeze ? 40 : 120;
  const user = mode.squeeze ? 34 : 104;
  const slot = slotNeed(mode, seg, rest);
  const items = 4 + (slot > 0 ? 1 : 0);
  return PAD + title + user + c.search + c.badge + slot + GAP * (items - 1);
}

export function barMode(width: number, seg: number, rest: number): BarMode {
  const menu: BarMode['segments'] = seg > SEGMENT_MENU ? 'menu' : 'row';
  const modes: BarMode[] = [
    { search: 'full', tiny: false, segments: 'row', squeeze: false },
    { search: 'mid', tiny: false, segments: 'row', squeeze: false },
    { search: 'icon', tiny: false, segments: 'row', squeeze: false },
    { search: 'icon', tiny: true, segments: 'row', squeeze: false },
  ];
  if (menu === 'menu') modes.push({ search: 'icon', tiny: true, segments: 'menu', squeeze: false });
  modes.push({ search: 'icon', tiny: true, segments: menu, squeeze: true });
  return modes.find((m) => barNeed(m, seg, rest) <= width) ?? modes[modes.length - 1];
}
