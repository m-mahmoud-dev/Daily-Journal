import "server-only";
import { readLicense, signLicense } from "./license";

const APP = "daily-journal";

export function billingConfig() {
  const { STRIPE_SECRET_KEY, STRIPE_PRICE_ID, LICENSE_PRIVATE_KEY, APP_URL } = process.env;
  if (!STRIPE_SECRET_KEY || !STRIPE_PRICE_ID || !LICENSE_PRIVATE_KEY || !APP_URL) return null;
  return { secret: STRIPE_SECRET_KEY, price: STRIPE_PRICE_ID, appUrl: APP_URL.replace(/\/$/, "") };
}

const privateKey = () => JSON.parse(process.env.LICENSE_PRIVATE_KEY!) as JsonWebKey;

/** Only the public half ever leaves the server. */
export function licensePublicKey(): JsonWebKey | null {
  if (!process.env.LICENSE_PRIVATE_KEY) return null;
  const { kty, crv, x, y } = privateKey();
  return { kty, crv, x, y };
}

async function stripe<T>(path: string, form?: Record<string, string>): Promise<T | null> {
  const res = await fetch(`${process.env.STRIPE_API_BASE ?? "https://api.stripe.com"}/v1/${path}`, {
    method: form ? "POST" : "GET",
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
    body: form && new URLSearchParams(form),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Stripe answered ${res.status} for ${path.split("/")[0]}`);
  return (await res.json()) as T;
}

export async function startCheckout(): Promise<string> {
  const config = billingConfig()!;
  const session = await stripe<{ url: string }>("checkout/sessions", {
    mode: "subscription",
    "line_items[0][price]": config.price,
    "line_items[0][quantity]": "1",
    "subscription_data[metadata][app]": APP,
    success_url: `${config.appUrl}/?checkout={CHECKOUT_SESSION_ID}`,
    cancel_url: `${config.appUrl}/`,
  });
  if (!session) throw new Error("Stripe did not create a checkout");
  return session.url;
}

/** Null when the subscription is not, or is no longer, a paid one for this app. */
async function issue(sub: string): Promise<string | null> {
  const s = await stripe<{ status: string; customer: string; metadata?: Record<string, string> }>(
    `subscriptions/${encodeURIComponent(sub)}`,
  );
  // past_due: Stripe is still retrying the card, so do not cut anyone off yet.
  if (!s || s.metadata?.app !== APP || !["active", "trialing", "past_due"].includes(s.status)) return null;
  return signLicense(privateKey(), { sub, cus: s.customer });
}

export async function licenseForCheckout(sessionId: string): Promise<string | null> {
  if (!/^cs_\w+$/.test(sessionId)) return null;
  const session = await stripe<{ status: string; subscription: string | null }>(`checkout/sessions/${sessionId}`);
  return session?.status === "complete" && session.subscription ? issue(session.subscription) : null;
}

/** An expired licence can be renewed too: the signature shows who it belongs to. */
export async function renewLicense(token: string): Promise<string | null> {
  const license = await readLicense(licensePublicKey()!, token);
  return license?.sub ? issue(license.sub) : null;
}

export async function portalUrl(token: string): Promise<string | null> {
  const license = await readLicense(licensePublicKey()!, token);
  if (!license?.cus) return null;
  const session = await stripe<{ url: string }>("billing_portal/sessions", {
    customer: license.cus,
    return_url: `${billingConfig()!.appUrl}/`,
  });
  return session?.url ?? null;
}

/** Shared by the billing routes: 503 if not set up, 402 if nothing was paid, 502 if Stripe failed. */
export async function billingResponse(name: string, work: () => Promise<string | null>): Promise<Response> {
  if (!billingConfig()) return Response.json({ error: "Premium is not on sale yet." }, { status: 503 });
  try {
    const value = await work();
    if (!value) return Response.json({ error: "No active premium plan was found." }, { status: 402 });
    return Response.json({ [name]: value }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Billing request failed:", error instanceof Error ? error.message : error);
    return Response.json({ error: "The payment service did not answer. Try again in a minute." }, { status: 502 });
  }
}

/** Reads short text fields from a JSON body. Anything missing or odd comes back as "". */
export async function textFields<K extends string>(request: Request, ...names: K[]): Promise<Record<K, string>> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const read = (name: K) => {
    const value = body?.[name];
    return [name, typeof value === "string" && value.length < 2000 ? value : ""];
  };
  return Object.fromEntries(names.map(read)) as Record<K, string>;
}
