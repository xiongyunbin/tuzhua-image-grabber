const fs = require("node:fs");
const path = require("node:path");
const { webcrypto } = require("node:crypto");

const root = path.resolve(__dirname, "..");
const outputDirectory = path.join(root, "private");
const privateKeyPath = path.join(outputDirectory, "license-private.jwk");
const publicKeyPath = path.join(outputDirectory, "license-public.jwk");

async function main() {
  if (fs.existsSync(privateKeyPath) || fs.existsSync(publicKeyPath)) {
    throw new Error("License key files already exist. Move them manually before generating a replacement.");
  }

  const keyPair = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const privateKey = await webcrypto.subtle.exportKey("jwk", keyPair.privateKey);
  const publicKey = await webcrypto.subtle.exportKey("jwk", keyPair.publicKey);

  fs.mkdirSync(outputDirectory, { recursive: true, mode: 0o700 });
  fs.writeFileSync(privateKeyPath, `${JSON.stringify(privateKey, null, 2)}\n`, { mode: 0o600 });
  fs.writeFileSync(publicKeyPath, `${JSON.stringify(publicKey, null, 2)}\n`, { mode: 0o600 });

  console.log(publicKeyPath);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

