const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "content-scan.js"), "utf8");
const fixtureUrl = new URL(`file://${path.join(__dirname, "scan-fixture.html")}`);

const pictureFallback = imageElement({
  tagName: "IMG",
  src: "./assets/fallback.jpg",
  alt: "picture 图",
  naturalWidth: 800,
  naturalHeight: 500,
  closest: (selector) => (
    selector === "picture"
      ? { querySelector: (query) => (query === "source[srcset], source[src]" ? { srcset: "./assets/picture.webp 1x, ./assets/picture@2x.webp 2x" } : null) }
      : null
  )
});

const elements = [
  imageElement({
    tagName: "IMG",
    src: "./assets/photo.jpg",
    srcset: "./assets/photo-small.jpg 480w, ./assets/photo-large.jpg 1200w",
    alt: "主图",
    naturalWidth: 1200,
    naturalHeight: 800
  }),
  imageElement({
    tagName: "IMG",
    src: "./assets/icon-small.png",
    alt: "icon",
    naturalWidth: 64,
    naturalHeight: 64,
    bounds: { width: 64, height: 64 }
  }),
  imageElement({
    tagName: "IMG",
    "data-src": "./assets/lazy.png",
    alt: "懒加载图",
    naturalWidth: 640,
    naturalHeight: 360
  }),
  imageElement({
    tagName: "IMG",
    src: "./assets/animated-scene.gif",
    alt: "正文动图",
    naturalWidth: 720,
    naturalHeight: 405
  }),
  imageElement({
    tagName: "IMG",
    src: "./assets/loading-spinner.gif",
    alt: "loading",
    naturalWidth: 48,
    naturalHeight: 48,
    bounds: { width: 48, height: 48 }
  }),
  element({
    tagName: "SOURCE",
    srcset: "./assets/picture.webp 1x, ./assets/picture@2x.webp 2x",
    closest: () => ({
      querySelector: () => pictureFallback
    })
  }),
  pictureFallback,
  imageElement({
    tagName: "IMG",
    src: "https://mir-s3-cdn-cf.behance.net/project_modules/disp_webp/abcdef123456789.6843322e.jpg?width=600",
    alt: "Behance 低清变体",
    naturalWidth: 600,
    naturalHeight: 420
  }),
  imageElement({
    tagName: "IMG",
    src: "https://mir-s3-cdn-cf.behance.net/project_modules/fs/abcdef123456789.6843322e.jpg?width=1400",
    alt: "Behance 高清变体",
    naturalWidth: 1400,
    naturalHeight: 980
  }),
  imageElement({
    tagName: "IMG",
    src: "https://mir-s3-cdn-cf.behance.net/project_modules/max_3840_webp/abcdef123456789.6843322e.jpg",
    alt: "Behance 中清变体",
    naturalWidth: 1200,
    naturalHeight: 840
  }),
  imageElement({
    tagName: "IMG",
    src: "https://mir-s3-cdn-cf.behance.net/project_modules/2800_webp/abcdef123456789.6843322e.jpg",
    alt: "Behance 另一高清变体",
    naturalWidth: 1200,
    naturalHeight: 840
  }),
  imageElement({
    tagName: "IMG",
    src: "https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/hidden251632159.6a3b6db821542.jpg",
    srcset: "https://mir-s3-cdn-cf.behance.net/project_modules/1400_webp/hidden251632159.6a3b6db821542.jpg 1.00x, https://mir-s3-cdn-cf.behance.net/project_modules/fs_webp/hidden251632159.6a3b6db821542.jpg 1.29x",
    currentSrc: "",
    alt: "Behance 未进入视口的作品图",
    naturalWidth: 0,
    naturalHeight: 0,
    bounds: { width: 0, height: 0 }
  }),
  element({
    tagName: "DIV",
    "aria-label": "背景图",
    bounds: { width: 320, height: 180 },
    style: "background-image: url('./assets/background.avif')"
  }),
  element({
    tagName: "META",
    property: "og:image",
    content: "/assets/social-card.webp"
  }),
  element({
    tagName: "META",
    property: "og:image:secure_url",
    content: "https://example.com/proxy/imageView2/2/w/1200/h/800/format/webp"
  }),
  element({
    tagName: "SCRIPT",
    textContent: JSON.stringify({ image: "https://example.com/json-ld-image.png" })
  }),
  imageElement({
    tagName: "IMG",
    src: "https://example.com/related-project-cover.jpg",
    alt: "Related project cover",
    naturalWidth: 808,
    naturalHeight: 632,
    bounds: { width: 404, height: 316 },
    closest: (selector) => selector.includes("[class*='related'") ? { className: "related-projects" } : null
  })
];

const document = {
  title: "图爪测试页面",
  baseURI: fixtureUrl.href,
  querySelectorAll(selector) {
    if (selector === "img, input[type='image']") return elements.filter((item) => item.tagName === "IMG");
    if (selector === "source[srcset], source[src]") return elements.filter((item) => item.tagName === "SOURCE");
    if (selector === "a[href], link[href], meta[property], meta[name]") return elements.filter((item) => item.tagName === "META");
    if (selector === "*") return elements.filter((item) => item.tagName !== "SCRIPT");
    if (selector === "script[type='application/ld+json']") return elements.filter((item) => item.tagName === "SCRIPT");
    return [];
  }
};

