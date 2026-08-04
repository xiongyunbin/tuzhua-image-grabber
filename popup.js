const state = {
  allImages: [],
  visibleImages: [],
  selectedIds: new Set(),
  pageTitle: "",
  pageUrl: "",
  tabId: 0,
  windowId: 0,
  previewCache: new Map(),
  capturePreviewCache: new Map(),
  captureQueue: Promise.resolve(),
  failedPreviewIds: new Set(),
  directoryHandle: null,
  directoryName: "",
  license: null
};

const DEFAULT_MIN_SIZE = 300;
const MIN_PRIMARY_AREA = 90000;
const FILENAME_MAX_LENGTH = 120;
const DIRECTORY_DB_NAME = "tuzhua-directory-store";
const DIRECTORY_STORE_NAME = "handles";
const DIRECTORY_HANDLE_KEY = "download-directory";
const BLOCKED_EXTENSIONS = new Set(["svg", "ico", "html", "htm"]);
const USAGE_STORAGE_KEY = "tuzhua-usage-v1";
const LICENSE_STORAGE_KEY = "tuzhua-license-v1";
const FREE_DAILY_DOWNLOAD_LIMIT = 40;
const FREE_DAILY_WARNING_COUNT = 30;
const PRICING_PAGE_PATH = "pricing.html";
const DEV_CONFIG = window.TUZHUA_DEV_CONFIG || {};
const t = (key, replacements) => window.TuzhuaI18n.t(key, replacements);
const SMALL_ASSET_HINTS = [
  "avatar",
  "badge",
  "button",
  "close",
  "code",
  "cursor",
  "favicon",
  "icon",
  "logo",
  "nav",
  "qrcode",
  "share",
  "sprite",
  "thumb"
];
const SMALL_ALT_HINTS = [
  "导航栏",
  "广告",
  "（首页-",
  "首页-",
  "首页推荐",
  "首页轮播",
  "内容含视频",
  "用户头像",
  "主导航",
  "推荐素材",
  "相关推荐"
];

const elements = {
  languageButton: document.querySelector("#languageButton"),
  scanButton: document.querySelector("#scanButton"),
  searchInput: document.querySelector("#searchInput"),
  minWidthInput: document.querySelector("#minWidthInput"),
  minHeightInput: document.querySelector("#minHeightInput"),
  typeSelect: document.querySelector("#typeSelect"),
  selectAllInput: document.querySelector("#selectAllInput"),
  chooseDirectoryButton: document.querySelector("#chooseDirectoryButton"),
  clearDirectoryButton: document.querySelector("#clearDirectoryButton"),
  directoryStatus: document.querySelector("#directoryStatus"),
  saveAsInput: document.querySelector("#saveAsInput"),
  autoOrganizeInput: document.querySelector("#autoOrganizeInput"),
  filenamePatternInput: document.querySelector("#filenamePatternInput"),
  downloadButton: document.querySelector("#downloadButton"),
  copyButton: document.querySelector("#copyButton"),
  exportButton: document.querySelector("#exportButton"),
  upgradeButton: document.querySelector("#upgradeButton"),
  activationButton: document.querySelector("#activationButton"),
  activationDialog: document.querySelector("#activationDialog"),
  activationForm: document.querySelector("#activationForm"),
  activationCodeInput: document.querySelector("#activationCodeInput"),
  activationError: document.querySelector("#activationError"),
  currentLicenseDetail: document.querySelector("#currentLicenseDetail"),
  closeActivationButton: document.querySelector("#closeActivationButton"),
  cancelActivationButton: document.querySelector("#cancelActivationButton"),
  submitActivationButton: document.querySelector("#submitActivationButton"),
  quotaTitle: document.querySelector("#quotaTitle"),
  quotaDetail: document.querySelector("#quotaDetail"),
  statusBox: document.querySelector("#statusBox"),
  totalCount: document.querySelector("#totalCount"),
  visibleCount: document.querySelector("#visibleCount"),
  selectedCount: document.querySelector("#selectedCount"),
  imageGrid: document.querySelector("#imageGrid"),
  template: document.querySelector("#imageCardTemplate")
};

initializeApp();

async function initializeApp() {
  await window.TuzhuaI18n.init();
  window.TuzhuaLicense?.setTranslator((key) => t(key));
  updateLanguageButton();
  restorePreferences();
  await restoreUsageState();
  await restoreLicenseState();
  bindEvents();
  updateQuotaStatus();
  updateDirectoryStatus();
  restoreDirectoryHandle();
  scanCurrentTab();
}

function bindEvents() {
  elements.languageButton.addEventListener("click", toggleLanguage);
  elements.scanButton.addEventListener("click", scanCurrentTab);
  elements.searchInput.addEventListener("input", render);
  elements.minWidthInput.addEventListener("input", () => {
    savePreferences();
    render();
  });
  elements.minHeightInput.addEventListener("input", () => {
    savePreferences();
    render();
  });
  elements.typeSelect.addEventListener("change", render);
  elements.chooseDirectoryButton.addEventListener("click", chooseDirectory);
  elements.clearDirectoryButton.addEventListener("click", clearDirectory);
  elements.saveAsInput.addEventListener("change", savePreferences);
  elements.autoOrganizeInput.addEventListener("change", () => {
    savePreferences();
    updateDirectoryStatus();
  });
  elements.filenamePatternInput.addEventListener("input", savePreferences);
  elements.selectAllInput.addEventListener("change", toggleSelectAllVisible);
  elements.downloadButton.addEventListener("click", downloadSelected);
  elements.copyButton.addEventListener("click", copySelectedUrls);
  elements.exportButton.addEventListener("click", exportSelectedJson);
  elements.upgradeButton.addEventListener("click", () => openPricingPage("manual"));
  elements.activationButton.addEventListener("click", showActivationDialog);
  elements.activationForm.addEventListener("submit", activateLicense);
  elements.closeActivationButton.addEventListener("click", closeActivationDialog);
  elements.cancelActivationButton.addEventListener("click", closeActivationDialog);
}

async function toggleLanguage() {
  const nextLocale = window.TuzhuaI18n.getLocale() === "zh_CN" ? "en" : "zh_CN";
  await window.TuzhuaI18n.setLocale(nextLocale);
  window.TuzhuaLicense?.setTranslator((key) => t(key));
  updateLanguageButton();
  populateTypes();
  updateQuotaStatus();
  updateDirectoryStatus();
  render();
  setStatus("", "");
}

function updateLanguageButton() {
  elements.languageButton.textContent = t("language_button");
  elements.languageButton.title = t("language_switch");
  elements.languageButton.setAttribute("aria-label", t("language_switch"));
}

