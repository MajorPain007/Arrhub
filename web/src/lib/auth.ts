export type Mode = 'local' | 'none';

export type AuthStatus = {
  mode: Mode;
  modeLocked: boolean;
  setupRequired: boolean;
  setupOpen: boolean;
  setupModes?: Mode[];
  authenticated: boolean;
  username?: string;
};

export type SetupStep = 'choose' | Mode;

export function firstStep(modes: Mode[]): SetupStep {
  return modes.length === 1 ? modes[0] : 'choose';
}

export const minPassword = 10;
export const maxUsername = 64;

export function clampRunes(s: string, max: number): string {
  const runes = [...s];
  return runes.length > max ? runes.slice(0, max).join('') : s;
}

export function screenFor(s: AuthStatus): 'setup' | 'login' | 'app' {
  if (s.mode === 'local' && s.setupRequired) return 'setup';
  return s.authenticated ? 'app' : 'login';
}

export function newPasswordProblem(password: string, repeat: string): string {
  if ([...password].length < minPassword) return `The password needs at least ${minPassword} characters.`;
  if (password !== repeat) return 'The passwords do not match.';
  return '';
}
