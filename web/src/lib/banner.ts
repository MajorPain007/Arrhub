export const bannerKey = 'arrhub.banner.login-disabled';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function bannerShown(store: Store, mode: string): boolean {
  try {
    if (mode !== 'none') {
      store.removeItem(bannerKey);
      return false;
    }
    return store.getItem(bannerKey) === null;
  } catch {
    return mode === 'none';
  }
}

export function dismissBanner(store: Store) {
  try {
    store.setItem(bannerKey, '1');
  } catch {
    return;
  }
}
