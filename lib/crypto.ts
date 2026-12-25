import { type Bytes, decodeText, encodeText, fromBase64Url, toBase64Url } from "./bytes";

/**
 * A random data key encrypts the entries. The passphrase only encrypts that data key,
 * so changing the passphrase does not mean rewriting every entry.
 */
export interface Vault {
  version: 1;
  salt: string;
  iterations: number;
  wrappedKey: Sealed;
}

export interface Sealed {
  iv: string;
  data: string;
}

export const ITERATIONS = 600_000;
export const MIN_PASSPHRASE = 10;
const KEY_LABEL = "vault-key";

export class WrongPassphraseError extends Error {
  constructor() {
    super("That passphrase does not open this journal.");
  }
}

const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));

async function passphraseKey(passphrase: string, salt: Bytes, iterations: number) {
  // NFKC: the same accented letter can be typed as different code points on different systems.
  const base = await crypto.subtle.importKey("raw", encodeText(passphrase.normalize("NFKC")), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function sealBytes(key: CryptoKey, bytes: Bytes, label: string): Promise<Sealed> {
  const iv = random(12);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encodeText(label) }, key, bytes);
  return { iv: toBase64Url(iv), data: toBase64Url(new Uint8Array(data)) };
}

async function openBytes(key: CryptoKey, sealed: Sealed, label: string): Promise<Bytes> {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64Url(sealed.iv), additionalData: encodeText(label) },
    key,
    fromBase64Url(sealed.data),
  );
  return new Uint8Array(plain);
}

/** `label` is authenticated with the text, so one record cannot be swapped for another. */
export const seal = async (key: CryptoKey, value: unknown, label: string) =>
  sealBytes(key, encodeText(JSON.stringify(value)), label);

export const open = async (key: CryptoKey, sealed: Sealed, label: string): Promise<unknown> =>
  JSON.parse(decodeText(await openBytes(key, sealed, label)));

const importDataKey = (raw: Bytes) =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

async function wrap(raw: Bytes, passphrase: string): Promise<Vault> {
  const salt = random(16);
  const kek = await passphraseKey(passphrase, salt, ITERATIONS);
  return {
    version: 1,
    salt: toBase64Url(salt),
    iterations: ITERATIONS,
    wrappedKey: await sealBytes(kek, raw, KEY_LABEL),
  };
}

async function unwrap(vault: Vault, passphrase: string): Promise<Bytes> {
  const kek = await passphraseKey(passphrase, fromBase64Url(vault.salt), vault.iterations);
  try {
    return await openBytes(kek, vault.wrappedKey, KEY_LABEL);
  } catch {
    throw new WrongPassphraseError();
  }
}

export async function createVault(passphrase: string): Promise<{ vault: Vault; key: CryptoKey }> {
  const raw = random(32);
  return { vault: await wrap(raw, passphrase), key: await importDataKey(raw) };
}

export async function unlockVault(vault: Vault, passphrase: string): Promise<CryptoKey> {
  return importDataKey(await unwrap(vault, passphrase));
}

export async function changePassphrase(vault: Vault, current: string, next: string): Promise<Vault> {
  return wrap(await unwrap(vault, current), next);
}
