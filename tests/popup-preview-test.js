const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "popup.js"), "utf8");
const helpers = source.match(/function previewCandidates[\s\S]*?function loadPreviewWithFallbacks/);

if (!helpers) {
  throw new Error("Failed to locate popup preview helper functions.");
}

const context = { URL };
vm.runInNewContext(`${helpers[0].replace(/function loadPreviewWithFallbacks$/, "")}
this.previewCandidates = previewCandidates;
this.previewDisplayCandidates = previewDisplayCandidates;
this.ossPreviewResizeUrls = ossPreviewResizeUrls;`, context);

const studioUrl = "https://media.studionaeo.com/images/aa4f53e634d842c5a22a06ed86cbacec.jpg";
const studioPreviews = [
  "https://media.studionaeo.com/images/aa4f53e634d842c5a22a06ed86cbacec.jpg?x-oss-process=image/resize,w_1200",
  "https://media.studionaeo.com/images/aa4f53e634d842c5a22a06ed86cbacec.jpg?x-oss-process=image/resize,w_1600",
  "https://media.studionaeo.com/images/aa4f53e634d842c5a22a06ed86cbacec.jpg?x-oss-process=image/resize,w_2000"
];
const displayCandidates = context.previewDisplayCandidates({ url: studioUrl });
const downloadCandidates = context.previewCandidates({ url: studioUrl });

if (studioPreviews.some((url, index) => displayCandidates[index] !== url)) {
  throw new Error(`Studio Naeo preview should prefer the resized OSS candidate: ${displayCandidates.join(", ")}`);
}

if (displayCandidates[3] !== studioUrl) {
  throw new Error("Studio Naeo preview should still fall back to the original image URL.");
}

if (downloadCandidates[0] !== studioUrl || studioPreviews.some((url) => downloadCandidates.includes(url))) {
  throw new Error("Download candidates must keep the original image first and avoid preview-only resize URLs.");
}

const transformedUrl = `${studioUrl}?x-oss-process=image/resize,w_2000`;
const transformedDisplayCandidates = context.previewDisplayCandidates({ url: transformedUrl });

if (studioPreviews.some((url, index) => transformedDisplayCandidates[index] !== url)) {
  throw new Error("Existing OSS transforms should be normalized to the preview-safe width.");
}

const ordinaryUrl = "https://example.com/images/photo.jpg";
const ordinaryCandidates = context.previewDisplayCandidates({ url: ordinaryUrl });

if (ordinaryCandidates.length !== 1 || ordinaryCandidates[0] !== ordinaryUrl) {
  throw new Error("Non-OSS images should not receive OSS resize parameters.");
}

const primaryHelpers = source.match(/function isPrimaryImageCandidate[\s\S]*?function previewCandidates/);
if (!primaryHelpers) {
  throw new Error("Failed to locate popup primary image filter helpers.");
}

const filterContext = { URL };
vm.runInNewContext(`
const DEFAULT_MIN_SIZE = 300;
const MIN_PRIMARY_AREA = 90000;
const BLOCKED_EXTENSIONS = new Set(["svg", "ico", "html", "htm"]);
const SMALL_ASSET_HINTS = ["avatar", "badge", "button", "close", "code", "cursor", "favicon", "icon", "logo", "nav", "qrcode", "share", "sprite", "thumb"];
const SMALL_ALT_HINTS = ["导航栏", "广告", "（首页-", "首页-", "首页推荐", "首页轮播", "内容含视频", "用户头像", "主导航", "推荐素材", "相关推荐"];
${primaryHelpers[0].replace(/function previewCandidates$/, "")}
this.isPrimaryImageCandidate = isPrimaryImageCandidate;
`, filterContext);

const responsiveBehanceImage = {
  url: "https://mir-s3-cdn-cf.behance.net/project_modules/fs_webp/cc7600251632159.6a3b6db821542.jpg",
  source: "img",
  extension: "jpg",
  width: 1395,
  height: 1046,
  intrinsicWidth: 1395,
  intrinsicHeight: 1046,
  visibleWidth: 375,
  visibleHeight: 281,
  largeSourceHint: true
};

if (!filterContext.isPrimaryImageCandidate(responsiveBehanceImage)) {
  throw new Error("A large responsive Behance project image must not be rejected because one displayed edge is below 300px.");
}

const hiddenBehanceImage = {
  ...responsiveBehanceImage,
  width: 0,
  height: 0,
  intrinsicWidth: 0,
  intrinsicHeight: 0,
  visibleWidth: 0,
  visibleHeight: 0
};

if (!filterContext.isPrimaryImageCandidate(hiddenBehanceImage)) {
  throw new Error("A full-size Behance project URL must survive filtering before its lazy image enters the viewport.");
}

const recommendationCover = {
  url: "https://mir-s3-cdn-cf.behance.net/projects/max_808/example.jpg",
  pageUrl: "https://www.behance.net/gallery/252387807/FLEET18",
  source: "img",
  extension: "jpg",
  width: 808,
  height: 632,
  intrinsicWidth: 808,
  intrinsicHeight: 632,
  visibleWidth: 404,
  visibleHeight: 316
};

if (filterContext.isPrimaryImageCandidate(recommendationCover)) {
  throw new Error("Large Behance recommendation covers must be excluded from project pages.");
}

const behanceListingCover = {
  ...recommendationCover,
  pageUrl: "https://www.behance.net/search/projects?search=branding"
};

if (!filterContext.isPrimaryImageCandidate(behanceListingCover)) {
  throw new Error("Behance cover images should remain available on listing and search pages.");
}

console.log("Popup preview test passed.");
