const locked = new Set([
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

export const hostLocked = (key: string): boolean => {
  const k = key.toLowerCase();
  return locked.has(k) || k.startsWith('oidc');
};

export function hostPayload(original: Record<string, unknown>, edited: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(original)) result[key] = !hostLocked(key) && key in edited ? edited[key] : original[key];
  return result;
}
