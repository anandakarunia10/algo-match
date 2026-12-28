const { sendJson, sbRequest, readJsonBody } = require("./_lib/supabase");
const { verifyAdminKey } = require("./_lib/seb");

const PUBLIC_COLUMNS =
  "question_id,course_code,topic,type,difficulty,points,status,stem,options,seb_policy,version,updated_at";

module.exports = async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const url = new URL(req.url, "http://localhost");
      const includeDraft = url.searchParams.get("include_draft") === "1";

      if (includeDraft && !verifyAdminKey(req)) {
        return sendJson(res, 401, { error: "Unauthorized" });
      }

      const params = new URLSearchParams();
      params.set("select", includeDraft ? "*" : PUBLIC_COLUMNS);
      if (!includeDraft) {
        params.set("status", "eq.published");
      }

      const topic = url.searchParams.get("topic");
      if (topic && topic !== "ALL") {
        params.set("topic", `eq.${topic}`);
      }

      const questions = await sbRequest(
        `/rest/v1/questions?${params.toString()}`
      );
      return sendJson(res, 200, questions);
    }

    if (req.method === "POST") {
      if (!verifyAdminKey(req)) {
        return sendJson(res, 401, { error: "Unauthorized" });
      }

      const body = await readJsonBody(req);
      const rows = Array.isArray(body) ? body : [body];
      if (
        rows.length === 0 ||
        rows.some((row) => !row || !row.question_id)
      ) {
        return sendJson(res, 400, { error: "question_id is required" });
      }

      const questions = await sbRequest(
        "/rest/v1/questions?on_conflict=question_id",
        {
          method: "POST",
          body,
          headers: {
            Prefer: "resolution=merge-duplicates,return=representation",
          },
        }
      );
      return sendJson(res, 200, questions);
    }

    if (req.method === "DELETE") {
      if (!verifyAdminKey(req)) {
        return sendJson(res, 401, { error: "Unauthorized" });
      }

      const url = new URL(req.url, "http://localhost");
      const questionId = url.searchParams.get("question_id");
      if (!questionId) {
        return sendJson(res, 400, { error: "question_id is required" });
      }

      const params = new URLSearchParams({
        question_id: `eq.${questionId}`,
      });
      await sbRequest(`/rest/v1/questions?${params.toString()}`, {
        method: "DELETE",
        headers: {
          Prefer: "return=representation",
        },
      });
      return sendJson(res, 200, { deleted: true });
    }

    return sendJson(res, 405, { error: "Method not allowed" });
  } catch (error) {
    const status =
      error instanceof SyntaxError ? 400 : error.status >= 400 ? 502 : 500;
    return sendJson(res, status, {
      error:
        error instanceof SyntaxError
          ? "Invalid JSON body"
          : "Unable to process request",
    });
  }
};
