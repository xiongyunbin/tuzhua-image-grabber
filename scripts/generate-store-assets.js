const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const assets = path.join(root, "store-listing", "assets");
const demoDir = path.join(assets, "demo");
const screenshotDir = path.join(assets, "screenshots");
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

fs.mkdirSync(demoDir, { recursive: true });
fs.mkdirSync(screenshotDir, { recursive: true });
fs.copyFileSync(path.join(root, "icons", "icon128.png"), path.join(assets, "store-icon-128.png"));

async function main() {
  const server = await startStaticServer();
  const browser = await chromium.launch({
    headless: true,
    executablePath: chromePath,
    args: ["--disable-gpu"]
  });
  try {
    await createDemoImages(browser);
    await createListingScreenshots(browser, server.origin);
    await createPromoImages(browser, server.origin);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      const pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
      const relative = pathname.replace(/^\/+/, "") || "store-listing/tools/screenshot-stage.html";
      const file = path.resolve(root, relative);
      if (!file.startsWith(`${root}${path.sep}`) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        response.writeHead(404).end("Not found");
        return;
      }
      const extension = path.extname(file).toLowerCase();
      const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png" };
      response.writeHead(200, { "Content-Type": types[extension] || "application/octet-stream", "Cache-Control": "no-store" });
      fs.createReadStream(file).pipe(response);
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.origin = `http://127.0.0.1:${address.port}`;
      resolve(server);
    });
  });
}

async function createDemoImages(browser) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1 });
  const palettes = [
    ["#103c33", "#1fd69a", "#f5cf55", "#f4f7f6"],
    ["#17324a", "#ff6f61", "#f4d35e", "#f7f5ef"],
    ["#242424", "#58c8df", "#ff87b2", "#f4f2ed"],
    ["#244b35", "#efe15b", "#e65f5c", "#e9f3ed"]
  ];

  for (let index = 0; index < palettes.length; index += 1) {
    const [dark, green, yellow, light] = palettes[index];
    await page.setContent(`<!doctype html><style>
      *{box-sizing:border-box}html,body{margin:0;width:900px;height:900px;overflow:hidden;background:${light}}
      .art{position:relative;width:900px;height:900px;overflow:hidden;background:${light}}
      .top{position:absolute;left:0;top:0;width:100%;height:16%;background:${dark}}
      .title{position:absolute;left:56px;top:44px;color:white;font:800 42px Arial;letter-spacing:0}
      .one{position:absolute;left:7%;top:25%;width:42%;height:52%;background:${green}}
      .two{position:absolute;right:7%;top:25%;width:36%;height:26%;background:${yellow}}
      .three{position:absolute;right:7%;bottom:11%;width:36%;height:31%;background:${dark}}
      .line{position:absolute;left:7%;bottom:6%;width:42%;height:2%;background:${dark}}
      .label{position:absolute;right:9%;top:29%;color:${dark};font:900 72px Arial;letter-spacing:0}
    </style><div class="art"><div class="top"></div><div class="title">FORM ${String(index + 1).padStart(2, "0")}</div><div class="one"></div><div class="two"></div><div class="three"></div><div class="line"></div><div class="label">${index + 1}</div></div>`);
    await page.locator(".art").screenshot({ path: path.join(demoDir, `demo-0${index + 1}.png`) });
  }
  await page.close();
}