async function scanCurrentTab() {
  setStatus(t("scanning"), "");
  elements.scanButton.disabled = true;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !isScannableUrl(tab.url)) {
      throw new Error(t("page_not_scannable"));
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      files: ["content-scan.js"]
    });

    const merged = mergeFrameResults(results);
    const primaryImages = merged.images.filter(isPrimaryImageCandidate);
    state.allImages = primaryImages;
    state.pageTitle = merged.title || tab.title || "Untitled page";
    state.pageUrl = merged.href || tab.url || "";
    state.tabId = tab.id;
    state.windowId = tab.windowId;
    state.selectedIds = new Set(state.allImages.map((image) => image.id));
    state.failedPreviewIds = new Set();
    state.capturePreviewCache = new Map();
    populateTypes();
    await enablePreviewRefererForImages(state.allImages, state.pageUrl);
    render();
    setStatus(t("scan_complete", { count: state.allImages.length, filtered: merged.images.length - primaryImages.length }), "success");
  } catch (error) {
    setStatus(error.message || t("scan_failed"), "error");
  } finally {
    elements.scanButton.disabled = false;
  }
}

function mergeFrameResults(results) {
  const byIdentity = new Map();
  let title = "";
  let href = "";

  results.forEach((result, frameIndex) => {
    const payload = result.result;
    if (!payload) return;
    title ||= payload.title;
    href ||= payload.href;
    (payload.images || []).forEach((image) => {
      const normalized = normalizeImageRecord(image, frameIndex);
      const previous = byIdentity.get(normalized.identityKey);
      if (!previous || imageScore(normalized) > imageScore(previous)) {
        byIdentity.set(normalized.identityKey, mergeImageOrder(previous, normalized));
      } else if (compareImageOrder(normalized, previous) < 0) {
        byIdentity.set(normalized.identityKey, mergeImageOrder(normalized, previous));
      }
    });
  });

  return {
    title,
    href,
    images: Array.from(byIdentity.values()).sort(compareImageOrder)
  };
}

function normalizeImageRecord(image, frameIndex = 0) {
  const identityKey = image.identityKey || imageIdentityKey(image.url);
  return {
    ...image,
    id: image.id || stableId(identityKey),
    identityKey,
    frameIndex,
    documentOrder: Number.isFinite(image.documentOrder) ? image.documentOrder : Number.MAX_SAFE_INTEGER,
    sourceOrder: Number.isFinite(image.sourceOrder) ? image.sourceOrder : 5
  };
}

function mergeImageOrder(orderSource, imageSource) {
  if (!orderSource) return imageSource;
  return {
    ...imageSource,
    frameIndex: Math.min(orderSource.frameIndex ?? 0, imageSource.frameIndex ?? 0),
    documentOrder: Math.min(orderSource.documentOrder ?? Number.MAX_SAFE_INTEGER, imageSource.documentOrder ?? Number.MAX_SAFE_INTEGER),
    sourceOrder: Math.min(orderSource.sourceOrder ?? 5, imageSource.sourceOrder ?? 5)
  };
}

function populateTypes() {
  const current = elements.typeSelect.value;
  const types = Array.from(new Set(state.allImages.map((image) => image.extension || "unknown"))).sort();
  elements.typeSelect.textContent = "";
  elements.typeSelect.append(new Option(t("all"), ""));
  types.forEach((type) => elements.typeSelect.append(new Option(type.toUpperCase(), type)));
  elements.typeSelect.value = types.includes(current) ? current : "";
}

function render() {
  const query = elements.searchInput.value.trim().toLowerCase();
  const minWidth = Number(elements.minWidthInput.value) || 0;
  const minHeight = Number(elements.minHeightInput.value) || 0;
  const type = elements.typeSelect.value;

  state.visibleImages = state.allImages.filter((image) => {
    if (state.failedPreviewIds.has(image.id)) return false;

    const width = image.width || image.visibleWidth || 0;
    const height = image.height || image.visibleHeight || 0;
    const matchesText = !query || [image.url, image.alt, image.source, image.pageTitle].join(" ").toLowerCase().includes(query);
    const matchesSize = hasKnownDimensions(image) ? width >= minWidth && height >= minHeight : true;
    const matchesType = !type || (image.extension || "unknown") === type;
    return matchesText && matchesSize && matchesType;
  });

  elements.imageGrid.textContent = "";
  if (!state.visibleImages.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    const title = document.createElement("strong");
    const hint = document.createElement("span");
    title.textContent = state.allImages.length ? t("no_matching_images") : t("ready_to_scan");
    hint.textContent = state.allImages.length ? t("relax_filters") : t("scan_hint");
    empty.append(title, hint);
    elements.imageGrid.append(empty);
  } else {
    const fragment = document.createDocumentFragment();
    state.visibleImages.forEach((image) => fragment.append(renderCard(image)));
    elements.imageGrid.append(fragment);
  }

  updateCounts();
}

function renderCard(image) {
  const card = elements.template.content.firstElementChild.cloneNode(true);
  const checkbox = card.querySelector("input[type='checkbox']");
  const link = card.querySelector(".thumb-link");
  const img = card.querySelector("img");
  const source = card.querySelector(".source");
  const dimensions = card.querySelector(".dimensions");
  const extension = card.querySelector(".extension");
  const urlLine = card.querySelector(".url-line");

  checkbox.checked = state.selectedIds.has(image.id);
  checkbox.addEventListener("change", () => {
    if (checkbox.checked) state.selectedIds.add(image.id);
    else state.selectedIds.delete(image.id);
    updateCounts();
  });

  link.href = image.url;
  img.alt = image.alt || t("image_preview_alt");
  loadPreviewWithFallbacks(img, link, image);

  source.textContent = image.source || "unknown";
  dimensions.textContent = dimensionsLabel(image);
  extension.textContent = (image.extension || "unknown").toUpperCase();
  urlLine.textContent = image.url;
  urlLine.title = image.url;

  return card;
}

function toggleSelectAllVisible() {
  const checked = elements.selectAllInput.checked;
  state.visibleImages.forEach((image) => {
    if (checked) state.selectedIds.add(image.id);
    else state.selectedIds.delete(image.id);
  });
  render();
}

