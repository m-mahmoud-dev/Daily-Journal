// node scripts/license.mjs keygen         prints a LICENSE_PRIVATE_KEY line for .env.local
// node scripts/license.mjs issue [days]   prints a premium licence, using the key in .env.local
import { existsSync } from "node:fs";

const [command, days = "365"] = process.argv.slice(2);
const algorithm = { name: "ECDSA", namedCurve: "P-256" };

if (command === "keygen") {
  const pair = await crypto.subtle.generateKey(algorithm, true, ["sign", "verify"]);
  const { kty, crv, x, y, d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
  console.log(`LICENSE_PRIVATE_KEY='${JSON.stringify({ kty, crv, x, y, d })}'`);
} else if (command === "issue" && Number(days) > 0) {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  if (!process.env.LICENSE_PRIVATE_KEY) {
    console.error("LICENSE_PRIVATE_KEY is not set. Run keygen first.");
    process.exit(1);
  }
  const key = await crypto.subtle.importKey("jwk", JSON.parse(process.env.LICENSE_PRIVATE_KEY), algorithm, false, ["sign"]);
  const iat = Math.floor(Date.now() / 1000);
  const body = Buffer.from(JSON.stringify({ iat, exp: iat + Number(days) * 86400 }));
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, body);
  console.log(`${body.toString("base64url")}.${Buffer.from(signature).toString("base64url")}`);
} else {
  console.error("Usage: node scripts/license.mjs keygen | issue [days]");
  process.exit(1);
}
