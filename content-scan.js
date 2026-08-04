(() => {
  const LAZY_ATTRIBUTES = [
    "src",
    "currentSrc",
    "data-src",
    "data-original",
    "data-lazy-src",
    "data-full",
    "data-full-url",
    "data-large",
    "data-large-url",
    "data-zoom",
    "data-zoom-src",
    "data-bg",
    "data-background",
    "data-href",
    "data-image",
    "data-image-url",
    "data-img",
    "data-large-image",
    "data-original-src",
    "data-original-url",
    "data-preview",
    "data-raw",
    "data-srcset",
    "data-thumb",
    "data-url"
  ];
  const TINY_ASSET_MAX_EDGE = 120;
  const BLOCKED_EXTENSIONS = new Set(["svg", "ico", "html", "htm"]);
  const RELATED_REGION_SELECTOR = [
    "[class*='related' i]",
    "[class*='recommend' i]",
    "[class*='suggest' i]",
    "[class*='similar' i]",
    "[class*='more-like' i]",
    "[id*='related' i]",
    "[id*='recommend' i]",
    "[data-testid*='related' i]",
    "[data-testid*='recommend' i]",
    "[aria-label*='related' i]",
    "[aria-label*='recommend' i]"
  ].join(",");
  const RELATED_REGION_TEXT = /\b(?:related|recommended|recommendations|suggested|similar|more like this|you may also like|up next)\b|(?:相关|关联|推荐|猜你喜欢)(?:作品|内容|图片|项目)?/i;

  const candidates = new Map();
  const elementOrder = new WeakMap();
  let fallbackOrder = 1000000;

  document.querySelectorAll("*").forEach((element, index) => {
    elementOrder.set(element, index);
  });

  collectFromImages();
  collectFromSources();
  collectFromLinks();
  collectFromElements();
  collectFromJsonLd();

  return {
    href: location.href,
    title: document.title,
    images: Array.from(candidates.values()).sort(compareDocumentOrder)
  };

  function collectFromImages() {
    document.querySelectorAll("img, input[type='image']").forEach((element) => {
      if (isInsideRelatedContent(element)) return;
      if (hasPictureSource(element)) return;

      const entries = [];
      const bounds = getBounds(element);
      const baseDetail = {
        source: "img",
        alt: element.getAttribute("alt") || element.getAttribute("aria-label") || "",
        intrinsicWidth: element.naturalWidth || 0,
        intrinsicHeight: element.naturalHeight || 0,
        width: element.naturalWidth || element.width || bounds.width,
        height: element.naturalHeight || element.height || bounds.height,
        visibleWidth: bounds.width,
        visibleHeight: bounds.height,
        documentOrder: orderOf(element)
      };

      LAZY_ATTRIBUTES.forEach((attribute) => {
        const value = attribute === "currentSrc" ? element.currentSrc : element.getAttribute(attribute);
        addAttributeEntries(entries, value, attribute);
      });
      addSrcsetEntries(entries, element.getAttribute("srcset"), "srcset");

      bestEntriesForElement(entries, baseDetail).forEach(({ url, detail }) => {
        addCandidate(url, { ...baseDetail, ...detail });
      });
    });
  }

  function collectFromSources() {
    document.querySelectorAll("source[srcset], source[src]").forEach((element) => {
      const image = element.closest("picture")?.querySelector("img");
      if (isInsideRelatedContent(image || element)) return;
      const bounds = image ? getBounds(image) : getBounds(element);
      const entries = [];
      const baseDetail = {
        source: "source",
        alt: closestAlt(element),
        intrinsicWidth: image?.naturalWidth || 0,
        intrinsicHeight: image?.naturalHeight || 0,
        width: image?.naturalWidth || image?.width || bounds.width,
        height: image?.naturalHeight || image?.height || bounds.height,
        visibleWidth: bounds.width,
        visibleHeight: bounds.height,
        documentOrder: orderOf(image || element)
      };

      addAttributeEntries(entries, element.getAttribute("src"), "src");
      addSrcsetEntries(entries, element.getAttribute("srcset"), "srcset");
      bestEntriesForElement(entries, baseDetail).forEach(({ url, detail }) => {
        addCandidate(url, { ...baseDetail, ...detail });
      });
    });
  }

  function collectFromLinks() {
    document.querySelectorAll("a[href], link[href], meta[property], meta[name]").forEach((element) => {
      if (isInsideRelatedContent(element)) return;
      const raw = element.getAttribute("href") || element.getAttribute("content") || "";
      const nestedUrls = extractNestedImageUrls(raw);
      const urls = nestedUrls.length ? nestedUrls : looksLikeImage(raw) ? [raw] : [];

      urls.forEach((url) => addCandidate(url, {
        source: urls.length === 1 && url === raw ? element.tagName.toLowerCase() : "page-data",
        alt: element.getAttribute("aria-label") || element.getAttribute("property") || element.getAttribute("name") || "",
        documentOrder: orderOf(element),
        ...nearbySize(element)
      }));
    });
  }

  function collectFromElements() {
    document.querySelectorAll("*").forEach((element) => {
      if (isInsideRelatedContent(element)) return;
      const style = getComputedStyle(element);
      const urls = extractCssUrls([
        style.backgroundImage,
        style.borderImageSource,
        style.listStyleImage,
        style.cursor,
        element.getAttribute("style") || ""
      ].join(" "));

      urls.forEach((url) => addCandidate(url, {
        source: "css",
        alt: element.getAttribute("aria-label") || element.getAttribute("title") || "",
        width: getBounds(element).width,
        height: getBounds(element).height,
        visibleWidth: getBounds(element).width,
        visibleHeight: getBounds(element).height,
        documentOrder: orderOf(element)
      }));
    });
  }

  function collectFromJsonLd() {
    document.querySelectorAll("script[type='application/ld+json']").forEach((script) => {
      try {
        const data = JSON.parse(script.textContent || "{}");
        walkJson(data, (value) => {
          if (typeof value === "string" && looksLikeImage(value)) {
            addCandidate(value, { source: "json-ld", alt: "", width: 0, height: 0, documentOrder: orderOf(script) });
          }
        });
      } catch {
        // Some pages publish invalid JSON-LD. Ignoring it keeps the scan resilient.
      }
    });
  }

  function addAttributeEntries(entries, value, attribute) {
    if (!value) return;
    if (value.includes(",")) {
      addSrcsetEntries(entries, value, attribute);
      return;
    }
    entries.push({ url: value, attribute });
  }

  function addSrcsetEntries(entries, value, attribute) {
    String(value || "")
      .split(/,\s+(?=\S)/)
      .map(parseSrcsetPart)
      .filter((entry) => entry.url)
      .forEach((entry) => entries.push({ ...entry, attribute }));
  }

  function parseSrcsetPart(part) {
    const [url, descriptor = ""] = part.trim().split(/\s+/);
    const width = Number(descriptor.match(/^(\d+)w$/i)?.[1]) || 0;
    const scale = Number(descriptor.match(/^(\d+(?:\.\d+)?)x$/i)?.[1]) || 0;
    return { url, declaredWidth: width, scale };
  }

  function bestEntriesForElement(entries, baseDetail) {
    const byUrl = new Map();
    entries.forEach((entry) => {
      const url = normalizeUrl(entry.url);
      if (!url) return;

      const detail = detailForEntry(entry, baseDetail);
      const previous = byUrl.get(url);
      if (!previous || scoreImage(detail) > scoreImage(previous.detail)) {
        byUrl.set(url, { url, detail });
      }
    });

    const uniqueEntries = Array.from(byUrl.values());
    if (uniqueEntries.length <= 1) return uniqueEntries;

    return [uniqueEntries.reduce((best, entry) => (
      isBetterEntry(entry, best) ? entry : best
    ))];
  }

  function detailForEntry(entry, baseDetail) {
    const naturalWidth = Number(baseDetail.width) || 0;
    const naturalHeight = Number(baseDetail.height) || 0;
    const visibleWidth = Number(baseDetail.visibleWidth) || 0;
    const visibleHeight = Number(baseDetail.visibleHeight) || 0;
    const aspect = naturalWidth && naturalHeight
      ? naturalHeight / naturalWidth
      : visibleWidth && visibleHeight
        ? visibleHeight / visibleWidth
        : 0;
    const variantScore = imageVariantScore(entry.url);
    const largeSourceHint = isLikelyLargeSourceUrl(entry.url);

    if (entry.declaredWidth) {
      return {
        width: entry.declaredWidth,
        height: aspect ? Math.round(entry.declaredWidth * aspect) : naturalHeight,
        largeSourceHint: largeSourceHint || entry.declaredWidth >= 1200,
        variantScore,
        sourceOrder: sourceOrderWeight(entry.attribute)
      };
    }

    if (entry.scale && (naturalWidth || visibleWidth)) {
      const baseWidth = naturalWidth || visibleWidth;
      const baseHeight = naturalHeight || visibleHeight;
      return {
        width: Math.round(baseWidth * entry.scale),
        height: Math.round(baseHeight * entry.scale),
        largeSourceHint,
        variantScore,
        sourceOrder: sourceOrderWeight(entry.attribute)
      };
    }

    return {
      width: naturalWidth,
      height: naturalHeight,
      largeSourceHint,
      variantScore,
      sourceOrder: sourceOrderWeight(entry.attribute)
    };
  }

  function sourceOrderWeight(attribute) {
    const normalized = String(attribute || "").toLowerCase();
    if (normalized.includes("full") || normalized.includes("original") || normalized.includes("raw")) return 0;
    if (normalized.includes("large") || normalized.includes("zoom")) return 1;
    if (normalized.includes("srcset")) return 2;
    if (normalized === "currentsrc" || normalized === "src") return 3;
    if (normalized.includes("thumb") || normalized.includes("preview")) return 9;
    return 5;
  }

  function isBetterEntry(next, previous) {
    const scoreDelta = scoreImage(next.detail) - scoreImage(previous.detail);
    if (scoreDelta) return scoreDelta > 0;
    const variantDelta = (next.detail.variantScore || 0) - (previous.detail.variantScore || 0);
    if (variantDelta) return variantDelta > 0;
    return (next.detail.sourceOrder ?? 5) < (previous.detail.sourceOrder ?? 5);
  }

  function extractCssUrls(value) {
    const urls = [];
    const pattern = /url\((['"]?)(.*?)\1\)/gi;
    let match;
    while ((match = pattern.exec(value))) {
      if (match[2]) urls.push(match[2]);
    }
    return urls;
  }

  function addCandidate(rawUrl, detail) {
    const url = normalizeUrl(rawUrl);
    if (!url || !isUsableImageUrl(url, detail)) return;

    const identityKey = imageIdentityKey(url);
    const previous = candidates.get(identityKey);
    const inferred = inferredDetailFromUrl(url);
    const width = Number(detail.width) || inferred.width || 0;
    const height = Number(detail.height) || inferred.height || 0;
    const extension = detail.extension || extensionFromUrl(url) || inferred.extension;
    const next = {
      id: stableId(identityKey),
      url,
      identityKey,
      extension,
      source: detail.source || "unknown",
      alt: detail.alt || "",
      intrinsicWidth: Math.round(Number(detail.intrinsicWidth) || 0),
      intrinsicHeight: Math.round(Number(detail.intrinsicHeight) || 0),
      width: Math.round(width),
      height: Math.round(height),
      visibleWidth: Math.round(Number(detail.visibleWidth) || 0),
      visibleHeight: Math.round(Number(detail.visibleHeight) || 0),
      documentOrder: Number.isFinite(detail.documentOrder) ? detail.documentOrder : fallbackOrder++,
      sourceOrder: Number.isFinite(detail.sourceOrder) ? detail.sourceOrder : 5,
      largeSourceHint: Boolean(detail.largeSourceHint || isLikelyLargeSourceUrl(url)),
      pageUrl: location.href,
      pageTitle: document.title
    };

    const nextScore = scoreImage(next);
    const previousScore = previous ? scoreImage(previous) : -Infinity;

    if (!previous || nextScore > previousScore || (nextScore === previousScore && next.sourceOrder < previous.sourceOrder)) {
      candidates.set(identityKey, {
        ...previous,
        ...next,
        largeSourceHint: Boolean(previous?.largeSourceHint || next.largeSourceHint),
        documentOrder: Math.min(previous?.documentOrder ?? next.documentOrder, next.documentOrder),
        sourceOrder: Math.min(previous?.sourceOrder ?? next.sourceOrder, next.sourceOrder)
      });
    } else if (previous.documentOrder > next.documentOrder || previous.sourceOrder > next.sourceOrder) {
      candidates.set(identityKey, {
        ...previous,
        documentOrder: Math.min(previous.documentOrder, next.documentOrder),
        sourceOrder: Math.min(previous.sourceOrder, next.sourceOrder)
      });
    }
  }

  function extractNestedImageUrls(value) {
    const text = decodeText(value);
    const urls = new Set();

    addUrlsFromSearchParams(urls, text);

    const pattern = /(?:https?:)?\/\/[^\s"'<>\\)]+/gi;
    let match;
    while ((match = pattern.exec(text))) {
      const rawUrl = match[0].startsWith("//") ? `${location.protocol}${match[0]}` : match[0];
      const cleaned = rawUrl.replace(/[),.;]+$/g, "");
      addUrlsFromSearchParams(urls, cleaned);
      if (hasDirectImagePath(cleaned)) urls.add(cleaned);
    }

    return Array.from(urls);
  }

  function addUrlsFromSearchParams(urls, value) {
    try {
      const url = new URL(value, document.baseURI);
      url.searchParams.forEach((parameterValue, key) => {
        const decodedValue = decodeText(parameterValue);
        if (looksLikeImage(decodedValue)) urls.add(decodedValue);
        if (/img|image|photo|pic|url|src/i.test(key)) {
          extractNestedImageUrls(decodedValue).forEach((nested) => urls.add(nested));
        }
      });
    } catch {
      // The value may be a script fragment rather than a URL. Regex extraction handles that.
    }
  }

  function decodeText(value) {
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
    return decoded.replace(/\\\//g, "/").replace(/&amp;/gi, "&");
  }

  function normalizeUrl(rawUrl) {
    const trimmed = String(rawUrl || "").trim();
    if (!trimmed || trimmed === "none" || trimmed.startsWith("about:")) return "";
    if (trimmed.startsWith("data:image/")) return trimmed;
    if (trimmed.startsWith("blob:")) return trimmed;
    try {
      return new URL(trimmed, document.baseURI).href;
    } catch {
      return "";
    }
  }

  function isUsableImageUrl(url, detail = {}) {
    const width = Number(detail.width || detail.visibleWidth || 0);
    const height = Number(detail.height || detail.visibleHeight || 0);
    const source = String(detail.source || "");
    const extension = extensionFromUrl(url);

    if (BLOCKED_EXTENSIONS.has(extension)) return false;
    if (["img", "source", "css"].includes(source) && width && height && width < TINY_ASSET_MAX_EDGE && height < TINY_ASSET_MAX_EDGE) {
      return false;
    }

    if (url.startsWith("data:image/") || url.startsWith("blob:")) return true;
    if (looksLikeImage(url)) return true;

    return source !== "link" && width >= 180 && height >= 180 && /^https?:\/\//i.test(url);
  }

  function looksLikeImage(value) {
    return /(?:^data:image\/|[./?=&_-](?:png|jpe?g|gif|webp|svg|avif|bmp|ico)(?:[?#&./_-]|$)|(?:style|format|type|mime|image)[=/_-](?:png|jpe?g|gif|webp|avif|bmp))/i.test(String(value || ""));
  }

  function extensionFromUrl(url) {
    if (url.startsWith("data:image/")) return (url.match(/^data:image\/([^;,]+)/)?.[1] || "").replace("jpeg", "jpg");
    try {
      const pathname = new URL(url).pathname;
      const search = new URL(url).search;
      return (
        pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1] ||
        search.match(/(?:style|format|type|mime|image)[=/_-](png|jpe?g|gif|webp|avif|bmp)/i)?.[1] ||
        pathname.match(/[\/_-](png|jpe?g|gif|webp|avif|bmp)(?:[_/-]|$)/i)?.[1] ||
        ""
      ).toLowerCase().replace("jpeg", "jpg");
    } catch {
      return "";
    }
  }

  function imageIdentityKey(rawUrl) {
    if (rawUrl.startsWith("data:image/")) return rawUrl.slice(0, 200);
    if (rawUrl.startsWith("blob:")) return rawUrl;

    try {
      const url = new URL(rawUrl, document.baseURI);
      const host = url.hostname.toLowerCase().replace(/^www\./, "");
      const transformDirPattern = host.includes("behance.net")
        ? /\/(?:(?:fs|disp|source|hd)(?:_webp)?|(?:max|min)_\d+(?:_webp)?|\d{3,5}(?:_webp|_opt_\d+)?)(?=\/)/gi
        : /\/(?:fs|disp|max_\d+|min_\d+)(?=\/)/gi;
      const path = decodeText(url.pathname)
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
      return rawUrl.split("#")[0].split("?")[0].toLowerCase();
    }
  }

  function stableSearchParams(url) {
    const stable = [];
    url.searchParams.forEach((value, key) => {
      if (/^(id|photo|image|img|src|url|filename|name)$/i.test(key) && !looksLikeTransformValue(value)) {
        stable.push(`${key.toLowerCase()}=${decodeText(value).toLowerCase()}`);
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

  function imageVariantScore(rawUrl) {
    try {
      const url = new URL(rawUrl, document.baseURI);
      if (!url.hostname.toLowerCase().includes("behance.net")) return 0;

      const path = decodeText(url.pathname);
      if (/\/project_modules\/source(?:_webp)?\//i.test(path)) return 100000;
      if (/\/project_modules\/fs(?:_webp)?\//i.test(path)) return 90000;
      if (/\/project_modules\/hd(?:_webp)?\//i.test(path)) return 1600;
      if (/\/project_modules\/disp(?:_webp)?\//i.test(path)) return 600;

      const widthMatch = path.match(/\/project_modules\/(?:max_)?(\d{3,5})(?:_webp|_opt_\d+)?\//i);
      return Number(widthMatch?.[1]) || 0;
    } catch {
      return 0;
    }
  }

  function isLikelyLargeSourceUrl(rawUrl) {
    try {
      const url = new URL(rawUrl, document.baseURI);
      return url.hostname.toLowerCase().includes("behance.net") &&
        /\/project_modules\//i.test(url.pathname) &&
        imageVariantScore(url.href) >= 1200;
    } catch {
      return false;
    }
  }

  function inferredDetailFromUrl(rawUrl) {
    try {
      const url = new URL(rawUrl, document.baseURI);
      const decoded = decodeText(`${url.pathname}${url.search}`);
      const sizeMatch =
        decoded.match(/(?:^|[/?&_-])(?:w|width)[=/_-](\d{3,5}).{0,30}(?:h|height)[=/_-](\d{3,5})/i) ||
        decoded.match(/(?:^|[/?&_-])(\d{3,5})[x×](\d{3,5})(?:[/?&#._-]|$)/i) ||
        decoded.match(/imageView2\/\d+\/w\/(\d{3,5})\/h\/(\d{3,5})/i);
      const transformedWidthMatch = decoded.match(/\/project_modules\/(?:max_)?(\d{3,5})(?:_webp|_opt_\d+)?\//i);
      const extensionMatch =
        decoded.match(/(?:format|fmt|type|mime|image)[=/_-](png|jpe?g|gif|webp|avif|bmp)/i) ||
        decoded.match(/imageView2\/.*?\/format\/(png|jpe?g|gif|webp|avif|bmp)/i);

      return {
        width: Number(sizeMatch?.[1] || transformedWidthMatch?.[1]) || 0,
        height: Number(sizeMatch?.[2]) || 0,
        extension: (extensionMatch?.[1] || "").toLowerCase().replace("jpeg", "jpg")
      };
    } catch {
      return { width: 0, height: 0, extension: "" };
    }
  }

  function hasDirectImagePath(rawUrl) {
    if (String(rawUrl || "").startsWith("data:image/")) return true;
    try {
      const pathname = new URL(rawUrl, document.baseURI).pathname;
      return /\.(png|jpe?g|gif|webp|avif|bmp)(?:$|[?#])/i.test(pathname);
    } catch {
      return false;
    }
  }

  function closestAlt(element) {
    return element.closest("picture")?.querySelector("img")?.getAttribute("alt") || "";
  }

  function hasPictureSource(element) {
    return Boolean(element.closest("picture")?.querySelector("source[srcset], source[src]"));
  }

  function isInsideRelatedContent(element) {
    if (!element?.closest) return false;

    try {
      if (element.closest(RELATED_REGION_SELECTOR)) return true;
    } catch {
      // Invalid or site-modified selectors should not break the rest of the scan.
    }

    const region = element.closest("section, aside");
    if (!region) return false;
    const heading = region.querySelector?.("h1, h2, h3, h4, [role='heading']");
    const label = [
      region.getAttribute?.("aria-label"),
      region.getAttribute?.("data-testid"),
      heading?.textContent
    ].filter(Boolean).join(" ");
    return RELATED_REGION_TEXT.test(label);
  }

  function nearbySize(element) {
    const localText = element.closest("section, article, main, .content, .detail, .info, body")?.innerText || "";
    return parseSize(localText) || statedPageImageSize();
  }

  function statedPageImageSize() {
    return parseSize(document.body?.innerText || "") || { width: 0, height: 0 };
  }

  function parseSize(text) {
    const match = String(text || "").match(/(?:原图信息|尺寸|size|resolution)?[^0-9]{0,20}(\d{3,5})\s*[x×]\s*(\d{3,5})/i);
    if (!match) return null;
    return {
      width: Number(match[1]) || 0,
      height: Number(match[2]) || 0
    };
  }

  function getBounds(element) {
    if (!element?.getBoundingClientRect) return { width: 0, height: 0 };
    const rect = element.getBoundingClientRect();
    return { width: Math.max(0, rect.width), height: Math.max(0, rect.height) };
  }

  function scoreImage(image) {
    const area = (image.width || image.visibleWidth || 0) * (image.height || image.visibleHeight || 0);
    const visibleArea = (image.visibleWidth || 0) * (image.visibleHeight || 0);
    const sourceWeight = image.source === "img" ? 1000000 : image.source === "css" ? 900000 : 0;
    const hiddenPenalty = image.width && image.height && !visibleArea && ["img", "css"].includes(image.source) ? 900000 : 0;
    return sourceWeight + area + visibleArea * 3 - hiddenPenalty;
  }

  function compareDocumentOrder(a, b) {
    return (a.documentOrder ?? Number.MAX_SAFE_INTEGER) - (b.documentOrder ?? Number.MAX_SAFE_INTEGER) ||
      (a.sourceOrder ?? 5) - (b.sourceOrder ?? 5) ||
      scoreImage(b) - scoreImage(a);
  }

  function orderOf(element) {
    if (element && elementOrder.has(element)) return elementOrder.get(element);
    return fallbackOrder++;
  }

  function stableId(value) {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
      hash = ((hash << 5) - hash + value.charCodeAt(index)) | 0;
    }
    return `img-${Math.abs(hash)}`;
  }

  function walkJson(value, visit) {
    visit(value);
    if (Array.isArray(value)) value.forEach((item) => walkJson(item, visit));
    if (value && typeof value === "object") Object.values(value).forEach((item) => walkJson(item, visit));
  }
})();
