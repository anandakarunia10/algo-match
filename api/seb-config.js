const { sendJson, sbRequest } = require("./_lib/supabase");
const { verifyAdminKey } = require("./_lib/seb");

function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildSebPlist({ startUrl, quitUrl, examTitle }) {
  const safeStartUrl = escapeXml(startUrl);
  const safeQuitUrl = escapeXml(quitUrl);
  const safeTitle = escapeXml(examTitle);

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>originatorVersion</key>
  <string>SEB_Win_3.7.0</string>
  <key>startURL</key>
  <string>${safeStartUrl}</string>
  <key>startURLAllowDeepLink</key>
  <false/>
  <key>sendBrowserExamKey</key>
  <true/>
  <key>examKeySalt</key>
  <string>${safeTitle}</string>
  <key>browserViewMode</key>
  <integer>0</integer>
  <key>allowQuit</key>
  <true/>
  <key>quitURL</key>
  <string>${safeQuitUrl}</string>
  <key>quitURLConfirm</key>
  <true/>
  <key>showTaskBar</key>
  <true/>
  <key>showReloadButton</key>
  <true/>
  <key>allowSpellCheck</key>
  <false/>
  <key>allowWlan</key>
  <true/>
  <key>enableBrowserWindowToolbar</key>
  <false/>
  <key>enableRightMouse</key>
  <false/>
  <key>enablePrintScreen</key>
  <false/>
  <key>enableAltTab</key>
  <false/>
  <key>enableCtrlEsc</key>
  <false/>
  <key>enableAltF4</key>
  <false/>
  <key>enableStartMenu</key>
  <false/>
  <key>allowVirtualMachine</key>
  <false/>
  <key>allowScreenSharing</key>
  <false/>
  <key>urlFilterEnable</key>
  <false/>
</dict>
</plist>
`;
}

module.exports = async function handler(req, res) {
  try {
    if (req.method !== "GET") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }
    if (!verifyAdminKey(req)) {
      return sendJson(res, 401, { error: "Unauthorized" });
    }

    const url = new URL(req.url, "http://localhost");
    const examId = String(url.searchParams.get("exam_id") || "").trim();
    if (!examId) {
      return sendJson(res, 400, { error: "exam_id is required" });
    }

    const params = new URLSearchParams({
      select: "exam_id,title,course_code,is_published",
      exam_id: `eq.${examId}`,
      limit: "1",
    });
    const exams = await sbRequest(`/rest/v1/exams?${params.toString()}`);
    const exam = exams[0];
    if (!exam) {
      return sendJson(res, 404, { error: "Exam not found" });
    }

    const baseUrl =
      process.env.APP_BASE_URL || "https://algo-match-nine.vercel.app";
    const startUrl = `${baseUrl}/kelas-digital.html?mode=cbt_seb&exam_id=${encodeURIComponent(
      exam.exam_id
    )}`;
    const quitUrl = `${baseUrl}/`;

    const xml = buildSebPlist({
      startUrl,
      quitUrl,
      examTitle: exam.title || exam.exam_id,
    });

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/seb; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${exam.exam_id}.seb"`
    );
    res.setHeader("Cache-Control", "no-store");
    return res.end(xml);
  } catch (error) {
    const status = error.status >= 400 ? 502 : 500;
    return sendJson(res, status, { error: "Unable to generate SEB config" });
  }
};