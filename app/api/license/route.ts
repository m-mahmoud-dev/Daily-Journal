import { billingResponse, licenseForCheckout, renewLicense, textFields } from "@/lib/billing";

/** Swaps a finished checkout, or an older licence, for a fresh licence. */
export async function POST(request: Request) {
  const { checkout, token } = await textFields(request, "checkout", "token");
  return billingResponse("token", () => (checkout ? licenseForCheckout(checkout) : renewLicense(token)));
}
