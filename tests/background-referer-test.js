const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "background.js"), "utf8");
const constants = source.slice(
  source.indexOf("const REFERER_RULE_START_ID"),
  source.indexOf("let previewRefererCleanupTimer")
);
const functions = source.slice(
  source.indexOf("function previewRefererRuleIds"),
  source.indexOf("function buildFilename")
);

if (!constants || !functions) {
  throw new Error("Failed to locate background referer helper functions.");
}

const context = {
  URL,
  chrome: { runtime: { id: "test-extension-id" } }
};
vm.runInNewContext(`${constants}
${functions}
this.buildRefererRules = buildRefererRules;
this.buildRefererFetchOptions = buildRefererFetchOptions;
this.previewRefererRuleIds = previewRefererRuleIds;`, context);

const pageUrl = "https://studionaeo.com/works/6387871c0f04a5000991bdf8";
const imageUrls = [
  "https://media.studionaeo.com/images/bd47d42422644eb2836c.jpg?x-oss-process=image/resize,w_1200",
  "https://media.studionaeo.com/images/b99696ae00b54c33928.jpg",
  "data:image/png;base64,abc"
];
const rules = context.buildRefererRules(imageUrls, pageUrl, 50000);

if (rules.length !== 1) {
  throw new Error(`Expected one referer rule for the Studio Naeo CDN, got ${rules.length}.`);
}

const [rule] = rules;
if (rule.id !== 50000 || rule.condition.requestDomains[0] !== "media.studionaeo.com") {
  throw new Error(`Referer rule should target the CDN domain: ${JSON.stringify(rule)}`);
}

if (rule.condition.initiatorDomains[0] !== "test-extension-id") {
  throw new Error(`Referer rule must only match extension-initiated requests: ${JSON.stringify(rule)}`);
}

if (source.includes("updateDynamicRules")) {
  throw new Error("Referer compatibility must use session rules instead of persistent dynamic rules.");
}

if (!source.includes("updateSessionRules")) {
  throw new Error("Referer compatibility should use session-scoped DNR rules.");
}

const header = rule.action.requestHeaders[0];
if (header.header !== "Referer" || header.operation !== "set" || header.value !== pageUrl) {
  throw new Error(`Referer rule should set the source page URL: ${JSON.stringify(header)}`);
}

const options = context.buildRefererFetchOptions(pageUrl);
if (options.referrer !== pageUrl || options.referrerPolicy !== "unsafe-url") {
  throw new Error(`Fetch options should carry the source page referrer: ${JSON.stringify(options)}`);
}

if (context.buildRefererRules(imageUrls, "chrome://extensions").length !== 0) {
  throw new Error("Non-http pages must not generate referer rules.");
}

if (context.previewRefererRuleIds().length !== 20) {
  throw new Error("Preview referer cleanup should cover the full host rule range.");
}

console.log("Background referer test passed.");
