export const GLASS_LEVELS = ['off', 'subtle', 'medium', 'strong', 'liquid'] as const;
export type Glass = (typeof GLASS_LEVELS)[number];
export const DEFAULT_GLASS: Glass = 'subtle';

const KEY = 'arrhub.glass';

export function glassOf(storage: Pick<Storage, 'getItem'>): Glass {
  try {
    const stored = storage.getItem(KEY);
    return GLASS_LEVELS.find((l) => l === stored) ?? DEFAULT_GLASS;
  } catch {
    return DEFAULT_GLASS;
  }
}

export function saveGlass(storage: Pick<Storage, 'setItem'>, level: Glass): void {
  try {
    storage.setItem(KEY, level);
  } catch {
    return;
  }
}

export function supportsRefraction(nav: { userAgent: string; userAgentData?: { brands: { brand: string }[] } }): boolean {
  if (/CriOS|FxiOS|EdgiOS/.test(nav.userAgent)) return false;
  return nav.userAgent.includes('Chrome/') || (nav.userAgentData?.brands.some((b) => b.brand === 'Chromium') ?? false);
}

export function applyGlass(root: { dataset: Record<string, string | undefined> }, level: Glass, refract: boolean): void {
  root.dataset.glass = level;
  if (refract && level === 'liquid') root.dataset.refract = '1';
  else delete root.dataset.refract;
}
