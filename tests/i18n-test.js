const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const manifest = readJson("manifest.json");
const localeMessages = {
  en: readJson("_locales/en/messages.json"),
  zh_CN: readJson("_locales/zh_CN/messages.json")
};

if (manifest.default_locale !== "en") throw new Error("English must be the fallback locale.");
if (manifest.name !== "__MSG_extension_name__" || manifest.description !== "__MSG_extension_description__") {
  throw new Error("Manifest name and description must use localized messages.");
}

const englishKeys = Object.keys(localeMessages.en).sort();
const chineseKeys = Object.keys(localeMessages.zh_CN).sort();
if (JSON.stringify(englishKeys) !== JSON.stringify(chineseKeys)) {
  throw new Error("English and Chinese locale files must contain the same keys.");
}

const uiSources = ["popup.html", "popup.js", "license.js"]
  .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
  .join("\n");
const referencedKeys = [
  ...uiSources.matchAll(/\bt\(["']([a-z0-9_]+)["']/g),
  ...uiSources.matchAll(/data-i18n(?:-[a-z-]+)?=["']([a-z0-9_]+)["']/g),
  ...uiSources.matchAll(/message\(["']([a-z0-9_]+)["']/g)
].map((match) => match[1]);

for (const key of new Set(referencedKeys)) {
  if (!localeMessages.en[key]) throw new Error(`Missing locale message: ${key}`);
}

const document = {
  documentElement: { lang: "", style: { setProperty() {} } },
  querySelectorAll() { return []; }
};
const saved = {};
const context = {
  chrome: {
    i18n: { getUILanguage: () => "en-US", getMessage: () => "" },
    runtime: { getURL: (file) => file },
    storage: {
      local: {
        get: async (key) => ({ [key]: saved[key] }),
        set: async (values) => Object.assign(saved, values)
      }
    }
  },
  document,
  navigator: { language: "en-US" },
  fetch: async (file) => ({ ok: true, json: async () => localeMessages[file.includes("zh_CN") ? "zh_CN" : "en"] })
};
vm.runInNewContext(fs.readFileSync(path.join(root, "i18n.js"), "utf8"), context);

(async () => {
  await context.TuzhuaI18n.init();
  if (context.TuzhuaI18n.t("scan_complete", { count: 4, filtered: 2 }) !== "Scan complete: 4 large images · 2 small images filtered") {
    throw new Error("English message interpolation failed.");
  }

  await context.TuzhuaI18n.setLocale("zh-CN");
  if (context.TuzhuaI18n.getLocale() !== "zh_CN" || saved["tuzhua-language"] !== "zh_CN") {
    throw new Error("Manual locale selection was not normalized and stored.");
  }
  if (!context.TuzhuaI18n.t("scan_button").includes("扫描")) throw new Error("Chinese messages did not load.");

  console.log("I18n test passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(root, relativePath), "utf8"));
}