async function downloadSelected() {
  const selectedBeforeDedupe = selectedImages();
  let selected = dedupeImages(selectedBeforeDedupe);
  if (!selected.length) return;

  if (selected.length !== selectedBeforeDedupe.length) {
    setStatus(t("dedupe_complete", { total: selectedBeforeDedupe.length, kept: selected.length }), "success");
  }

  const quotaGate = quotaForDownloadAttempt(selected.length);
  if (quotaGate.blocked) {
    const message = quotaGate.remaining > 0
      ? t("quota_selection_blocked", { remaining: quotaGate.remaining, selected: selected.length })
      : t("quota_exhausted_opening");
    setStatus(message, "error");
    await openPricingPage("daily_limit", selected.length);
    return;
  }

  elements.downloadButton.disabled = true;
  setStatus(t("preparing_save", { count: selected.length }), "");

  try {
    const downloadImages = imagesForDownload(selected);

    if (!elements.saveAsInput.checked && "showDirectoryPicker" in window) {
      if (!state.directoryHandle) {
        await chooseDirectory();
      }

      if (state.directoryHandle) {
        const result = await saveImagesToChosenDirectory(downloadImages);
        const failedText = result.failures.length ? t("failures_count", { count: result.failures.length }) : "";
        const usageText = await recordDownloadedImages(result.saved);
        setStatus(t("saved_to_folder", { count: result.saved, folder: directoryDisplayName(), failures: failedText, usage: usageText.trim() }), "success");
        return;
      }
    }

    const response = await chrome.runtime.sendMessage({
      type: "DOWNLOAD_IMAGES",
      folder: browserDownloadFolderName(),
      saveAs: elements.saveAsInput.checked,
      images: downloadImages
    });
    if (!response?.ok) throw new Error(t("download_task_failed"));
    const failedText = response.failures?.length ? t("failures_count", { count: response.failures.length }) : "";
    const saveText = elements.saveAsInput.checked ? t("browser_asks_locations") : t("saved_to_downloads", { folder: browserDownloadFolderName() });
    const usageText = await recordDownloadedImages(response.started || 0);
    setStatus(t("download_tasks_created", { count: response.started, failures: failedText, destination: saveText, usage: usageText.trim() }), "success");
  } catch (error) {
    setStatus(error.message || t("download_failed"), "error");
  } finally {
    updateCounts();
  }
}

async function copySelectedUrls() {
  const urls = selectedImages().map((image) => image.url).join("\n");
  if (!urls) return;
  await navigator.clipboard.writeText(urls);
  setStatus(t("urls_copied"), "success");
}

function exportSelectedJson() {
  const payload = {
    app: "图爪 Image Grabber",
    exportedAt: new Date().toISOString(),
    pageTitle: state.pageTitle,
    pageUrl: state.pageUrl,
    count: selectedImages().length,
    images: selectedImages()
  };
  downloadJson(payload, `${exportBaseName()}.json`);
}

function downloadJson(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

async function chooseDirectory() {
  if (!("showDirectoryPicker" in window)) {
    setStatus(t("directory_picker_unsupported"), "error");
    elements.saveAsInput.checked = true;
    savePreferences();
    return;
  }

  try {
    const handle = await window.showDirectoryPicker({
      id: "tuzhua-image-grabber",
      mode: "readwrite"
    });
    state.directoryHandle = handle;
    state.directoryName = handle.name || t("directory_selected_name");
    elements.saveAsInput.checked = false;
    savePreferences();
    await storeDirectoryHandle(handle);
    updateDirectoryStatus();
    setStatus(t("directory_selected", { name: state.directoryName }), "success");
  } catch (error) {
    if (error.name !== "AbortError") {
      setStatus(error.message || t("directory_selection_failed"), "error");
    }
  }
}

async function clearDirectory() {
  state.directoryHandle = null;
  state.directoryName = "";
  await deleteDirectoryHandle();
  updateDirectoryStatus();
  setStatus(t("directory_cleared"), "success");
}

async function saveImagesToChosenDirectory(images) {
  await ensureDirectoryPermission(state.directoryHandle);

  const targetDirectory = await getTargetDirectoryHandle();
  let saved = 0;
  const failures = [];

  for (let index = 0; index < images.length; index += 1) {
    const image = images[index];

    try {
      const downloaded = await fetchImageBlob(image);
      const normalized = await normalizeImageBlob(downloaded.blob);
      const filename = buildLocalFilename(image, index, normalized.type);
      await writeBlobToDirectory(targetDirectory, filename, normalized.blob);
      saved += 1;
    } catch (error) {
      failures.push({ url: image.url, reason: error.message });
    }
  }

  return { saved, failures };
}

async function ensureDirectoryPermission(handle) {
  if (!handle) throw new Error(t("directory_missing"));

  const options = { mode: "readwrite" };
  if ((await handle.queryPermission(options)) === "granted") return;
  if ((await handle.requestPermission(options)) === "granted") return;

  throw new Error(t("directory_permission_missing"));
}

async function getTargetDirectoryHandle() {
  let current = state.directoryHandle;
  const parts = folderPathParts();

  for (const part of parts) {
    current = await current.getDirectoryHandle(part, { create: true });
  }

  return current;
}

async function fetchImageBlob(image) {
  const candidates = previewCandidates(image);
  const failures = [];

  for (const url of candidates) {
    try {
      const response = await fetch(url, buildRefererFetchOptions(image.pageUrl));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const blob = await response.blob();
      if (!blob.type.toLowerCase().startsWith("image/")) {
        throw new Error(t("not_image_resource", { type: blob.type || "unknown" }));
      }

      return { blob, url };
    } catch (error) {
      failures.push(error.message);
    }
  }

  const proxied = await fetchPreviewDataUrl(candidates, image.pageUrl);
  if (proxied) return { blob: dataUrlToBlob(proxied), url: candidates[0] };

  throw new Error(failures[0] || t("image_fetch_failed"));
}

async function normalizeImageBlob(blob) {
  const type = blob.type.toLowerCase();

  if (type === "image/webp" || type === "image/avif") {
    const converted = await convertBlobToPng(blob);
    return { blob: converted, type: "image/png" };
  }

  return { blob, type: blob.type || "image/jpeg" };
}

async function convertBlobToPng(blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;

  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0);
  bitmap.close();

  return new Promise((resolve, reject) => {
    canvas.toBlob((converted) => {
      if (converted) resolve(converted);
      else reject(new Error(t("image_conversion_failed")));
    }, "image/png");
  });
}

