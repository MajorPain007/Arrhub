const risky = new Set([
  'bindaddress',
  'port',
  'sslport',
  'enablessl',
  'sslcertpath',
  'sslkeypath',
  'sslcertpassword',
  'authenticationmethod',
  'authenticationrequired',
  'username',
  'password',
  'passwordconfirmation',
  'apikey',
  'urlbase',
  'trustednetworks',
  'allowedhosts',
  'updatescriptpath',
  'trustcgnatipaddresses',
]);

export const hostRisky = (key: string): boolean => {
  const k = key.toLowerCase();
  return risky.has(k) || k.startsWith('oidc');
};

const moves = new Set(['bindAddress', 'port', 'sslPort', 'enableSsl', 'urlBase']);

export function riskyChanges(original: Record<string, unknown>, edited: Record<string, unknown>): string[] {
  return Object.keys(original).filter((key) => hostRisky(key) && (edited[key] ?? '') !== (original[key] ?? ''));
}

export const movesApp = (keys: string[]): boolean => keys.some((k) => moves.has(k));
