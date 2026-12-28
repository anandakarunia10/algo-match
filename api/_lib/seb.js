const crypto = require("crypto");

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") {
    return false;
  }
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function getFullRequestUrl(req) {
  if (/^https?:\/\//i.test(req.url)) {
    return req.url;
  }

  const forwardedProto = req.headers["x-forwarded-proto"];
  const proto = (forwardedProto ? forwardedProto.split(",")[0] : "https").trim();
  const host =
    req.headers["x-forwarded-host"] || req.headers.host || "localhost";
  return `${proto}://${host}${req.url}`;
}

function verifySebRequest(req) {
  if (process.env.SEB_ENFORCE !== "true") {
    return true;
  }

  const configKey = process.env.SEB_CONFIG_KEY;
  const headerHash = req.headers["x-safeexambrowser-configkeyhash"];
  if (configKey && headerHash) {
    const expectedHash = crypto
      .createHash("sha256")
      .update(getFullRequestUrl(req) + configKey)
      .digest("hex");
    return safeEqual(String(headerHash).toLowerCase(), expectedHash);
  }

  const ua = String(req.headers["user-agent"] || "");
  return /SafeExamBrowser|SEB/i.test(ua);
}

function verifyAdminKey(req) {
  const adminKey = process.env.ADMIN_API_KEY;
  if (!adminKey) {
    return process.env.NODE_ENV !== "production";
  }

  const headerKey = req.headers["x-admin-key"];
  return safeEqual(headerKey, adminKey);
}

module.exports = {
  verifySebRequest,
  verifyAdminKey,
};