async function writeBlobToDirectory(directoryHandle, filename, blob) {
  const uniqueName = await uniqueFilename(directoryHandle, filename);
  const fileHandle = await directoryHandle.getFileHandle(uniqueName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

async function uniqueFilename(directoryHandle, filename) {
  const match = filename.match(/^(.+?)(\.[^.]+)?$/);
  const base = match?.[1] || "image";
  const extension = match?.[2] || "";

  for (let index = 0; index < 1000; index += 1) {
    const nextName = index === 0 ? filename : `${base}-${index + 1}${extension}`;
    try {
      await directoryHandle.getFileHandle(nextName);
    } catch {
      return nextName;
    }
  }

  return `${base}-${Date.now()}${extension}`;
}

function buildLocalFilename(image, index, mime) {
  if (image.filename) {
    const extension = extensionFromMime(mime) || image.extension || "jpg";
    return ensureFilenameExtension(image.filename, extension);
  }

  const urlName = filenameFromUrl(image.url);
  const altName = sanitizePathPart(image.alt || image.source || "");
  const baseName = urlName.name || altName || `image-${String(index + 1).padStart(3, "0")}`;
  const extension = extensionFromMime(mime) || urlName.extension || image.extension || "jpg";
  const trimmedBase = sanitizePathPart(baseName).slice(0, FILENAME_MAX_LENGTH).replace(/\.+$/g, "") || `image-${index + 1}`;

  return `${trimmedBase}.${extension.replace(/^\./, "")}`;
}

function imagesForDownload(images) {
  return images.map((image, index) => ({
    ...image,
    filename: buildPatternFilename(image, index)
  }));
}

function buildPatternFilename(image, index) {
  const urlName = filenameFromUrl(image.url);
  const extension = urlName.extension || image.extension || "jpg";
  const template = String(elements.filenamePatternInput.value || "{index}-{title}-{width}x{height}");
  const width = image.width || image.visibleWidth || 0;
  const height = image.height || image.visibleHeight || 0;
  const replacements = {
    index: String(index + 1).padStart(3, "0"),
    title: image.alt || state.pageTitle || "image",
    domain: domainFromUrl(image.pageUrl || state.pageUrl || image.url),
    width: String(width || ""),
    height: String(height || ""),
    type: image.extension || extension
  };

  const base = template.replace(/\{(index|title|domain|width|height|type)\}/g, (_, key) => replacements[key] || "");
  return ensureFilenameExtension(sanitizePathPart(base) || `image-${index + 1}`, extension);
}

function ensureFilenameExtension(filename, extension) {
  const cleanExtension = String(extension || "jpg").replace(/^\./, "").toLowerCase();
  const cleanName = sanitizePathPart(filename).replace(/\.+$/g, "") || "image";
  if (new RegExp(`\\.${cleanExtension}$`, "i").test(cleanName)) return cleanName;
  return `${cleanName}.${cleanExtension}`;
}

function filenameFromUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const lastPart = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() || "");
    const cleanPart = sanitizePathPart(lastPart.split("?")[0].split("#")[0]);
    const match = cleanPart.match(/^(.+?)\.([a-z0-9]{2,5})$/i);
    if (match) return { name: match[1], extension: match[2].toLowerCase() };
    return { name: cleanPart, extension: "" };
  } catch {
    return { name: "", extension: "" };
  }
}

function updateCounts() {
  const selectedVisibleCount = state.visibleImages.filter((image) => state.selectedIds.has(image.id)).length;
  const selectedCount = selectedImages().length;

  elements.totalCount.textContent = state.allImages.length;
  elements.visibleCount.textContent = state.visibleImages.length;
  elements.selectedCount.textContent = selectedCount;
  elements.selectAllInput.checked = Boolean(state.visibleImages.length && selectedVisibleCount === state.visibleImages.length);
  elements.selectAllInput.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < state.visibleImages.length;
  elements.downloadButton.disabled = selectedCount === 0;
  elements.copyButton.disabled = selectedCount === 0;
  elements.exportButton.disabled = selectedCount === 0;
}

async function restoreUsageState() {
  const stored = await chrome.storage.local.get(USAGE_STORAGE_KEY).catch(() => ({}));
  state.usage = normalizeUsageState(stored[USAGE_STORAGE_KEY]);
  await saveUsageState();
}

function normalizeUsageState(value, now = new Date()) {
  const today = usageDateKey(now);
  const stored = value && typeof value === "object" ? value : {};
  return {
    day: today,
    downloaded: stored.day === today ? Math.max(0, Number(stored.downloaded) || 0) : 0
  };
}

function usageDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function hasUnlimitedDownloads() {
  const config = typeof DEV_CONFIG !== "undefined"
    ? DEV_CONFIG
    : (typeof window !== "undefined" ? window.TUZHUA_DEV_CONFIG : {});
  if (config?.unlimitedDownloads === true) return true;
  const license = typeof state !== "undefined" ? state.license : null;
  return Boolean(license && typeof window !== "undefined" && window.TuzhuaLicense?.licenseStatus(license).active);
}

async function saveUsageState() {
  if (!state.usage) return;
  await chrome.storage.local.set({ [USAGE_STORAGE_KEY]: state.usage }).catch(() => {});
}

function quotaForDownloadAttempt(imageCount, usage = state.usage) {
  const requested = Math.max(0, Number(imageCount) || 0);

  if (typeof hasUnlimitedDownloads === "function" && hasUnlimitedDownloads()) {
    return {
      limit: Infinity,
      used: 0,
      remaining: Infinity,
      requested,
      blocked: false,
      unlimited: true
    };
  }

  const normalized = normalizeUsageState(usage);
  const used = Math.min(FREE_DAILY_DOWNLOAD_LIMIT, normalized.downloaded);
  const remaining = Math.max(0, FREE_DAILY_DOWNLOAD_LIMIT - used);

  return {
    limit: FREE_DAILY_DOWNLOAD_LIMIT,
    used,
    remaining,
    requested,
    blocked: requested > remaining,
    unlimited: false
  };
}

async function recordDownloadedImages(count) {
  const downloadedCount = Math.max(0, Number(count) || 0);
  if (!downloadedCount) return "";

  if (hasUnlimitedDownloads()) {
    updateQuotaStatus();
    return DEV_CONFIG.unlimitedDownloads ? t("developer_usage") : t("member_usage");
  }

  const before = normalizeUsageState(state.usage);
  const beforeDownloaded = before.downloaded;
  state.usage = {
    day: before.day,
    downloaded: beforeDownloaded + downloadedCount
  };
  await saveUsageState();
  updateQuotaStatus();

  const used = Math.min(FREE_DAILY_DOWNLOAD_LIMIT, state.usage.downloaded);
  const remaining = Math.max(0, FREE_DAILY_DOWNLOAD_LIMIT - used);

  if (beforeDownloaded < FREE_DAILY_DOWNLOAD_LIMIT && state.usage.downloaded >= FREE_DAILY_DOWNLOAD_LIMIT) {
    await openPricingPage("limit_reached", downloadedCount);
    return t("quota_reached_opened");
  }

  if (beforeDownloaded < FREE_DAILY_WARNING_COUNT && state.usage.downloaded >= FREE_DAILY_WARNING_COUNT) {
    return t("quota_warning_usage", { used, limit: FREE_DAILY_DOWNLOAD_LIMIT });
  }

  return t("quota_remaining_usage", { remaining });
}

