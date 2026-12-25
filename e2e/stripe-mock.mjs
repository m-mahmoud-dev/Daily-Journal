// Answers the few Stripe calls the app makes. Tests only.
import { createServer } from "node:http";

const APP = "http://localhost:3210";
let endingChecks = 0;

createServer((req, res) => {
  const send = (body, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const path = req.url.replace("/v1/", "");
  const sub = (status, app = "daily-journal") => send({ status, customer: "cus_1", metadata: { app } });
  if (req.url === "/health") return send({});
  if (req.headers.authorization !== "Bearer sk_test_fake") return send({}, 401);
  if (req.method === "POST" && path === "checkout/sessions") return send({ url: `${APP}/?checkout=cs_paid` });
  if (req.method === "POST" && path === "billing_portal/sessions") return send({ url: `${APP}/?portal` });
  if (path === "checkout/sessions/cs_open") return send({ status: "open", subscription: null });
  if (path.startsWith("checkout/sessions/cs_")) return send({ status: "complete", subscription: path.replace("checkout/sessions/cs_", "sub_") });
  if (path === "subscriptions/sub_paid") return sub("active");
  if (path === "subscriptions/sub_other") return sub("active", "another-app");
  // Active when bought, cancelled by the time it is checked again.
  if (path === "subscriptions/sub_ending") return sub(endingChecks++ ? "canceled" : "active");
  send({}, 404);
}).listen(3211);
