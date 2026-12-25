import { App } from "@/components/App";
import { billingConfig, licensePublicKey } from "@/lib/billing";

// Billing settings are read when the page is served, so changing them needs no rebuild.
export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <App
      publicKey={licensePublicKey()}
      onSale={billingConfig() !== null}
      price={process.env.PREMIUM_PRICE_LABEL ?? ""}
    />
  );
}
