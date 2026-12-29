import { t, type Key, type Lang } from './i18n.ts';

export type Mode = 'local' | 'none' | 'oidc';

export type AuthStatus = {
  mode: Mode;
  modeLocked: boolean;
  oidcLocked?: boolean;
  setupRequired: boolean;
  setupOpen: boolean;
  setupModes?: Mode[];
  authenticated: boolean;
  username?: string;
  twoFactor?: boolean;
  language?: Lang;
};

export type SetupStep = 'lang' | 'choose' | 'mfa' | Mode;

export function setupSteps(modes: Mode[]): SetupStep[] {
  return ['lang', modes.length === 1 ? modes[0] : 'choose'];
}

export type OidcInput = { issuer: string; clientId: string; clientSecret: string };

export type OidcSettings = { issuer: string; clientId: string; secretSet: boolean; locked: boolean; redirectUrl: string };

export type OidcTest = { issuer: string; authorizationEndpoint: string; tokenEndpoint: string; jwksUri: string; keys: number };

export const callbackPath = '/api/auth/oidc/callback';

export const minPassword = 10;
export const maxUsername = 64;

export function clampRunes(s: string, max: number): string {
  const runes = [...s];
  return runes.length > max ? runes.slice(0, max).join('') : s;
}

export function screenFor(s: AuthStatus): 'setup' | 'login' | 'app' {
  if (s.mode !== 'none' && s.setupRequired) return 'setup';
  return s.authenticated ? 'app' : 'login';
}

export type LoginView = { view: 'local' } | { view: 'redirect' } | { view: 'signedout' } | { view: 'failed'; reason: string };

const failures = new Set(['expired', 'denied', 'rejected', 'unreachable', 'config', 'loop']);

export function loginView(mode: Mode, hash: string): LoginView {
  if (mode !== 'oidc' || hash === '#/login/local') return { view: 'local' };
  if (hash === '#/login/signedout') return { view: 'signedout' };
  const failed = /^#\/login\/failed\/([a-z]+)$/.exec(hash);
  if (failed) return { view: 'failed', reason: t(`login.fail.${failures.has(failed[1]) ? failed[1] : 'other'}` as Key) };
  return { view: 'redirect' };
}

export const oidcStart = '/api/auth/oidc/start';
export const localLogin = '#/login/local';

const startedKey = 'arrhub.oidc.started';
const loopWindow = 10_000;

export function mayStartOIDC(store: Pick<Storage, 'getItem' | 'setItem'>, now: number): boolean {
  try {
    const last = store.getItem(startedKey);
    if (last !== null && now - Number(last) < loopWindow) return false;
    store.setItem(startedKey, String(now));
    return true;
  } catch {
    return false;
  }
}

export function afterLogin(hash: string): string {
  return hash.startsWith('#/login') ? '#/' : hash;
}

export function newPasswordProblem(password: string, repeat: string): string {
  if ([...password].length < minPassword) return t('password.short', { count: minPassword });
  if (password !== repeat) return t('password.mismatch');
  return '';
}
