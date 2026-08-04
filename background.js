const FILENAME_MAX_LENGTH = 120;
const PREVIEW_MAX_BYTES = 8 * 1024 * 1024;
const REFERER_RULE_START_ID = 41000;
const PREVIEW_REFERER_RULE_START_ID = 42000;
const REFERER_RULE_HOST_LIMIT = 20;
const PREVIEW_REFERER_RULE_TTL_MS = 2 * 60 * 1000;
const REFERER_RESOURCE_TYPES = ["image", "xmlhttprequest", "media", "other"];
let previewRefererCleanupTimer = 0;

if (chrome.sidePanel?.setPanelBehavior) {
  chrome.runtime.onInstalled.addListener(() => {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  });

  chrome.runtime.onStartup?.addListener(() => {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  });
}

// Firefox exposes its extension sidebar through sidebarAction instead of
// Chromium's sidePanel API. Keep this branch in the shared background script
// so the feature code stays identical across browser-specific manifests.
const firefoxSidebar = globalThis.browser?.sidebarAction;

chrome.action.onClicked.addListener(async (tab) => {
  if (firefoxSidebar?.open) {
    await firefoxSidebar.open().catch(() => {});
    return;
  }

  if (!chrome.sidePanel?.open) return;

  try {
    if (tab?.id) {
      await chrome.sidePanel.open({ tabId: tab.id });
    } else if (tab?.windowId) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    }
  } catch {
    if (tab?.windowId) {
      await chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    }
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "DOWNLOAD_IMAGES") {
    downloadImages(message.images || [], message.folder || "Image Grabber", Boolean(message.saveAs))
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));

    return true;
  }

  if (message?.type === "FETCH_IMAGE_PREVIEW") {
    fetchImagePreview(message.urls || [], message.pageUrl || "")
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));

    return true;
  }

  if (message?.type === "ENABLE_PREVIEW_REFERER") {
    enablePreviewRefererRules(message.urls || [], message.pageUrl || "")
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));

    return true;
  }

  return false;
});

async function downloadImages(images, folder, saveAs) {
  const safeFolder = sanitizeFolderPath(folder || "Image Grabber");
  let started = 0;
  const failures = [];

  return withRefererRules(images.map((image) => image.url), images[0]?.pageUrl, async () => {
    for (let index = 0; index < images.length; index += 1) {
      const image = images[index];

      try {
        const filename = buildFilename(image, index, safeFolder);
        await chrome.downloads.download({
          url: image.url,
          filename,
          conflictAction: "uniquify",
          saveAs
        });
        started += 1;
      } catch (error) {
        failures.push({ url: image.url, reason: error.message });
      }
    }

    return { started, failures };
  });
}

async function fetchImagePreview(urls, pageUrl) {
  const failures = [];
  const fetchOptions = buildRefererFetchOptions(pageUrl);

  return withRefererRules(urls, pageUrl, async () => {
    for (const url of urls) {
      try {
        const response = await fetch(url, fetchOptions);

        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const contentType = response.headers.get("content-type") || "image/jpeg";
        if (!contentType.toLowerCase().startsWith("image/")) {
          throw new Error(`不是图片资源：${contentType}`);
        }

        const contentLength = Number(response.headers.get("content-length"));
        if (contentLength && contentLength > PREVIEW_MAX_BYTES) {
          throw new Error("预览图片过大");
        }

        const buffer = await response.arrayBuffer();
        if (buffer.byteLength > PREVIEW_MAX_BYTES) {
          throw new Error("预览图片过大");
        }

        return {
          dataUrl: `data:${contentType};base64,${arrayBufferToBase64(buffer)}`
        };
      } catch (error) {
        failures.push({ url, reason: error.message });
      }
    }

    throw new Error(failures[0]?.reason || "预览获取失败");
  });
}

