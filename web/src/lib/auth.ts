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
};

export type SetupStep = 'lang' | 'choose' | Mode;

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

const failures: Record<string, string> = {
  expired: 'The sign-in took too long or was started in another browser.',
  denied: 'The provider did not let you in. Check at the provider that your account may use arrhub.',
  rejected: 'arrhub could not verify the answer of the provider. The log of arrhub says why.',
  unreachable: 'The provider cannot be reached right now.',
  config: 'Sign-in with OIDC is not set up completely.',
  loop: 'The provider let you in, but this browser did not keep the session of arrhub. Allow cookies for arrhub. Behind a reverse proxy with HTTPS, the proxy must send X-Forwarded-Proto.',
};

export function loginView(mode: Mode, hash: string): LoginView {
  if (mode !== 'oidc' || hash === '#/login/local') return { view: 'local' };
  if (hash === '#/login/signedout') return { view: 'signedout' };
  const failed = /^#\/login\/failed\/([a-z]+)$/.exec(hash);
  if (failed) return { view: 'failed', reason: Object.hasOwn(failures, failed[1]) ? failures[failed[1]] : 'The sign-in failed.' };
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
  if ([...password].length < minPassword) return `The password needs at least ${minPassword} characters.`;
  if (password !== repeat) return 'The passwords do not match.';
  return '';
}
