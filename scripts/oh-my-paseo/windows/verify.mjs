import { createHash, createPublicKey, verify } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";

const [, , installer, revision] = process.argv;
if (!/^[1-9][0-9]*$/.test(revision)) throw new Error("Invalid revision");
const { modulus } = JSON.parse(readFileSync(new URL("./update-key.json", import.meta.url), "utf8"));
const key = createPublicKey({
  format: "jwk",
  key: { kty: "RSA", n: Buffer.from(modulus, "base64").toString("base64url"), e: "AQAB" },
});
const hash = createHash("sha256");
for await (const chunk of createReadStream(installer)) hash.update(chunk);
const payload = Buffer.from("Oh My Paseo R" + revision + " " + hash.digest("hex"));
if (!verify("sha256", payload, key, readFileSync(installer + ".sig"))) {
  throw new Error("Invalid Windows setup signature");
}
