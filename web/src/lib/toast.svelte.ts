import { burstGate } from './celebrate.ts';

export type ToastItem = { id: number; text: string; burst: boolean };

export const toasts = $state<ToastItem[]>([]);

let next = 1;
const gate = burstGate(4000);

export function dismiss(id: number) {
  const i = toasts.findIndex((t) => t.id === id);
  if (i >= 0) toasts.splice(i, 1);
}

export function toast(text: string, celebrate = false) {
  const id = next++;
  toasts.push({ id, text, burst: celebrate && gate(Date.now()) });
  setTimeout(() => dismiss(id), 4000);
}