function updateQuotaStatus() {
  if (!elements.quotaTitle || !elements.quotaDetail) return;

  const gate = quotaForDownloadAttempt(0);
  if (gate.unlimited) {
    if (DEV_CONFIG.unlimitedDownloads) {
      elements.quotaTitle.textContent = t("developer_plan");
      elements.quotaDetail.textContent = t("developer_plan_detail");
    } else {
      const status = currentLicenseStatus();
      elements.quotaTitle.textContent = status.planLabel;
      elements.quotaDetail.textContent = status.lifetime
        ? t("lifetime_active")
        : t("valid_until", { date: formatLicenseDate(status.expiresAt) });
      elements.activationButton.textContent = t("activated");
    }
    return;
  }

  elements.quotaTitle.textContent = t("free_plan");
  elements.quotaDetail.textContent = t("quota_status", { used: gate.used, limit: gate.limit, remaining: gate.remaining });
  elements.activationButton.textContent = t("activate");

  if (gate.remaining <= 0) {
    elements.quotaDetail.textContent = t("quota_used_up");
  } else if (gate.used >= FREE_DAILY_WARNING_COUNT) {
    elements.quotaDetail.textContent = t("quota_near_limit", { used: gate.used, limit: gate.limit });
  }
}

async function restoreLicenseState() {
  const stored = await chrome.storage.local.get(LICENSE_STORAGE_KEY).catch(() => ({}));
  const record = stored[LICENSE_STORAGE_KEY];
  if (!record?.code || !record?.activatedAt) return;

  try {
    const payload = await window.TuzhuaLicense.verifyActivationCode(record.code);
    state.license = { code: record.code, activatedAt: record.activatedAt, payload };
  } catch {
    state.license = null;
    await chrome.storage.local.remove(LICENSE_STORAGE_KEY).catch(() => {});
  }
}

function currentLicenseStatus() {
  return window.TuzhuaLicense?.licenseStatus(state.license) || { active: false };
}

function showActivationDialog() {
  const status = currentLicenseStatus();
  elements.activationCodeInput.value = "";
  elements.activationError.hidden = true;
  elements.currentLicenseDetail.textContent = status.active
    ? status.lifetime
      ? t("license_active_lifetime", { plan: status.planLabel })
      : t("license_active_until", { plan: status.planLabel, date: formatLicenseDate(status.expiresAt) })
    : t("activation_prompt");
  elements.activationDialog.showModal();
  elements.activationCodeInput.focus();
}

function closeActivationDialog() {
  elements.activationDialog.close();
}

async function activateLicense(event) {
  event.preventDefault();
  elements.activationError.hidden = true;
  elements.submitActivationButton.disabled = true;

  try {
    const record = await window.TuzhuaLicense.createLicenseRecord(elements.activationCodeInput.value);
    await chrome.storage.local.set({ [LICENSE_STORAGE_KEY]: record });
    state.license = record;
    updateQuotaStatus();
    closeActivationDialog();
    setStatus(t("activation_success", { plan: currentLicenseStatus().planLabel }), "success");
  } catch (error) {
    elements.activationError.textContent = error.message || t("activation_failed");
    elements.activationError.hidden = false;
  } finally {
    elements.submitActivationButton.disabled = false;
  }
}

function formatLicenseDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return t("unknown_date");
  const locale = window.TuzhuaI18n.getLocale() === "zh_CN" ? "zh-CN" : "en-US";
  return new Intl.DateTimeFormat(locale, { year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

async function openPricingPage(reason = "manual", requested = 0) {
  const url = new URL(chrome.runtime.getURL(PRICING_PAGE_PATH));
  url.searchParams.set("reason", reason);
  url.searchParams.set("lang", window.TuzhuaI18n.getPricingLanguage());
  if (requested) url.searchParams.set("requested", String(requested));

  try {
    await chrome.tabs.create({ url: url.href });
  } catch {
    window.open(url.href, "_blank", "noopener");
  }
}

function selectedImages() {
  return state.visibleImages.filter((image) => state.selectedIds.has(image.id));
}

function dedupeImages(images) {
  const byKey = new Map();
  images.forEach((image) => {
    const key = image.identityKey || imageIdentityKey(image.url);
    const previous = byKey.get(key);
    if (!previous || imageScore(image) > imageScore(previous)) byKey.set(key, mergeImageOrder(previous, image));
    else if (compareImageOrder(image, previous) < 0) byKey.set(key, mergeImageOrder(image, previous));
  });
  return Array.from(byKey.values()).sort(compareImageOrder);
}

function imageIdentityKey(rawUrl) {
  const value = String(rawUrl || "");
  if (value.startsWith("data:image/")) return value.slice(0, 200);
  if (value.startsWith("blob:")) return value;

  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const transformDirPattern = host.includes("behance.net")
      ? /\/(?:(?:fs|disp|source)(?:_webp)?|(?:max|min)_\d+(?:_webp)?|\d{3,5}(?:_webp|_opt_\d+)?)(?=\/)/gi
      : /\/(?:fs|disp|max_\d+|min_\d+)(?=\/)/gi;
    const path = decodeUrlText(url.pathname)
      .replace(transformDirPattern, "/")
      .replace(/\/(?:thumb|thumbnail|small|medium|large|original|preview)(?=\/)/gi, "/")
      .replace(/([_-])(?:thumb|thumbnail|small|medium|large|original|preview|full|mini|tiny)(?=\.)/gi, "")
      .replace(/([_-])(?:\d{2,5}x\d{2,5}|w\d{2,5}|h\d{2,5})(?=\.)/gi, "")
      .replace(/\/{2,}/g, "/")
      .toLowerCase();
    const filename = path.split("/").filter(Boolean).pop() || path;
    const stablePath = isTransformOnlyPath(path) && filename ? filename : path;
    const params = stableSearchParams(url);
    return `${host}${stablePath}${params}`;
  } catch {
    return value.split("#")[0].split("?")[0].toLowerCase();
  }
}

function stableSearchParams(url) {
  const stable = [];
  url.searchParams.forEach((value, key) => {
    if (/^(id|photo|image|img|src|url|filename|name)$/i.test(key) && !looksLikeTransformValue(value)) {
      stable.push(`${key.toLowerCase()}=${decodeUrlText(value).toLowerCase()}`);
    }
  });
  return stable.length ? `?${stable.sort().join("&")}` : "";
}

function looksLikeTransformValue(value) {
  return /(?:^|[/?&_-])(?:w|width|h|height|format|quality|q|fit|crop|resize|size|dpr|auto|blur)[=/_-]/i.test(String(value || ""));
}

function isTransformOnlyPath(path) {
  return /\/(?:imageView2|imageMogr2|resize|crop|quality|format|style)\//i.test(path);
}

function decodeUrlText(value) {
  let decoded = String(value || "");
  for (let index = 0; index < 2; index += 1) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      break;
    }
  }
  return decoded.replace(/\\\//g, "/");
}

