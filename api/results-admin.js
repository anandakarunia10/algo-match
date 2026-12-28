const { sendJson, sbRequest } = require("./_lib/supabase");
const { verifyAdminKey } = require("./_lib/seb");

module.exports = async function handler(req, res) {
  try {
    if (req.method !== "GET") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }
    if (!verifyAdminKey(req)) {
      return sendJson(res, 401, { error: "Unauthorized" });
    }

    const url = new URL(req.url, "http://localhost");
    const params = new URLSearchParams({
      select: "*",
      order: "submitted_at.desc",
      limit: "200",
    });

    const mode = url.searchParams.get("mode");
    const examId = url.searchParams.get("exam_id");
    if (mode) {
      params.set("mode", `eq.${mode}`);
    }
    if (examId) {
      params.set("exam_id", `eq.${examId}`);
    }

    const results = await sbRequest(
      `/rest/v1/cbt_results?${params.toString()}`
    );
    return sendJson(res, 200, results);
  } catch (error) {
    const status = error.status >= 400 ? 502 : 500;
    return sendJson(res, status, { error: "Unable to fetch results" });
  }
};
