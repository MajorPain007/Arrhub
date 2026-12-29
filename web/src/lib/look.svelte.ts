import { applyLook, lookOf, saveLook, type Look } from './look.ts';
import { showTheme, themeOf } from './theme.ts';

const first = lookOf(localStorage);

export const look = $state({ name: first, arr: first === 'arr', menu: false });

export function pickLook(next: Look): void {
  look.name = next;
  look.arr = next === 'arr';
  look.menu = false;
  saveLook(localStorage, next);
  applyLook(document.documentElement, next);
  showTheme(themeOf(localStorage));
}
