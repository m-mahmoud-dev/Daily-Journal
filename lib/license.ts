import { decodeText, encodeText, fromBase64Url, toBase64Url } from "./bytes";

/**
 * A licence is a signed note that says "premium until this date". The browser checks it
 * offline, so the server needs no accounts and no user database.
 */
export interface License {
  /** Stripe subscription and customer. Missing on licences given away by hand. */
  sub?: string;
  cus?: string;
  /** Seconds since 1970. */
  iat: number;
  exp: number;
}

export const LEASE_DAYS = 35;
const ALGORITHM = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGNATURE = { name: "ECDSA", hash: "SHA-256" } as const;
const now = () => Math.floor(Date.now() / 1000);

export async function signLicense(privateJwk: JsonWebKey, ids: Pick<License, "sub" | "cus">, days = LEASE_DAYS) {
  const key = await crypto.subtle.importKey("jwk", privateJwk, ALGORITHM, false, ["sign"]);
  const iat = now();
  const body = encodeText(JSON.stringify({ ...ids, iat, exp: iat + days * 86400 } satisfies License));
  const signature = await crypto.subtle.sign(SIGNATURE, key, body);
  return `${toBase64Url(body)}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Null unless we signed it. Expiry is a separate question: see isCurrent. */
export async function readLicense(publicJwk: JsonWebKey, token: string): Promise<License | null> {
  try {
    const [body, signature, extra] = token.trim().split(".");
    if (!body || !signature || extra !== undefined) return null;
    const key = await crypto.subtle.importKey("jwk", publicJwk, ALGORITHM, false, ["verify"]);
    const bytes = fromBase64Url(body);
    if (!(await crypto.subtle.verify(SIGNATURE, key, fromBase64Url(signature), bytes))) return null;
    return JSON.parse(decodeText(bytes)) as License;
  } catch {
    return null;
  }
}

export const isCurrent = (l: License | null) => !!l && l.exp > now();
export const needsRefresh = (l: License) => !!l.sub && now() - l.iat > 86400;
