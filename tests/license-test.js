const { webcrypto } = require("node:crypto");
const license = require("../license.js");

function base64Url(value) {
  return Buffer.from(value).toString("base64url");
}

async function signedCode(payload, privateKey) {
  const payloadBytes = Buffer.from(JSON.stringify(payload));
  const signature = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    payloadBytes
  );
  return `TZA1.${base64Url(payloadBytes)}.${base64Url(signature)}`;
}

async function main() {
  const keyPair = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const publicJwk = await webcrypto.subtle.exportKey("jwk", keyPair.publicKey);
  const code = await signedCode({ v: 1, id: "test-code", plan: "monthly", days: 30 }, keyPair.privateKey);
  const payload = await license.verifyActivationCode(code, publicJwk);
  if (payload.plan !== "monthly" || payload.days !== 30) throw new Error("Signed payload was not verified.");

  const start = new Date("2026-07-10T00:00:00.000Z");
  const active = license.licenseStatus({ payload, activatedAt: start.toISOString() }, new Date("2026-07-20T00:00:00.000Z"));
  if (!active.active || !active.expiresAt) throw new Error("Monthly license should be active before day 30.");

  const expired = license.licenseStatus({ payload, activatedAt: start.toISOString() }, new Date("2026-08-10T00:00:00.000Z"));
  if (expired.active || expired.reason !== "expired") throw new Error("Monthly license should expire after 30 days.");

  const lifetime = license.licenseStatus({
    payload: { v: 1, id: "lifetime", plan: "lifetime", days: null },
    activatedAt: start.toISOString()
  }, new Date("2036-07-10T00:00:00.000Z"));
  if (!lifetime.active || !lifetime.lifetime) throw new Error("Lifetime license should remain active.");

  const tamperedParts = code.split(".");
  tamperedParts[2] = `${tamperedParts[2][0] === "A" ? "B" : "A"}${tamperedParts[2].slice(1)}`;
  await license.verifyActivationCode(tamperedParts.join("."), publicJwk)
    .then(() => { throw new Error("Tampered activation code should not verify."); })
    .catch((error) => {
      if (error.message === "Tampered activation code should not verify.") throw error;
    });

  console.log("License test passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
