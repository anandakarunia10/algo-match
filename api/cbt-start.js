const { sendJson, sbRequest, readJsonBody } = require("./_lib/supabase");
const { verifySebRequest } = require("./_lib/seb");

const PUBLIC_COLUMNS =
  "question_id,course_code,topic,type,difficulty,points,status,stem,options,seb_policy,version,updated_at";

module.exports = async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }
    if (!verifySebRequest(req)) {
      return sendJson(res, 403, { error: "Forbidden" });
    }

    const body = await readJsonBody(req);
    if (!body.nim) {
      return sendJson(res, 400, { error: "nim is required" });
    }

    const durationMinutes = Number(body.duration_minutes ?? 120);
    const limit = Number(body.limit ?? 20);
    if (
      !Number.isFinite(durationMinutes) ||
      durationMinutes <= 0 ||
      !Number.isInteger(limit) ||
      limit <= 0
    ) {
      return sendJson(res, 400, {
        error: "duration_minutes and limit must be positive",
      });
    }

    const sessionParams = new URLSearchParams({
      select: "*",
      nim: `eq.${body.nim}`,
      exam_id: `eq.${body.exam_id || ""}`,
      order: "started_at.desc",
      limit: "1",
    });
    const sessions = await sbRequest(
      `/rest/v1/cbt_sessions?${sessionParams.toString()}`
    );
    const previousSession = sessions[0];
    const now = new Date();

    if (previousSession && previousSession.status === "submitted") {
      return sendJson(res, 409, { error: "Exam already submitted" });
    }

    let session = previousSession;
    if (
      !session ||
      Date.parse(session.deadline_at) <= now.getTime()
    ) {
      const startedAt = now.toISOString();
      const deadlineAt = new Date(
        now.getTime() + durationMinutes * 60 * 1000
      ).toISOString();
      const created = await sbRequest("/rest/v1/cbt_sessions", {
        method: "POST",
        body: {
          nim: body.nim,
          student_name: body.student_name,
          exam_id: body.exam_id,
          mode: "cbt_seb",
          started_at: startedAt,
          deadline_at: deadlineAt,
          status: "in_progress",
        },
        headers: {
          Prefer: "return=representation",
        },
      });
      session = created[0];
    }

    const questionParams = new URLSearchParams({
      select: PUBLIC_COLUMNS,
      status: "eq.published",
    });
    const questions = await sbRequest(
      `/rest/v1/questions?${questionParams.toString()}`
    );
    questions.sort((a, b) => {
      const aSeb = a.seb_policy && a.seb_policy.requires_seb === true;
      const bSeb = b.seb_policy && b.seb_policy.requires_seb === true;
      return Number(bSeb) - Number(aSeb);
    });

    return sendJson(res, 200, {
      session_id: session.session_id,
      exam_id: session.exam_id,
      started_at: session.started_at,
      deadline_at: session.deadline_at,
      server_now: now.toISOString(),
      seb_enforced: process.env.SEB_ENFORCE === "true",
      questions: questions.slice(0, limit),
    });
  } catch (error) {
    const status =
      error instanceof SyntaxError ? 400 : error.status >= 400 ? 502 : 500;
    return sendJson(res, status, {
      error:
        error instanceof SyntaxError
          ? "Invalid JSON body"
          : "Unable to start exam",
    });
  }
};
