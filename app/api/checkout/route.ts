import { billingResponse, startCheckout } from "@/lib/billing";

export const POST = () => billingResponse("url", startCheckout);
