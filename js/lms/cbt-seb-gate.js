import { apiStartCbtSession } from "./lms-api.js";
import { LMS_CONFIG } from "./lms-config.js";

const CBT_SESSION_KEY = "algo_cbt_session_v1";

export function initCbtSebGate({ onSessionStarted }) {
  const params = new URLSearchParams(window.location.search);
  if (params.get("mode") !== "cbt_seb") return false;

  const gate = document.getElementById("cbtSebGate");
  const form = document.getElementById("form-cbt-seb");
  const examCode = document.getElementById("cbt-seb-exam-code");
  const nimInput = document.getElementById("cbt-seb-nim");
  const nameInput = document.getElementById("cbt-seb-name");
  const error = document.getElementById("cbt-seb-error");
  const submitButton = document.getElementById("btn-cbt-seb-start");
  const sebStatus = document.getElementById("cbt-seb-status");
  const sebStatusText = document.getElementById("cbt-seb-status-text");
  const course = document.getElementById("cbt-seb-course");
  const examId = params.get("exam_id") || "ALG101-UTS";
  const sebDetected = /SafeExamBrowser|SEB/i.test(navigator.userAgent);

  [".auth-form-wrapper", "#form-login", "#form-register"].forEach((sel) => {
    document.querySelectorAll(sel).forEach((el) => el.classList.add("hidden"));
  });
  if (gate) {
    gate.classList.remove("hidden");
    gate.removeAttribute("hidden");
    gate.style.display = "block";
    gate.style.visibility = "visible";
  }
  if (examCode) examCode.textContent = examId;
  if (course) course.textContent = LMS_CONFIG.COURSE_INFO.title;
  if (sebStatus && sebStatusText) {
    sebStatus.classList.toggle("detected", sebDetected);
    sebStatusText.textContent = sebDetected
      ? "Safe Exam Browser terdeteksi"
      : "SEB belum terdeteksi — akses akan divalidasi server";
  }

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const nim = nimInput.value.trim();
    const studentName = nameInput.value.trim();

    if (!nim || !studentName) {
      error.textContent = "NIM dan Nama Lengkap wajib diisi.";
      return;
    }

    error.textContent = "";
    submitButton.disabled = true;

    try {
      const res = await apiStartCbtSession({
        nim,
        studentName,
        examId,
      });
      const activeSession = {
        ...res,
        nim,
        student_name: studentName,
        exam_id: examId,
        mode: "cbt_seb",
      };
      sessionStorage.setItem(CBT_SESSION_KEY, JSON.stringify(activeSession));
      onSessionStarted?.(activeSession);
    } catch (err) {
      if (sebStatus && sebStatusText && err.status === 403) {
        sebStatus.classList.remove("detected");
        sebStatus.classList.add("blocked");
        sebStatusText.textContent =
          "Akses diblokir server — periksa SEB atau jadwal ujian";
      }
      error.textContent =
        err.status === 409
          ? "NIM sudah memiliki sesi/submit untuk ujian tersebut."
          : err.status === 403
          ? "403 Forbidden: akses ujian ditolak server. Hubungi pengawas/dosen."
          : `Gagal memulai ujian CBT: ${err.message}`;
    } finally {
      submitButton.disabled = false;
    }
  });

  return true;
}