async function createListingScreenshots(browser, origin) {
  const demoUrls = [1, 2, 3, 4].map((index) => `https://assets.example.test/form-study/demo-0${index}.png`);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await page.route("https://assets.example.test/**", async (route) => {
    const match = new URL(route.request().url()).pathname.match(/demo-(0[1-4])\.png$/);
    if (!match) {
      await route.abort();
      return;
    }
    await route.fulfill({
      path: path.join(demoDir, `demo-${match[1]}.png`),
      contentType: "image/png"
    });
  });
  await page.addInitScript(({ urls }) => {
    const records = urls.map((url, index) => ({
      id: `demo-${index + 1}`,
      identityKey: `demo-${index + 1}`,
      url,
      extension: "png",
      source: index === 3 ? "css" : "img",
      alt: ["品牌主视觉", "色彩系统", "版式延展", "图形语言"][index],
      width: 1800,
      height: 1800,
      visibleWidth: 720,
      visibleHeight: 720,
      documentOrder: index,
      sourceOrder: 1,
      pageUrl: "https://example.test/portfolio/brand-system",
      pageTitle: "FORM / STUDY Brand System"
    }));
    const values = {};
    window.showDirectoryPicker = async () => ({ name: "Design References" });
    window.chrome = {
      tabs: {
        query: async () => [{ id: 7, windowId: 1, url: "https://example.test/portfolio/brand-system", title: "FORM / STUDY Brand System" }],
        captureVisibleTab: async () => ""
      },
      scripting: {
        executeScript: async (options) => options.files
          ? [{ result: { title: "FORM / STUDY Brand System", href: "https://example.test/portfolio/brand-system", images: records } }]
          : [{ result: { ok: false } }]
      },
      runtime: {
        sendMessage: async (message) => {
          if (message.type === "DOWNLOAD_IMAGES") return { ok: true, started: message.images.length, failures: [] };
          if (message.type === "ENABLE_PREVIEW_REFERER") return { ok: true, enabled: true };
          return { ok: false };
        }
      },
      storage: {
        local: {
          get: (keys, callback) => callback(Object.fromEntries(keys.map((key) => [key, values[key]]))),
          set: (next) => Object.assign(values, next)
        }
      }
    };
  }, { urls: demoUrls });

  await page.goto(`${origin}/store-listing/tools/screenshot-stage.html`, { waitUntil: "networkidle" });
  let frame = page.frames().find((item) => item.url().endsWith("/popup.html"));
  if (!frame) throw new Error("Could not locate the popup preview frame.");
  await frame.waitForSelector(".image-card img", { timeout: 10000 });
  await frame.waitForFunction(() => Array.from(document.images).filter((img) => img.closest(".image-card")).every((img) => img.complete && img.naturalWidth), null, { timeout: 10000 });

  await frame.locator("#searchInput").evaluate((input) => {
    input.value = "色彩系统";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, "05-search-results.png") });

  await page.reload({ waitUntil: "networkidle" });
  frame = page.frames().find((item) => item.url().endsWith("/popup.html"));
  if (!frame) throw new Error("Could not locate the popup preview frame after reload.");
  await frame.waitForSelector(".image-card img", { timeout: 10000 });
  await frame.waitForFunction(() => Array.from(document.images).filter((img) => img.closest(".image-card")).every((img) => img.complete && img.naturalWidth), null, { timeout: 10000 });
  await frame.locator("#autoOrganizeInput").evaluate((input) => {
    input.checked = true;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.checked = false;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, "01-scan-and-preview.png") });

  const checks = frame.locator(".image-card .card-check input");
  await checks.nth(1).uncheck();
  await checks.nth(3).uncheck();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, "04-select-images.png") });

  await page.reload({ waitUntil: "networkidle" });
  frame = page.frames().find((item) => item.url().endsWith("/popup.html"));
  if (!frame) throw new Error("Could not locate the popup preview frame for filter capture.");
  await frame.waitForSelector(".image-card img", { timeout: 10000 });
  await frame.waitForFunction(() => Array.from(document.images).filter((img) => img.closest(".image-card")).every((img) => img.complete && img.naturalWidth), null, { timeout: 10000 });
  await frame.locator(".filter-panel").evaluate((element) => { element.open = true; });
  await frame.locator("#minWidthInput").evaluate((input) => {
    input.value = "800";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await frame.locator("#autoOrganizeInput").evaluate((input) => {
    input.checked = true;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.checked = false;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, "02-filter-large-images.png") });

  await page.reload({ waitUntil: "networkidle" });
  frame = page.frames().find((item) => item.url().endsWith("/popup.html"));
  if (!frame) throw new Error("Could not locate the popup preview frame for naming capture.");
  await frame.waitForSelector(".image-card img", { timeout: 10000 });
  await frame.waitForFunction(() => Array.from(document.images).filter((img) => img.closest(".image-card")).every((img) => img.complete && img.naturalWidth), null, { timeout: 10000 });
  await frame.locator(".filter-panel").evaluate((element) => { element.open = true; });
  await frame.locator("#minWidthInput").evaluate((input) => {
    input.value = "800";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await frame.locator("#autoOrganizeInput").evaluate((input) => {
    input.checked = true;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await frame.locator("#filenamePatternInput").evaluate((input) => {
    input.value = "{index}-{domain}-{width}x{height}";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotDir, "03-organize-and-name.png") });
  await page.close();
}

async function createPromoImages(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(`${origin}/store-listing/tools/promo-stage.html`, { waitUntil: "networkidle" });
  await page.locator("#small").screenshot({ path: path.join(assets, "promo-small-440x280.png") });
  await page.locator("#marquee").screenshot({ path: path.join(assets, "promo-marquee-1400x560.png") });
  await page.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
