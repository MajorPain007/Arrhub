export type AuthStatus = {
  mode: 'local' | 'none';
  setupRequired: boolean;
  authenticated: boolean;
  username?: string;
};

export const minPassword = 10;

export function screenFor(s: AuthStatus): 'setup' | 'login' | 'app' {
  if (s.mode === 'local' && s.setupRequired) return 'setup';
  return s.authenticated ? 'app' : 'login';
}

export function newPasswordProblem(password: string, repeat: string): string {
  if ([...password].length < minPassword) return `The password needs at least ${minPassword} characters.`;
  if (password !== repeat) return 'The passwords do not match.';
  return '';
}
