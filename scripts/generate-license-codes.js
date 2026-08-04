const fs = require("node:fs");
const path = require("node:path");
const { randomBytes, webcrypto } = require("node:crypto");

const root = path.resolve(__dirname, "..");
const privateKeyPath = path.join(root, "private", "license-private.jwk");
const outputDirectory = path.join(root, "private", "license-batches");
const plans = {
  monthly: { days: 30 },
  annual: { days: 365 },
  lifetime: { days: null }
};

function base64Url(value) {
  return Buffer.from(value).toString("base64url");
}

async function main() {
  const plan = process.argv[2];
  const count = Number(process.argv[3]);
  if (!plans[plan] || !Number.isInteger(count) || count < 1 || count > 10000) {
    throw new Error("Usage: node scripts/generate-license-codes.js <monthly|annual|lifetime> <1-10000>");
  }
  if (!fs.existsSync(privateKeyPath)) {
    throw new Error("Missing private/license-private.jwk. Generate the key pair first.");
  }

  const privateJwk = JSON.parse(fs.readFileSync(privateKeyPath, "utf8"));
  const privateKey = await webcrypto.subtle.importKey(
    "jwk",
    privateJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const generatedAt = new Date().toISOString();
  const batchId = generatedAt.slice(0, 10);
  const rows = [];

  for (let index = 0; index < count; index += 1) {
    const payload = {
      v: 1,
      id: randomBytes(9).toString("base64url"),
      plan,
      days: plans[plan].days,
      batch: batchId
    };
    const payloadBytes = Buffer.from(JSON.stringify(payload));
    const signature = await webcrypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      privateKey,
      payloadBytes
    );
    rows.push(`TZA1.${base64Url(payloadBytes)}.${base64Url(signature)}`);
  }

  fs.mkdirSync(outputDirectory, { recursive: true, mode: 0o700 });
  const outputPath = path.join(outputDirectory, `${plan}-${batchId}-${count}.txt`);
  fs.writeFileSync(outputPath, `${rows.join("\n")}\n`, { mode: 0o600, flag: "wx" });
  console.log(outputPath);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

