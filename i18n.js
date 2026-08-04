(function initializeTuzhuaI18n(root) {
  const STORAGE_KEY = "tuzhua-language";
  const SUPPORTED_LOCALES = new Set(["en", "zh_CN"]);
  let currentLocale = "en";
  let messages = {};

  function normalizeLocale(value) {
    return /^zh(?:[-_]|$)/i.test(String(value || "")) ? "zh_CN" : "en";
  }

  async function readSavedLocale() {
    const stored = await chrome.storage.local.get(STORAGE_KEY).catch(() => ({}));
    return SUPPORTED_LOCALES.has(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : "";
  }

  async function loadMessages(locale) {
    const response = await fetch(chrome.runtime.getURL(`_locales/${locale}/messages.json`));
    if (!response.ok) throw new Error(`Unable to load locale: ${locale}`);
    messages = await response.json();
  }

  function t(key, replacements = {}) {
    const template = messages[key]?.message || chrome.i18n?.getMessage?.(key) || key;
    return Object.entries(replacements).reduce(
      (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
      template
    );
  }

  function applyDocument(documentRoot = document) {
    documentRoot.documentElement.lang = currentLocale === "zh_CN" ? "zh-CN" : "en";
    documentRoot.querySelectorAll("[data-i18n]").forEach((element) => {
      element.textContent = t(element.dataset.i18n);
    });

    for (const attribute of ["title", "placeholder", "aria-label"]) {
      documentRoot.querySelectorAll(`[data-i18n-${attribute}]`).forEach((element) => {
        element.setAttribute(attribute, t(element.getAttribute(`data-i18n-${attribute}`)));
      });
    }

    const style = documentRoot.documentElement.style;
    style.setProperty("--label-expand", JSON.stringify(t("expand")));
    style.setProperty("--label-collapse", JSON.stringify(t("collapse")));
    style.setProperty("--label-preview-loading", JSON.stringify(t("preview_loading")));
    style.setProperty("--label-preview-error", JSON.stringify(t("preview_error")));
    style.setProperty("--label-preview-url", JSON.stringify(t("preview_url_found")));
  }

  async function init() {
    const savedLocale = await readSavedLocale();
    currentLocale = savedLocale || normalizeLocale(chrome.i18n?.getUILanguage?.() || navigator.language);
    await loadMessages(currentLocale);
    applyDocument();
    return currentLocale;
  }

  async function setLocale(locale) {
    const normalized = normalizeLocale(locale);
    await loadMessages(normalized);
    currentLocale = normalized;
    await chrome.storage.local.set({ [STORAGE_KEY]: normalized });
    applyDocument();
    return currentLocale;
  }

  root.TuzhuaI18n = {
    init,
    setLocale,
    t,
    getLocale: () => currentLocale,
    getPricingLanguage: () => (currentLocale === "zh_CN" ? "zh" : "en")
  };
})(globalThis);
