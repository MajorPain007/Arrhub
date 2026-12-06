const KEY = 'arrhub.advanced';

export function advancedOf(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    return storage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveAdvanced(storage: Pick<Storage, 'setItem'>, on: boolean): void {
  try {
    storage.setItem(KEY, String(on));
  } catch {
    return;
  }
}
