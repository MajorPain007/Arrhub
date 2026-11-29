import { burstGate } from './celebrate.ts';

export type ToastAction = { label: string; run: () => void };
export type ToastItem = { id: number; text: string; burst: boolean; action?: ToastAction };

export const toasts = $state<ToastItem[]>([]);

let next = 1;
const gate = burstGate(4000);

export function dismiss(id: number) {
  const i = toasts.findIndex((t) => t.id === id);
  if (i >= 0) toasts.splice(i, 1);
}

export function toast(text: string, celebrate = false, action?: ToastAction) {
  const id = next++;
  toasts.push({ id, text, burst: celebrate && gate(Date.now()), action });
  setTimeout(() => dismiss(id), 4000);
}
