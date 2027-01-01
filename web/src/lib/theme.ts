export const THEMES = ['dark', 'light', 'system'] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = 'system';

const KEY = 'arrhub.theme';

export function themeOf(storage: Pick<Storage, 'getItem'>): Theme {
  try {
    const stored = storage.getItem(KEY);
    return THEMES.find((t) => t === stored) ?? DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(storage: Pick<Storage, 'setItem'>, theme: Theme): void {
  try {
    storage.setItem(KEY, theme);
  } catch {
    return;
  }
}

export function resolveTheme(theme: Theme, prefersLight: boolean): 'dark' | 'light' {
  if (theme === 'system') return prefersLight ? 'light' : 'dark';
  return theme;
}

export function applyTheme(root: { dataset: Record<string, string | undefined> }, theme: Theme, prefersLight: boolean): void {
  root.dataset.theme = resolveTheme(theme, prefersLight);
}

export function showTheme(theme: Theme): void {
  applyTheme(document.documentElement, theme, window.matchMedia('(prefers-color-scheme: light)').matches);
}
