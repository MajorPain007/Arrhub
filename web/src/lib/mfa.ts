import { ApiError, messageOf, request } from './api.ts';
import { t } from './i18n.ts';

export type SecondStep = { code: boolean; passkey: boolean; passkeyOrigin?: string };

export type Passkey = { id: string; name: string; created: string };

export type TwoFactor = { username: string; confirmed: boolean; code: boolean; passkeys: Passkey[]; passkeyOrigin?: string };

export type TotpSetup = { secret: string; qrPath: string; qrSize: number };

export const maxPasskeyName = 64;

export function passkeyProblem(origin: string | undefined, here: string, supported: boolean): string {
  if (!origin) return t('mfa.needsUrl');
  if (origin !== here) return t('mfa.otherAddress', { url: origin });
  return supported ? '' : t('mfa.noSupport');
}

export function passkeySupport(): boolean {
  return typeof PublicKeyCredential === 'function' && 'parseCreationOptionsFromJSON' in PublicKeyCredential;
}

export function groupSecret(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, '$1 ');
}

export function passkeyMessage(e: unknown): string {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError') return t('mfa.cancelled');
  if (name === 'InvalidStateError') return t('mfa.alreadyAdded');
  return messageOf(e);
}

export const needsConfirm = (e: unknown) => e instanceof ApiError && e.code === 'confirm_login';

export async function addPasskey(name: string): Promise<void> {
  const { publicKey } = await request<{ publicKey: PublicKeyCredentialCreationOptionsJSON }>('POST', '/api/auth/mfa/passkeys/start');
  const made = (await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(publicKey) })) as PublicKeyCredential;
  await request('POST', '/api/auth/mfa/passkeys', { name, credential: made.toJSON() });
}

export async function usePasskey(): Promise<void> {
  const { publicKey } = await request<{ publicKey: PublicKeyCredentialRequestOptionsJSON }>('POST', '/api/auth/login/passkey/start');
  const used = (await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(publicKey) })) as PublicKeyCredential;
  await request('POST', '/api/auth/login/passkey', used.toJSON());
}