function stableId(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) - hash + value.charCodeAt(index)) | 0;
  }
  return `img-${Math.abs(hash)}`;
}

function setStatus(message, tone) {
  elements.statusBox.hidden = !message;
  elements.statusBox.textContent = message;
  elements.statusBox.className = `status ${tone || ""}`.trim();
}

function dimensionsLabel(image) {
  const width = image.width || image.visibleWidth || 0;
  const height = image.height || image.visibleHeight || 0;
  return width && height ? `${width}×${height}` : "size ?";
}

function imageScore(image) {
  const width = image.width || image.visibleWidth || 0;
  const height = image.height || image.visibleHeight || 0;
  const visibleWidth = image.visibleWidth || 0;
  const visibleHeight = image.visibleHeight || 0;
  const visibleArea = visibleWidth * visibleHeight;
  const sourceWeight = image.source === "img" ? 1000000 : image.source === "css" ? 900000 : 0;
  const hiddenPenalty = width && height && !visibleArea && ["img", "css"].includes(image.source) ? 900000 : 0;
  return sourceWeight + width * height + visibleArea * 3 - hiddenPenalty;
}

function compareImageOrder(a, b) {
  return (a.frameIndex ?? 0) - (b.frameIndex ?? 0) ||
    (a.documentOrder ?? Number.MAX_SAFE_INTEGER) - (b.documentOrder ?? Number.MAX_SAFE_INTEGER) ||
    (a.sourceOrder ?? 5) - (b.sourceOrder ?? 5) ||
    imageScore(b) - imageScore(a);
}

function isPrimaryImageCandidate(image) {
  const width = image.width || image.visibleWidth || 0;
  const height = image.height || image.visibleHeight || 0;
  const visibleWidth = image.visibleWidth || 0;
  const visibleHeight = image.visibleHeight || 0;
  const area = width * height;
  const visibleArea = visibleWidth * visibleHeight;
  const extension = String(image.extension || "").toLowerCase();
  const url = String(image.url || "").toLowerCase();
  const alt = String(image.alt || "");
  const largeSourceHint = Boolean(image.largeSourceHint || isLikelyLargeSourceUrl(url));

  if (!image.url || image.url.startsWith("data:image/") || image.url.startsWith("blob:")) return false;
  if (BLOCKED_EXTENSIONS.has(extension)) return false;
  if (isBehanceRecommendationCover(image)) return false;
  if (!width && !height && ["img", "source", "css"].includes(image.source) && !largeSourceHint) return false;
  if (["img", "source", "css"].includes(image.source) && width && height && !visibleWidth && !visibleHeight && !largeSourceHint) return false;

  const intrinsicWidth = Number(image.intrinsicWidth) || 0;
  const intrinsicHeight = Number(image.intrinsicHeight) || 0;
  if (intrinsicWidth && intrinsicHeight && (
    intrinsicWidth < DEFAULT_MIN_SIZE ||
    intrinsicHeight < DEFAULT_MIN_SIZE ||
    intrinsicWidth * intrinsicHeight < MIN_PRIMARY_AREA
  )) {
    return false;
  }

  if (!intrinsicWidth && !intrinsicHeight && width && height && !largeSourceHint) {
    if (width < DEFAULT_MIN_SIZE || height < DEFAULT_MIN_SIZE || area < MIN_PRIMARY_AREA) return false;
  }

  if (!largeSourceHint && (visibleWidth || visibleHeight)) {
    if (Math.max(visibleWidth, visibleHeight) < DEFAULT_MIN_SIZE || visibleArea < MIN_PRIMARY_AREA) return false;
  }
  if (!width && !height && ["link", "a", "source", "css", "json-ld"].includes(image.source)) return false;
  if (!width && !height && isLikelySmallPageAsset(image, url, alt)) return false;
  if (isLikelySmallPageAsset(image, url, alt)) return false;

  return true;
}

function isBehanceRecommendationCover(image) {
  try {
    const pageUrl = new URL(image.pageUrl || "");
    const imageUrl = new URL(image.url || "");
    const isBehanceProjectPage = /(^|\.)behance\.net$/i.test(pageUrl.hostname) && /^\/gallery\//i.test(pageUrl.pathname);
    const isBehanceCdn = /(^|\.)behance\.net$/i.test(imageUrl.hostname);
    return isBehanceProjectPage && isBehanceCdn && /^\/projects\//i.test(imageUrl.pathname);
  } catch {
    return false;
  }
}

function isLikelyLargeSourceUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (!url.hostname.toLowerCase().includes("behance.net") || !/\/project_modules\//i.test(url.pathname)) return false;
    if (/\/project_modules\/(?:source|fs)(?:_webp)?\//i.test(url.pathname)) return true;
    if (/\/project_modules\/hd(?:_webp)?\//i.test(url.pathname)) return true;

    const widthMatch = url.pathname.match(/\/project_modules\/(?:max_)?(\d{3,5})(?:_webp|_opt_\d+)?\//i);
    return (Number(widthMatch?.[1]) || 0) >= 1200;
  } catch {
    return false;
  }
}

function isLikelySmallPageAsset(image, url, alt) {
  const width = image.width || image.visibleWidth || 0;
  const height = image.height || image.visibleHeight || 0;
  const visibleWidth = image.visibleWidth || 0;
  const visibleHeight = image.visibleHeight || 0;
  const area = width * height;
  const visibleArea = visibleWidth * visibleHeight;
  const hasLargeFootprint = width >= DEFAULT_MIN_SIZE && height >= DEFAULT_MIN_SIZE && area >= MIN_PRIMARY_AREA;
  const hasLargeVisibleFootprint = visibleWidth >= DEFAULT_MIN_SIZE && visibleHeight >= DEFAULT_MIN_SIZE && visibleArea >= MIN_PRIMARY_AREA;

  if (hasLargeFootprint || hasLargeVisibleFootprint) return false;
  if (SMALL_ASSET_HINTS.some((hint) => url.includes(hint))) return true;
  if (SMALL_ALT_HINTS.some((hint) => alt.includes(hint))) return true;

  return false;
}

function previewCandidates(image) {
  const candidates = [image.url];
  const cleaned = stripImageTransformParams(image.url);
  if (cleaned !== image.url) candidates.push(cleaned);
  const larger = preferLargerVariant(image.url);
  if (larger !== image.url && larger !== cleaned) candidates.push(larger);
  return Array.from(new Set(candidates));
}

function previewDisplayCandidates(image) {
  const candidates = [];
  candidates.push(...ossPreviewResizeUrls(image.url));
  candidates.push(...previewCandidates(image));
  return Array.from(new Set(candidates));
}

function ossPreviewResizeUrls(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase();
    const hasOssTransform = url.searchParams.has("x-oss-process");
    const isLikelyOssImage =
      host.includes(".aliyuncs.com") ||
      host.includes(".aliyuncs.com.cn") ||
      host === "media.studionaeo.com";

    if (!hasOssTransform && !isLikelyOssImage) return [];
    if (!/\.(?:avif|gif|jpe?g|png|webp)(?:$|[?#])/i.test(url.pathname)) return [];

    url.searchParams.delete("x-oss-process");
    const separator = url.search ? "&" : "?";
    return [1200, 1600, 2000].map((width) => `${url.href}${separator}x-oss-process=image/resize,w_${width}`);
  } catch {
    return [];
  }
}

function stripImageTransformParams(rawUrl) {
  try {
    const url = new URL(rawUrl);
    ["x-oss-process", "imageMogr2", "imageView2", "imageView"].forEach((key) => url.searchParams.delete(key));
    return url.href;
  } catch {
    return rawUrl;
  }
}

function preferLargerVariant(rawUrl) {
  return rawUrl
    .replace(/style\/(?:pc_)?(?:\d+)_?(?:jpg|jpeg|png|webp)?(?:_\dx)?/gi, "")
    .replace(/(?:_|-)(?:thumb|small|tiny|mini)(?=\.)/gi, "");
}

function loadPreviewWithFallbacks(img, link, image) {
  const candidates = previewDisplayCandidates(image);
  let index = 0;
  link.classList.add("preview-loading");
  link.classList.remove("preview-error", "preview-unavailable");

  img.addEventListener("load", () => {
    link.classList.remove("preview-loading", "preview-error", "preview-unavailable");
  });

  img.addEventListener("error", async () => {
    index += 1;
    if (index < candidates.length) {
      img.src = candidates[index];
      return;
    }

    const proxied = await fetchPreviewDataUrl(candidates, image.pageUrl);
    if (proxied) {
      img.src = proxied;
      return;
    }

    const captured = await capturePreviewFromPage(candidates);
    if (captured) {
      img.src = captured;
      return;
    }

    if (shouldKeepWithoutPreview(image)) {
      link.classList.remove("preview-loading", "preview-error");
      link.classList.add("preview-unavailable");
      img.removeAttribute("src");
      setStatus(t("preview_site_restricted"), "success");
      return;
    }

    state.failedPreviewIds.add(image.id);
    state.selectedIds.delete(image.id);

    window.requestAnimationFrame(() => {
      render();
      const hiddenCount = state.failedPreviewIds.size;
      if (hiddenCount) setStatus(t("unavailable_hidden", { count: hiddenCount }), "success");
    });
  });

  img.src = candidates[index];
}

function shouldKeepWithoutPreview(image) {
  const width = image.width || image.visibleWidth || 0;
  const height = image.height || image.visibleHeight || 0;
  return image.source === "page-data" || !hasKnownDimensions(image) || (width >= DEFAULT_MIN_SIZE && height >= DEFAULT_MIN_SIZE);
}

function hasKnownDimensions(image) {
  return Boolean((image.width || image.visibleWidth || 0) && (image.height || image.visibleHeight || 0));
}

async function fetchPreviewDataUrl(candidates, pageUrl = state.pageUrl) {
  const cacheKey = candidates.join("\n");
  if (state.previewCache.has(cacheKey)) return state.previewCache.get(cacheKey);

  try {
    const response = await chrome.runtime.sendMessage({
      type: "FETCH_IMAGE_PREVIEW",
      pageUrl,
      urls: candidates
    });
    const dataUrl = response?.ok ? response.dataUrl : "";
    state.previewCache.set(cacheKey, dataUrl);
    return dataUrl;
  } catch {
    state.previewCache.set(cacheKey, "");
    return "";
  }
}

async function capturePreviewFromPage(candidates) {
  const cacheKey = candidates.join("\n");
  if (state.capturePreviewCache.has(cacheKey)) return state.capturePreviewCache.get(cacheKey);
  if (!state.tabId || !state.windowId || !chrome.scripting?.executeScript || !chrome.tabs?.captureVisibleTab) return "";

  const task = async () => {
    try {
      const [prepared] = await chrome.scripting.executeScript({
        target: { tabId: state.tabId },
        func: prepareTuzhuaCapturePreview,
        args: [candidates]
      });
      const detail = prepared?.result;
      if (!detail?.ok) return "";

      await new Promise((resolve) => setTimeout(resolve, 80));
      const screenshot = await chrome.tabs.captureVisibleTab(state.windowId, { format: "png" });
      const cropped = await cropCapturedPreview(screenshot, detail);
      return cropped;
    } catch {
      return "";
    } finally {
      await chrome.scripting.executeScript({
        target: { tabId: state.tabId },
        func: cleanupTuzhuaCapturePreview
      }).catch(() => {});
    }
  };

  const queued = state.captureQueue.then(task, task);
  state.captureQueue = queued.then(() => {}, () => {});
  const dataUrl = await queued;
  state.capturePreviewCache.set(cacheKey, dataUrl);
  return dataUrl;
}

function cropCapturedPreview(screenshot, detail) {
  return new Promise((resolve) => {
    const source = new Image();
    source.onload = () => {
      const scaleX = source.naturalWidth / Math.max(1, detail.viewportWidth || source.naturalWidth);
      const scaleY = source.naturalHeight / Math.max(1, detail.viewportHeight || source.naturalHeight);
      const sx = Math.max(0, Math.round(detail.left * scaleX));
      const sy = Math.max(0, Math.round(detail.top * scaleY));
      const sw = Math.min(source.naturalWidth - sx, Math.max(1, Math.round(detail.width * scaleX)));
      const sh = Math.min(source.naturalHeight - sy, Math.max(1, Math.round(detail.height * scaleY)));
      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      const context = canvas.getContext("2d");
      context.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
      resolve(canvas.toDataURL("image/png"));
    };
    source.onerror = () => resolve("");
    source.src = screenshot;
  });
}

async function prepareTuzhuaCapturePreview(candidates) {
  document.getElementById("__tuzhua_capture_preview__")?.remove();

  for (const url of candidates) {
    const host = document.createElement("div");
    host.id = "__tuzhua_capture_preview__";
    Object.assign(host.style, {
      position: "fixed",
      left: "12px",
      top: "12px",
      width: "360px",
      height: "260px",
      zIndex: "2147483647",
      background: "#fff",
      overflow: "hidden",
      pointerEvents: "none",
      opacity: "1"
    });

    const image = document.createElement("img");
    image.referrerPolicy = "unsafe-url";
    image.alt = "";
    Object.assign(image.style, {
      width: "100%",
      height: "100%",
      objectFit: "contain",
      display: "block"
    });
    host.append(image);
    document.documentElement.append(host);

    const loaded = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), 6000);
      image.onload = () => {
        clearTimeout(timer);
        resolve(Boolean(image.naturalWidth && image.naturalHeight));
      };
      image.onerror = () => {
        clearTimeout(timer);
        resolve(false);
      };
      image.src = url;
    });

    if (loaded) {
      const rect = host.getBoundingClientRect();
      return {
        ok: true,
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight
      };
    }

    host.remove();
  }

  return { ok: false };
}

