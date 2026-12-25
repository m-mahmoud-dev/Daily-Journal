import { billingResponse, portalUrl, textFields } from "@/lib/billing";

export async function POST(request: Request) {
  const { token } = await textFields(request, "token");
  return billingResponse("url", () => portalUrl(token));
}
