const { sendJson, sbRequest, readJsonBody } = require("./_lib/supabase");
const { verifySebRequest } = require("./_lib/seb");

module.exports = async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }

    const body = await readJsonBody(req);
    if (!["cbt_seb", "practice"].includes(body.mode)) {
      return sendJson(res, 400, { error: "Invalid mode" });
    }
    if (!body.session_id) {
      return sendJson(res, 400, { error: "session_id is required" });
    }
    if (
      !body.answers ||
      typeof body.answers !== "object" ||
      Array.isArray(body.answers)
    ) {
      return sendJson(res, 400, { error: "answers must be an object" });
    }

    if (body.mode === "cbt_seb") {
      if (!verifySebRequest(req)) {
        return sendJson(res, 403, { error: "Forbidden" });
      }
      const sessionParams = new URLSearchParams({
        select: "*",
        session_id: `eq.${body.session_id}`,
        limit: "1",
      });
      const sessions = await sbRequest(
        `/rest/v1/cbt_sessions?${sessionParams.toString()}`
      );
      const session = sessions[0];
      if (!session) {
        return sendJson(res, 404, { error: "Session not found" });
      }
      if (session.status === "submitted") {
        return sendJson(res, 409, { error: "Session already submitted" });
      }
      if (
        Date.parse(session.deadline_at) <
        Date.now() - 30 * 1000
      ) {
        return sendJson(res, 409, { error: "Session deadline exceeded" });
      }
    }

    const questionIds = Object.keys(body.answers);
    let questions = [];
    if (questionIds.length > 0) {
      const questionParams = new URLSearchParams({
        select: "question_id,points,correct_option_id,explanation",
        question_id: `in.(${questionIds.join(",")})`,
      });
      questions = await sbRequest(
        `/rest/v1/questions?${questionParams.toString()}`
      );
    }

    const questionsById = new Map(
      questions.map((question) => [question.question_id, question])
    );
    let score = 0;
    let maxScore = 0;
    const review = questionIds.map((questionId) => {
      const question = questionsById.get(questionId);
      const selectedOptionId = body.answers[questionId];
      const points = question ? Number(question.points) || 0 : 0;
      const isCorrect =
        Boolean(question) &&
        selectedOptionId === question.correct_option_id;
      const earnedPoints = isCorrect ? points : 0;
      score += earnedPoints;
      maxScore += points;

      const item = {
        question_id: questionId,
        selected_option_id: selectedOptionId,
        points,
        earned_points: earnedPoints,
        is_correct: isCorrect,
      };
      if (body.mode === "practice") {
        item.correct_option_id = question
          ? question.correct_option_id
          : null;
        item.explanation = question ? question.explanation : null;
      }
      return item;
    });

    const submittedAt = new Date().toISOString();
    const resultRows = await sbRequest("/rest/v1/cbt_results", {
      method: "POST",
      body: {
        session_id: body.session_id,
        nim: body.nim,
        student_name: body.student_name,
        exam_id: body.exam_id,
        mode: body.mode,
        answers: body.answers,
        score,
        max_score: maxScore,
        submitted_at: submittedAt,
      },
      headers: {
        Prefer: "return=representation",
      },
    });
    const result = resultRows[0];

    if (body.mode === "cbt_seb") {
      await sbRequest(
        `/rest/v1/cbt_sessions?session_id=eq.${encodeURIComponent(
          body.session_id
        )}`,
        {
          method: "PATCH",
          body: {
            status: "submitted",
            submitted_at: submittedAt,
          },
          headers: {
            Prefer: "return=representation",
          },
        }
      );
    }

    const percentage =
      maxScore > 0 ? Math.round((score / maxScore) * 10000) / 100 : 0;
    return sendJson(res, 200, {
      result_id: result.id,
      exam_id: body.exam_id,
      mode: body.mode,
      score,
      max_score: maxScore,
      percentage,
      submitted_at: submittedAt,
      review,
    });
  } catch (error) {
    const status =
      error instanceof SyntaxError ? 400 : error.status >= 400 ? 502 : 500;
    return sendJson(res, status, {
      error:
        error instanceof SyntaxError
          ? "Invalid JSON body"
          : "Unable to submit exam",
    });
  }
};
