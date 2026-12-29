import { untrack } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import type { Tool } from './toolbar.ts';

export type Part = { dirty?: boolean; busy?: boolean; save?: () => void; tools?: Tool[] };

export const parts = new SvelteSet<() => Part>();

export function offer(part: () => Part): void {
  $effect(() =>
    untrack(() => {
      parts.add(part);
      return () => parts.delete(part);
    }),
  );
}
