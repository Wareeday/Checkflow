import { randomBytes } from "node:crypto";
export function page(template, data) {
  const nonce = randomBytes(20).toString("hex");
  return template
    .replaceAll("CF_NONCE", nonce)
    .replace("CF_PAYLOAD", () =>
      JSON.stringify(data).replaceAll("<", "\\u003c"),
    );
}
