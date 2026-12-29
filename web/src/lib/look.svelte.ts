import { applyLook, lookOf, saveLook, type Look } from './look.ts';
import { showTheme, themeOf } from './theme.ts';

const first = lookOf(localStorage);

export const look = $state({ name: first, menu: false });

export function pickLook(next: Look): void {
  look.name = next;
  look.menu = false;
  saveLook(localStorage, next);
  applyLook(document.documentElement, next);
  showTheme(themeOf(localStorage));
}
