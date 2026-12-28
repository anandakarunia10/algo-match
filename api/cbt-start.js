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
    const nim = String(body.nim || "").trim();
    const examId = String(body.exam_id || "").trim();
    if (!nim || !examId) {
      return sendJson(res, 400, { error: "nim and exam_id are required" });
    }

    const examParams = new URLSearchParams({
      select: "*",
      exam_id: `eq.${examId}`,
      limit: "1",
    });
    const exams = await sbRequest(`/rest/v1/exams?${examParams.toString()}`);
    const exam = exams[0];
    if (!exam || !exam.is_published) {
      return sendJson(res, 404, { error: "Exam not found or unpublished" });
    }

    const now = new Date();
    const nowMs = now.getTime();
    if (Date.parse(exam.starts_at) > nowMs || Date.parse(exam.ends_at) < nowMs) {
      return sendJson(res, 403, { error: "Exam is outside scheduled window" });
    }

    const durationMinutes = Number(exam.duration_minutes) || 60;
    const limit =
      Number.isInteger(exam.question_limit) && exam.question_limit > 0
        ? exam.question_limit
        : Number.isInteger(Number(body.limit)) && Number(body.limit) > 0
        ? Number(body.limit)
        : 20;

    const sessionParams = new URLSearchParams({
      select: "*",
      nim: `eq.${nim}`,
      exam_id: `eq.${examId}`,
      order: "started_at.desc",
      limit: "1",
    });
    const sessions = await sbRequest(
      `/rest/v1/cbt_sessions?${sessionParams.toString()}`
    );
    const previousSession = sessions[0];

    if (previousSession && previousSession.status === "submitted") {
      return sendJson(res, 409, { error: "Exam already submitted" });
    }

    let session = previousSession;
    if (!session || Date.parse(session.deadline_at) <= nowMs) {
      if (session && session.status === "in_progress") {
        await sbRequest(
          `/rest/v1/cbt_sessions?session_id=eq.${encodeURIComponent(
            session.session_id
          )}`,
          {
            method: "PATCH",
            body: { status: "expired" },
            headers: { Prefer: "return=minimal" },
          }
        );
      }

      const startedAt = now.toISOString();
      const deadlineAt = new Date(
        nowMs + durationMinutes * 60 * 1000
      ).toISOString();
      const created = await sbRequest("/rest/v1/cbt_sessions", {
        method: "POST",
        body: {
          nim,
          student_name: body.student_name || null,
          exam_id: examId,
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

    let questions = [];
    const mappedParams = new URLSearchParams({
      select: "question_id,sort_order",
      exam_id: `eq.${examId}`,
      order: "sort_order.asc",
    });
    const mappedRows = await sbRequest(
      `/rest/v1/exam_questions?${mappedParams.toString()}`
    );

    if (Array.isArray(mappedRows) && mappedRows.length > 0) {
      const ids = mappedRows.map((r) => r.question_id);
      const qParams = new URLSearchParams({
        select: PUBLIC_COLUMNS,
        status: "eq.published",
        question_id: `in.(${ids.join(",")})`,
      });
      const fetched = await sbRequest(`/rest/v1/questions?${qParams.toString()}`);
      const byId = new Map(fetched.map((q) => [q.question_id, q]));
      questions = mappedRows.map((r) => byId.get(r.question_id)).filter(Boolean);
    } else {
      const qParams = new URLSearchParams({
        select: PUBLIC_COLUMNS,
        status: "eq.published",
        course_code: `eq.${exam.course_code}`,
      });
      questions = await sbRequest(`/rest/v1/questions?${qParams.toString()}`);
      questions.sort((a, b) => {
        const aSeb = a.seb_policy && a.seb_policy.requires_seb === true;
        const bSeb = b.seb_policy && b.seb_policy.requires_seb === true;
        return Number(bSeb) - Number(aSeb);
      });
    }

    return sendJson(res, 200, {
      session_id: session.session_id,
      exam_id: session.exam_id,
      title: exam.title,
      passing_score: exam.passing_score,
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