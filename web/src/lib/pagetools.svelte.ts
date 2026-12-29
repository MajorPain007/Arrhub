import { untrack } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import type { Tool } from './toolbar.ts';

type Choice = { label: string; on: boolean; onclick: () => void };

export type Part = { dirty?: boolean; busy?: boolean; save?: () => void; tools?: Tool[]; filter?: Choice[]; pages?: { label: string; list: Choice[] } };

export const parts = new SvelteSet<() => Part>();

export function offer(part: () => Part): void {
  $effect(() =>
    untrack(() => {
      parts.add(part);
      return () => parts.delete(part);
    }),
  );
}