const context = {
  URL,
  document,
  location: { href: fixtureUrl.href },
  getComputedStyle(node) {
    return {
      backgroundImage: node.style || "none",
      borderImageSource: "none",
      listStyleImage: "none",
      cursor: "auto"
    };
  }
};

const result = vm.runInNewContext(source, context);
const urls = new Set(result.images.map((image) => image.url));
const expected = [
  "assets/photo-large.jpg",
  "assets/lazy.png",
  "assets/animated-scene.gif",
  "assets/picture@2x.webp",
  "https://mir-s3-cdn-cf.behance.net/project_modules/fs/abcdef123456789.6843322e.jpg?width=1400",
  "https://mir-s3-cdn-cf.behance.net/project_modules/fs_webp/hidden251632159.6a3b6db821542.jpg",
  "assets/background.avif",
  "/assets/social-card.webp",
  "https://example.com/proxy/imageView2/2/w/1200/h/800/format/webp",
  "https://example.com/json-ld-image.png"
];

for (const item of expected) {
  const expectedUrl = item.startsWith("https:") ? item : new URL(item, fixtureUrl).href;
  if (!urls.has(expectedUrl)) {
    throw new Error(`Missing expected image: ${expectedUrl}`);
  }
}

const unexpected = [
  "assets/photo.jpg",
  "assets/photo-small.jpg",
  "assets/icon-small.png",
  "assets/loading-spinner.gif",
  "assets/picture.webp",
  "assets/fallback.jpg",
  "https://example.com/related-project-cover.jpg"
];

for (const item of unexpected) {
  const unexpectedUrl = item.startsWith("https:") ? item : new URL(item, fixtureUrl).href;
  if (urls.has(unexpectedUrl)) {
    throw new Error(`Unexpected duplicate or small image: ${unexpectedUrl}`);
  }
}

const order = result.images.map((image) => image.url);
const orderedNeedles = [
  "photo-large.jpg",
  "lazy.png",
  "animated-scene.gif",
  "picture@2x.webp",
  "abcdef123456789.6843322e.jpg",
  "hidden251632159.6a3b6db821542.jpg",
  "background.avif",
  "social-card.webp",
  "imageView2/2/w/1200/h/800/format/webp",
  "json-ld-image.png"
];
let lastIndex = -1;
for (const needle of orderedNeedles) {
  const index = order.findIndex((url) => url.includes(needle));
  if (index === -1) throw new Error(`Missing ordered image: ${needle}`);
  if (index <= lastIndex) {
    throw new Error(`Images are not in page order: ${orderedNeedles.join(" -> ")}`);
  }
  lastIndex = index;
}

const transformedImage = result.images.find((image) => image.url === "https://example.com/proxy/imageView2/2/w/1200/h/800/format/webp");
if (transformedImage.extension !== "webp" || transformedImage.width !== 1200 || transformedImage.height !== 800) {
  throw new Error("Failed to infer transformed CDN image metadata.");
}

const gifImage = result.images.find((image) => image.url.endsWith("/assets/animated-scene.gif"));
if (!gifImage || gifImage.extension !== "gif" || gifImage.width !== 720 || gifImage.height !== 405) {
  throw new Error("Failed to keep the large in-page GIF image.");
}

const behanceVariants = result.images.filter((image) => image.url.includes("abcdef123456789.6843322e.jpg"));
if (behanceVariants.length !== 1 || !behanceVariants[0].url.includes("/fs/")) {
  throw new Error(`Failed to dedupe transformed Behance image variants: ${behanceVariants.map((image) => image.url).join(", ")}`);
}

const hiddenBehanceImage = result.images.find((image) => image.url.includes("hidden251632159.6a3b6db821542.jpg"));
if (!hiddenBehanceImage?.url.includes("/fs_webp/") || hiddenBehanceImage.largeSourceHint !== true) {
  throw new Error(`Failed to retain the full-size hidden Behance image: ${JSON.stringify(hiddenBehanceImage)}`);
}

console.log(`Smoke test passed: ${result.images.length} images detected.`);

function imageElement(attributes) {
  const node = element(attributes);
  node.currentSrc = Object.prototype.hasOwnProperty.call(attributes, "currentSrc") ? attributes.currentSrc : attributes.src || "";
  node.src = attributes.src || "";
  node.width = attributes.width || attributes.naturalWidth || 0;
  node.height = attributes.height || attributes.naturalHeight || 0;
  node.naturalWidth = attributes.naturalWidth || 0;
  node.naturalHeight = attributes.naturalHeight || 0;
  return node;
}

function element(attributes) {
  return {
    ...attributes,
    getAttribute(name) {
      return attributes[name] || "";
    },
    getBoundingClientRect() {
      return attributes.bounds || { width: attributes.width || 0, height: attributes.height || 0 };
    },
    closest: attributes.closest || (() => null)
  };
}
