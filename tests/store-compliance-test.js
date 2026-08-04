const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const releaseSources = ["manifest.json", "popup.html", "popup.js", "i18n.js", "license.js", "background.js", "content-scan.js", "pricing.html", "privacy.html", "support.html", "_locales/en/messages.json", "_locales/zh_CN/messages.json"]
  .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
  .join("\n");

if (manifest.manifest_version !== 3) {
  throw new Error("Chrome Web Store release must use Manifest V3.");
}

const permissions = new Set(manifest.permissions || []);
for (const required of ["downloads", "sidePanel", "scripting", "storage", "declarativeNetRequestWithHostAccess"]) {
  if (!permissions.has(required)) throw new Error(`Missing required permission: ${required}`);
}

for (const unnecessary of ["activeTab", "tabs", "declarativeNetRequest"]) {
  if (permissions.has(unnecessary)) throw new Error(`Release requests redundant permission: ${unnecessary}`);
}

if (!Array.isArray(manifest.host_permissions) || manifest.host_permissions.join() !== "<all_urls>") {
  throw new Error("Host access must be declared once and documented for cross-origin image preview/download.");
}

const prohibitedClaims = [
  /AI\s*(?:自动|智能)/i,
  /测试(?:码|授权码)/,
  /TUZHUA-(?:PLUS|PRO|LIFETIME|TRIAL|SUPPORT)/
];

for (const pattern of prohibitedClaims) {
  if (pattern.test(releaseSources)) {
    throw new Error(`Store release contains an unshippable claim or demo commerce flow: ${pattern}`);
  }
}

for (const remoteCodePattern of [/eval\s*\(/, /new\s+Function\s*\(/, /<script[^>]+src=["']https?:/i]) {
  if (remoteCodePattern.test(releaseSources)) {
    throw new Error(`Store release appears to execute remote code: ${remoteCodePattern}`);
  }
}

for (const locale of ["en", "zh_CN"]) {
  const messages = JSON.parse(fs.readFileSync(path.join(root, `_locales/${locale}/messages.json`), "utf8"));
  if (String(messages.extension_description?.message || "").length > 132) {
    throw new Error(`${locale} manifest description exceeds Chrome Web Store's 132-character limit.`);
  }
}

console.log("Store compliance test passed.");