async function withRefererRules(urls, pageUrl, task) {
  const rules = buildRefererRules(urls, pageUrl);

  if (!rules.length || !chrome.declarativeNetRequest?.updateSessionRules) {
    return task();
  }

  const removeRuleIds = rules.map((rule) => rule.id);
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds,
    addRules: rules
  });

  try {
    return await task();
  } finally {
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds }).catch(() => {});
  }
}

async function enablePreviewRefererRules(urls, pageUrl) {
  const removeRuleIds = previewRefererRuleIds();
  const rules = buildRefererRules(urls, pageUrl, PREVIEW_REFERER_RULE_START_ID);

  if (previewRefererCleanupTimer) {
    clearTimeout(previewRefererCleanupTimer);
    previewRefererCleanupTimer = 0;
  }

  if (!chrome.declarativeNetRequest?.updateSessionRules) {
    return { enabled: false };
  }

  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds,
    addRules: rules
  });

  if (rules.length) {
    previewRefererCleanupTimer = setTimeout(() => {
      chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds }).catch(() => {});
      previewRefererCleanupTimer = 0;
    }, PREVIEW_REFERER_RULE_TTL_MS);
  }

  return { enabled: Boolean(rules.length) };
}

function previewRefererRuleIds() {
  return Array.from({ length: REFERER_RULE_HOST_LIMIT }, (_, index) => PREVIEW_REFERER_RULE_START_ID + index);
}

function buildRefererRules(urls, pageUrl, startId = REFERER_RULE_START_ID) {
  const referer = validReferer(pageUrl);
  if (!referer) return [];

  const hosts = Array.from(new Set(urls.map(hostFromUrl).filter(Boolean))).slice(0, REFERER_RULE_HOST_LIMIT);
  return hosts.map((host, index) => ({
    id: startId + index,
    priority: 1,
    action: {
      type: "modifyHeaders",
      requestHeaders: [
        { header: "Referer", operation: "set", value: referer }
      ]
    },
    condition: {
      initiatorDomains: [chrome.runtime.id],
      requestDomains: [host],
      resourceTypes: REFERER_RESOURCE_TYPES
    }
  }));
}

function buildRefererFetchOptions(pageUrl) {
  const referer = validReferer(pageUrl);
  const options = {
    credentials: "omit",
    cache: "force-cache"
  };

  if (referer) {
    options.referrer = referer;
    options.referrerPolicy = "unsafe-url";
  }

  return options;
}

function validReferer(pageUrl) {
  try {
    const url = new URL(pageUrl);
    if (!/^https?:$/.test(url.protocol)) return "";
    return url.href;
  } catch {
    return "";
  }
}

function hostFromUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (!/^https?:$/.test(url.protocol)) return "";
    return url.hostname;
  } catch {
    return "";
  }
}

function buildFilename(image, index, folder) {
  if (image.filename) {
    return `${folder}/${sanitizePathPart(image.filename)}`;
  }

  const urlName = filenameFromUrl(image.url);
  const altName = sanitizePathPart(image.alt || image.source || "");
  const baseName = urlName.name || altName || `image-${String(index + 1).padStart(3, "0")}`;
  const extension = urlName.extension || extensionFromMime(image.mime) || image.extension || "jpg";
  const trimmedBase = baseName.slice(0, FILENAME_MAX_LENGTH).replace(/\.+$/g, "") || `image-${index + 1}`;

  return `${folder}/${trimmedBase}.${extension.replace(/^\./, "")}`;
}

function filenameFromUrl(rawUrl) {
  if (rawUrl.startsWith("data:")) {
    const mimeMatch = rawUrl.match(/^data:([^;,]+)/);
    return { name: "", extension: extensionFromMime(mimeMatch?.[1]) || "png" };
  }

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

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";

  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }

  return btoa(binary);
}

function sanitizePathPart(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/[\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+$/g, "")
    .slice(0, FILENAME_MAX_LENGTH);
}

function sanitizeFolderPath(value) {
  return String(value || "")
    .split(/[\\/]+/g)
    .map(sanitizePathPart)
    .filter(Boolean)
    .slice(0, 6)
    .join("/") || "Image Grabber";
}
