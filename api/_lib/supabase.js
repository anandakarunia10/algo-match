function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(data));
}

async function sbRequest(path, options = {}) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Supabase environment variables are not configured");
  }

  const headers = {
    apikey: serviceRoleKey,
    ...options.headers,
  };
  const init = {
    method: options.method || "GET",
    headers,
  };

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body =
      typeof options.body === "string"
        ? options.body
        : JSON.stringify(options.body);
  }

  const response = await fetch(
    `${supabaseUrl.replace(/\/+$/, "")}${path}`,
    init
  );
  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const error = new Error(
      data && data.message ? data.message : "Supabase request failed"
    );
    error.status = response.status;
    error.details = data;
    throw error;
  }

  return data;
}

async function readJsonBody(req) {
  if (req.body === undefined || req.body === null) {
    return {};
  }
  if (typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }

  const text = Buffer.isBuffer(req.body)
    ? req.body.toString("utf8")
    : String(req.body);
  return text ? JSON.parse(text) : {};
}

module.exports = {
  sendJson,
  sbRequest,
  readJsonBody,
};
