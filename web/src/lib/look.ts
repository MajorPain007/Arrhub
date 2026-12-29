export const LOOKS = ['arrhub', 'arr'] as const;
export type Look = (typeof LOOKS)[number];
export const DEFAULT_LOOK: Look = 'arrhub';

const KEY = 'arrhub.look';

export function lookOf(storage: Pick<Storage, 'getItem'>): Look {
  try {
    const stored = storage.getItem(KEY);
    return LOOKS.find((l) => l === stored) ?? DEFAULT_LOOK;
  } catch {
    return DEFAULT_LOOK;
  }
}

export function saveLook(storage: Pick<Storage, 'setItem'>, look: Look): void {
  try {
    storage.setItem(KEY, look);
  } catch {
    return;
  }
}

export function applyLook(root: { dataset: Record<string, string | undefined> }, look: Look): void {
  if (look === 'arr') root.dataset.look = look;
  else delete root.dataset.look;
}
