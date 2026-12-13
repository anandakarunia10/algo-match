import { LMS_CONFIG } from "./lms-config.js";

const REQUEST_TIMEOUT_MS = 12000;

async function postToWebhook(payload) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(LMS_CONFIG.WEBHOOK_URL, {
      method: "POST",
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new Error(
        "Respon server tidak valid. Pastikan deployment Apps Script berstatus 'Siapa saja'."
      );
    }
    return parsed;
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error("Waktu verifikasi habis (timeout). Periksa koneksi internet lalu coba lagi.");
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function apiRegisterUser({ nama, nim, kelas, role, passwordHash }) {
  return postToWebhook({ action: "register", nama, nim, kelas, role, passwordHash });
}

export async function apiLoginUser({ nim, passwordHash }) {
  const perangkat = /Android|iPhone|iPad/i.test(navigator.userAgent) ? "Mobile" : "Desktop";
  return postToWebhook({ action: "login", nim, passwordHash, perangkat });
}

export async function apiGetDashboardData(nim) {
  return postToWebhook({ action: "get_dashboard", nim });
}

const VIDEO_LOG_QUEUE_KEY = "algo_lms_video_log_queue";

function getVideoLogQueue() {
  try {
    return JSON.parse(localStorage.getItem(VIDEO_LOG_QUEUE_KEY) || "[]");
  } catch {
    return [];
  }
}

export async function flushVideoLogQueue() {
  const queue = getVideoLogQueue();
  if (!queue.length) return;
  const remaining = [];
  for (const item of queue) {
    try {
      const res = await postToWebhook({ action: "log_video", ...item });
      if (res?.status !== "success") remaining.push(item);
    } catch {
      remaining.push(item);
    }
  }
  localStorage.setItem(VIDEO_LOG_QUEUE_KEY, JSON.stringify(remaining));
}

export async function apiLogVideo(payload) {
  await flushVideoLogQueue();
  try {
    const res = await postToWebhook({ action: "log_video", ...payload });
    if (res?.status !== "success") throw new Error(res?.message || "Failed");
    return res;
  } catch (err) {
    const queue = getVideoLogQueue();
    queue.push(payload);
    localStorage.setItem(VIDEO_LOG_QUEUE_KEY, JSON.stringify(queue));
    throw err;
  }
}

export async function apiSubmitEvaluasi({ nim, nama, skor }) {
  return postToWebhook({
    action: "submit_evaluasi",
    nim,
    nama,
    skor,
  });
}

export async function apiSubmitTugas({ nim, nama, kelas, judulTugas, linkJawaban, catatan }) {
  return postToWebhook({
    action: "submit_tugas",
    nim,
    nama,
    kelas,
    judulTugas,
    linkJawaban,
    catatan,
  });
}

export async function apiGetDosenData() {
  return postToWebhook({ action: "get_dosen_data" });
}

export async function apiAddMateri({ pertemuan, judul, deskripsi, tipe, link }) {
  return postToWebhook({
    action: "add_materi",
    pertemuan,
    judul,
    deskripsi,
    tipe,
    link,
  });
}

export async function apiUpdateMateri({ rowNumber, pertemuan, judul, deskripsi, tipe, link }) {
  return postToWebhook({
    action: "update_materi",
    rowNumber,
    pertemuan,
    judul,
    deskripsi,
    tipe,
    link,
  });
}

export async function apiDeleteMateri(rowNumber) {
  return postToWebhook({
    action: "delete_materi",
    rowNumber,
  });
}

export async function apiGradeTugas({ rowNumber, nilai }) {
  return postToWebhook({
    action: "grade_tugas",
    rowNumber,
    nilai,
  });
}