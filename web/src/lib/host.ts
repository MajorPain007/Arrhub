const locked = new Set([
  'bindAddress',
  'port',
  'sslPort',
  'enableSsl',
  'sslCertPath',
  'sslKeyPath',
  'sslCertPassword',
  'authenticationMethod',
  'authenticationRequired',
  'username',
  'password',
  'passwordConfirmation',
  'apiKey',
  'urlBase',
  'trustedNetworks',
  'allowedHosts',
  'updateScriptPath',
]);

export const hostLocked = (key: string): boolean => locked.has(key) || key.startsWith('oidc');

export function hostPayload(original: Record<string, unknown>, edited: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(original)) result[key] = !hostLocked(key) && key in edited ? edited[key] : original[key];
  return result;
}
