const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "popup.js"), "utf8");
const helpers = source.match(/function normalizeUsageState[\s\S]*?async function openPricingPage/);

if (!helpers) {
  throw new Error("Failed to locate usage quota helper functions.");
}

const context = {};
vm.runInNewContext(`
const window = {
  TUZHUA_DEV_CONFIG: {
    unlimitedDownloads: false
  }
};
const FREE_DAILY_DOWNLOAD_LIMIT = 40;
${helpers[0].replace(/async function openPricingPage[\s\S]*$/, "")}
this.normalizeUsageState = normalizeUsageState;
this.usageDateKey = usageDateKey;
this.quotaForDownloadAttempt = quotaForDownloadAttempt;
this.hasUnlimitedDownloads = hasUnlimitedDownloads;
`, context);

const now = new Date();
const today = context.usageDateKey(now);
const yesterday = "2000-01-01";

const carried = context.normalizeUsageState({ day: today, downloaded: 12 }, now);
if (carried.downloaded !== 12) {
  throw new Error("Today's usage count should be preserved.");
}

const reset = context.normalizeUsageState({ day: yesterday, downloaded: 40 }, now);
if (reset.downloaded !== 0 || reset.day !== today) {
  throw new Error("Stale usage count should reset on a new local day.");
}

const allowed = context.quotaForDownloadAttempt(4, { day: today, downloaded: 36 });
if (allowed.blocked || allowed.remaining !== 4) {
  throw new Error("A batch within the remaining free quota should be allowed.");
}

const blocked = context.quotaForDownloadAttempt(5, { day: today, downloaded: 36 });
if (!blocked.blocked || blocked.remaining !== 4) {
  throw new Error("A batch larger than the remaining free quota should be blocked.");
}

const exhausted = context.quotaForDownloadAttempt(1, { day: today, downloaded: 40 });
if (!exhausted.blocked || exhausted.remaining !== 0) {
  throw new Error("Downloads should be blocked after the daily free quota is exhausted.");
}

if (context.hasUnlimitedDownloads()) {
  throw new Error("Store/default config must not enable unlimited downloads.");
}

const unlimitedContext = {};
vm.runInNewContext(`
const window = {
  TUZHUA_DEV_CONFIG: {
    unlimitedDownloads: true
  }
};
const FREE_DAILY_DOWNLOAD_LIMIT = 40;
${helpers[0].replace(/async function openPricingPage[\s\S]*$/, "")}
this.quotaForDownloadAttempt = quotaForDownloadAttempt;
this.hasUnlimitedDownloads = hasUnlimitedDownloads;
`, unlimitedContext);

const unlimited = unlimitedContext.quotaForDownloadAttempt(999, { day: today, downloaded: 40 });
if (!unlimited.unlimited || unlimited.blocked || unlimited.remaining !== Infinity) {
  throw new Error("Developer config should allow unlimited local downloads.");
}

console.log("Usage quota test passed.");