function cleanupTuzhuaCapturePreview() {
  document.getElementById("__tuzhua_capture_preview__")?.remove();
}

async function enablePreviewRefererForImages(images, pageUrl = state.pageUrl) {
  try {
    const urls = [];
    for (const image of images) {
      urls.push(...previewDisplayCandidates(image));
      if (urls.length >= 80) break;
    }
    if (!urls.length) return;

    await chrome.runtime.sendMessage({
      type: "ENABLE_PREVIEW_REFERER",
      pageUrl,
      urls
    });
  } catch {
    // Preview still falls back to the background fetch proxy when direct image loading is blocked.
  }
}

function buildRefererFetchOptions(pageUrl) {
  const options = {
    credentials: "omit",
    cache: "force-cache"
  };

  try {
    const url = new URL(pageUrl);
    if (/^https?:$/.test(url.protocol)) {
      options.referrer = url.href;
      options.referrerPolicy = "unsafe-url";
    }
  } catch {
    // Some browser pages do not expose a valid HTTP referrer.
  }

  return options;
}

function dataUrlToBlob(dataUrl) {
  const [header, base64] = dataUrl.split(",");
  const mime = header.match(/^data:([^;]+)/)?.[1] || "image/jpeg";
  const binary = atob(base64 || "");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mime });
}

function browserDownloadFolderName() {
  return folderPathParts().join("/") || t("download_folder_default");
}

function directoryDisplayName() {
  const parts = folderPathParts();
  return [state.directoryName || state.directoryHandle?.name || t("directory_selected_name"), ...parts].filter(Boolean).join(" / ");
}

function exportBaseName() {
  return sanitizePathPart(`${t("download_folder_default")}-${state.pageTitle || t("image_list")}`).slice(0, 80) || `${t("download_folder_default")}-${t("image_list")}`;
}

function folderPathParts() {
  if (elements.autoOrganizeInput.checked) {
    return [domainFromUrl(state.pageUrl || t("web_images"))].filter(Boolean);
  }

  return [];
}

function domainFromUrl(rawUrl) {
  try {
    return sanitizePathPart(new URL(rawUrl).hostname.replace(/^www\./, "")) || "unknown-site";
  } catch {
    return "unknown-site";
  }
}

function sanitizePathPart(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[:*?"<>|]/g, "-")
    .replace(/[\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+$/g, "")
    .slice(0, FILENAME_MAX_LENGTH);
}

function extensionFromMime(mime) {
  const normalized = String(mime || "").toLowerCase();
  const map = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
    "image/avif": "avif",
    "image/bmp": "bmp",
    "image/x-icon": "ico"
  };
  return map[normalized] || "";
}

function updateDirectoryStatus() {
  const supportsPicker = "showDirectoryPicker" in window;
  elements.chooseDirectoryButton.disabled = !supportsPicker;
  elements.clearDirectoryButton.disabled = !state.directoryHandle;

  if (!supportsPicker) {
    elements.directoryStatus.textContent = t("directory_unsupported_status");
    elements.directoryStatus.title = elements.directoryStatus.textContent;
    elements.directoryStatus.className = "directory-status";
    return;
  }

  if (state.directoryHandle) {
    const suffix = folderPathParts().length ? ` / ${folderPathParts().join(" / ")}` : "";
    elements.directoryStatus.textContent = t("directory_status", { name: state.directoryName || state.directoryHandle.name, suffix });
    elements.directoryStatus.title = elements.directoryStatus.textContent;
    elements.directoryStatus.className = "directory-status ready";
    return;
  }

  elements.directoryStatus.textContent = t("directory_unselected");
  elements.directoryStatus.title = elements.directoryStatus.textContent;
  elements.directoryStatus.className = "directory-status";
}

function isScannableUrl(url) {
  return /^https?:|^file:/i.test(url || "");
}

function savePreferences() {
  chrome.storage.local.set({
    minWidth: elements.minWidthInput.value,
    minHeight: elements.minHeightInput.value,
    saveAs: elements.saveAsInput.checked,
    autoOrganize: elements.autoOrganizeInput.checked,
    filenamePattern: elements.filenamePatternInput.value
  });
}

async function restoreDirectoryHandle() {
  try {
    const handle = await readDirectoryHandle();
    if (!handle) return;

    state.directoryHandle = handle;
    state.directoryName = handle.name || t("directory_selected_name");
    updateDirectoryStatus();
  } catch {
    state.directoryHandle = null;
    state.directoryName = "";
    updateDirectoryStatus();
  }
}

function restorePreferences() {
  chrome.storage.local.get(["minWidth", "minHeight", "saveAs", "autoOrganize", "filenamePattern"], (values) => {
    const minWidth = Number(values.minWidth);
    const minHeight = Number(values.minHeight);
    elements.minWidthInput.value = minWidth >= DEFAULT_MIN_SIZE ? minWidth : DEFAULT_MIN_SIZE;
    elements.minHeightInput.value = minHeight >= DEFAULT_MIN_SIZE ? minHeight : DEFAULT_MIN_SIZE;
    elements.saveAsInput.checked = "showDirectoryPicker" in window ? false : Boolean(values.saveAs);
    elements.autoOrganizeInput.checked = Boolean(values.autoOrganize);
    elements.filenamePatternInput.value = values.filenamePattern || "{index}-{title}-{width}x{height}";
    updateDirectoryStatus();
    render();
  });
}

function openDirectoryDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DIRECTORY_DB_NAME, 1);

    request.onupgradeneeded = () => {
      request.result.createObjectStore(DIRECTORY_STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeDirectoryHandle(handle) {
  const db = await openDirectoryDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(DIRECTORY_STORE_NAME, "readwrite");
    transaction.objectStore(DIRECTORY_STORE_NAME).put(handle, DIRECTORY_HANDLE_KEY);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

async function readDirectoryHandle() {
  const db = await openDirectoryDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(DIRECTORY_STORE_NAME, "readonly");
    const request = transaction.objectStore(DIRECTORY_STORE_NAME).get(DIRECTORY_HANDLE_KEY);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
  });
}

async function deleteDirectoryHandle() {
  const db = await openDirectoryDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(DIRECTORY_STORE_NAME, "readwrite");
    transaction.objectStore(DIRECTORY_STORE_NAME).delete(DIRECTORY_HANDLE_KEY);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}
