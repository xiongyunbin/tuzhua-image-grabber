(function initializeTuzhuaLicense(root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.TuzhuaLicense = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createTuzhuaLicenseApi() {
  const PUBLIC_KEY_JWK = {
    key_ops: ["verify"],
    ext: true,
    kty: "EC",
    x: "TmelfJsdbqCpYtNm1-vq2wbbA-4Yr3IasIUc217Ebjo",
    y: "nNwr9XBVgmoDSNF7bYtG5_j4zXU3pQKGam2TefrD0co",
    crv: "P-256"
  };
  const CODE_PREFIX = "TZA1";
  const PLAN_LABELS = {
    monthly: "月付版",
    annual: "年付版",
    lifetime: "创始买断版"
  };
  let translator = null;

  function message(key, fallback) {
    return typeof translator === "function" ? translator(key) : fallback;
  }

  function setTranslator(nextTranslator) {
    translator = typeof nextTranslator === "function" ? nextTranslator : null;
  }

  function normalizeActivationCode(value) {
    return String(value || "").replace(/\s+/g, "").trim();
  }

  function base64UrlToBytes(value) {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(padded, "base64"));
    const binary = atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }

  function parseActivationCode(value) {
    const code = normalizeActivationCode(value);
    const parts = code.split(".");
    if (parts.length !== 3 || parts[0] !== CODE_PREFIX) {
      throw new Error(message("license_bad_format", "激活码格式不正确。"));
    }

    let payload;
    try {
      payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[1])));
    } catch {
      throw new Error(message("license_unreadable", "激活码内容无法读取。"));
    }

    const validPlan = Object.prototype.hasOwnProperty.call(PLAN_LABELS, payload?.plan);
    const validDays = payload?.days === null || (Number.isInteger(payload?.days) && payload.days > 0);
    if (payload?.v !== 1 || !payload?.id || !validPlan || !validDays) {
      throw new Error(message("license_incomplete", "激活码内容不完整。"));
    }

    return {
      code,
      payload,
      payloadBytes: base64UrlToBytes(parts[1]),
      signatureBytes: base64UrlToBytes(parts[2])
    };
  }

  async function verifyActivationCode(value, publicKeyJwk = PUBLIC_KEY_JWK) {
    const parsed = parseActivationCode(value);
    const cryptoApi = globalThis.crypto?.subtle
      ? globalThis.crypto
      : (typeof require === "function" ? require("node:crypto").webcrypto : null);
    if (!cryptoApi?.subtle) throw new Error(message("license_unsupported", "当前浏览器不支持激活码验证。"));

    const publicKey = await cryptoApi.subtle.importKey(
      "jwk",
      publicKeyJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    const valid = await cryptoApi.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      parsed.signatureBytes,
      parsed.payloadBytes
    );
    if (!valid) throw new Error(message("license_invalid", "激活码无效，请检查是否复制完整。"));
    return parsed.payload;
  }

  async function createLicenseRecord(value, now = new Date()) {
    const code = normalizeActivationCode(value);
    const payload = await verifyActivationCode(code);
    return {
      code,
      payload,
      activatedAt: now.toISOString()
    };
  }

  function licenseStatus(record, now = new Date()) {
    if (!record?.payload || !record?.activatedAt) return { active: false, reason: "missing" };
    const activatedAt = new Date(record.activatedAt);
    if (!Number.isFinite(activatedAt.getTime()) || activatedAt.getTime() > now.getTime() + 5 * 60 * 1000) {
      return { active: false, reason: "invalid_activation_time" };
    }

    const plan = record.payload.plan;
    const planLabel = message(`plan_${plan}`, PLAN_LABELS[plan] || "会员版");
    if (record.payload.days === null) {
      return { active: true, plan, planLabel, lifetime: true, activatedAt: activatedAt.toISOString() };
    }

    const expiresAt = new Date(activatedAt.getTime() + record.payload.days * 24 * 60 * 60 * 1000);
    return {
      active: now.getTime() < expiresAt.getTime(),
      plan,
      planLabel,
      lifetime: false,
      activatedAt: activatedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      reason: now.getTime() < expiresAt.getTime() ? "active" : "expired"
    };
  }

  return {
    PUBLIC_KEY_JWK,
    PLAN_LABELS,
    setTranslator,
    normalizeActivationCode,
    parseActivationCode,
    verifyActivationCode,
    createLicenseRecord,
    licenseStatus
  };
});
