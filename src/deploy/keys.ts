/**
 * Ed25519 signing keys. The private key never leaves the browser unless the user exports a backup.
 * Public key format shared with the plugin: raw 32 bytes, standard base64 (config.yml `signing-public-key`).
 */
import { get, set, del } from 'idb-keyval';
import { base64Encode, base64Decode, base64UrlDecode } from './hash';

const keyFor = (projectId: string) => `vex-studio:signing-key:${projectId}`;

export interface SigningKey {
  privateKey: CryptoKey;
  publicKeyBase64: string;
  /** JWK (contains both d and x) serialized for backup. */
  backupJson: string;
}

const subtle = () => globalThis.crypto.subtle;

export async function ed25519Supported(): Promise<boolean> {
  try {
    const kp = (await subtle().generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    return Boolean(kp.privateKey);
  } catch {
    return false;
  }
}

async function fromJwk(jwk: JsonWebKey): Promise<SigningKey> {
  if (!jwk.x || !jwk.d) throw new Error('Not an Ed25519 private key');
  const privateKey = await subtle().importKey('jwk', jwk, { name: 'Ed25519' }, true, ['sign']);
  const publicKeyBase64 = base64Encode(base64UrlDecode(jwk.x));
  return { privateKey, publicKeyBase64, backupJson: JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, d: jwk.d, vex: 'signing-key-v1' }) };
}

export async function generateSigningKey(): Promise<SigningKey> {
  const kp = (await subtle().generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = await subtle().exportKey('jwk', kp.privateKey);
  return fromJwk(jwk);
}

export async function importSigningKey(backupJson: string): Promise<SigningKey> {
  const jwk = JSON.parse(backupJson) as JsonWebKey;
  return fromJwk(jwk);
}

export async function storeSigningKey(projectId: string, key: SigningKey): Promise<void> {
  await set(keyFor(projectId), key.backupJson);
}

export async function loadSigningKey(projectId: string): Promise<SigningKey | null> {
  try {
    const json = await get<string>(keyFor(projectId));
    return json ? await importSigningKey(json) : null;
  } catch {
    return null;
  }
}

export async function deleteSigningKey(projectId: string): Promise<void> {
  await del(keyFor(projectId));
}

export async function importPublicKey(publicKeyBase64: string): Promise<CryptoKey> {
  return subtle().importKey('raw', base64Decode(publicKeyBase64) as unknown as ArrayBuffer, { name: 'Ed25519' }, true, ['verify']);
}
