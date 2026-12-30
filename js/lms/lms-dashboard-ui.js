import { LMS_CONFIG } from "./lms-config.js";
import { clearSession, getSession } from "./lms-session.js";
import {
  apiGetDashboardData,
  apiSubmitEvaluasi,
  apiSubmitTugas,
  apiGetDosenData,
  apiAddMateri,
  apiUpdateMateri,
  apiDeleteMateri,
  apiGradeTugas,
  apiLogVideo,
  flushVideoLogQueue,
  apiStartCbtSession,
  apiSubmitCbtExam,
} from "./lms-api.js";

let cachedDosenMateri = [];
let cachedLoginLogs = [];
let cachedVideoLogs = [];
let cachedDosenSnapshot = {};
let recapActiveView = "cbt";
let recapRows = [];
let questionBankData = [];
let questionBankNotify = null;
let examSetData = [];
let practiceIndex = 0;
let practiceBatchIndex = 0;
let practiceProgress = { topics: {} };
let practiceConfirmCallback = null;
let practiceConfirmReturnFocus = null;
let activeCbtExam = null;
let cbtSessionId = null;
let cbtPayload = null;
let cbtSubmitting = false;
let cbtIndex = 0;
let cbtAnswers = new Map();
let cbtTimerId = null;
let cbtDeadline = 0;
const $ = (id) => document.getElementById(id);
const CBT_SESSION_STORAGE_KEY = "algo_cbt_session_v1";

const MATERIAL_TYPE_MAP = {
  "Modul PDF": "pdf",
  pdf: "pdf",
  Video: "video",
  video: "video",
  Slide: "slide",
  slide: "slide",
  Referensi: "article",
  article: "article",
  "E-Book Web": "ebook",
  ebook: "ebook",
};

const MATERIAL_TYPE_LABELS = {
  video: "Video",
  pdf: "Modul PDF",
  slide: "Slide",
  ebook: "E-Book Web",
  article: "Referensi",
};

const MATERIAL_TYPE_TO_SELECT_VALUE = {
  pdf: "Modul PDF",
  video: "Video",
  slide: "Slide",
  article: "Referensi",
  ebook: "E-Book Web",
};

function normalizeMaterialType(rawType) {
  const key = String(rawType || "").trim();
  return MATERIAL_TYPE_MAP[key] || MATERIAL_TYPE_MAP[key.toLowerCase()] || "article";
}

function normalizeMaterialUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed || /^(javascript|data|vbscript):/i.test(trimmed)) {
    return { valid: false, error: "URL materi tidak valid atau protokol tidak diizinkan." };
  }
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed.replace(/^http:\/\//i, "https://") : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== "https:") {
      return { valid: false, error: "Format URL materi tidak valid." };
    }
    const url = parsed.toString();
    const driveMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    const embedUrl = driveMatch
      ? `https://drive.google.com/file/d/${driveMatch[1]}/preview`
      : getYouTubeEmbedUrl(url) || url;
    return { valid: true, url, embedUrl };
  } catch {
    return { valid: false, error: "Format URL materi tidak valid." };
  }
}
const QUESTION_BANK_STORAGE_KEY = "algo_lms_question_bank";
const EXAM_SET_STORAGE_KEY = "algo_lms_exam_sets";
const PRACTICE_PROGRESS_STORAGE_KEY = "algo_lms_practice_progress";
const PRACTICE_SUBMIT_QUEUE_KEY = "algo_lms_practice_queue";
const PRACTICE_BATCH_SIZE = 10;
let practiceQueueFlushing = false;

const EVAL_QUESTIONS = [
  {
    q: "Urutan langkah-langkah logis, terstruktur, dan sistematis yang disusun untuk menyelesaikan suatu masalah disebut...",
    options: ["Kompilasi", "Algoritma", "Sintaksis", "Debugging"],
    answer: 1,
  },
  {
    q: "Simbol flowchart berbentuk oval atau kapsul (Terminator) berfungsi untuk menyatakan...",
    options: [
      "Proses perhitungan aritmatika",
      "Pengambilan keputusan kondisi",
      "Awal (Start) dan akhir (End) suatu program",
      "Input dan output data",
    ],
    answer: 2,
  },
  {
    q: "Simbol belah ketupat (Diamond / Decision) pada diagram alir digunakan ketika program membutuhkan...",
    options: [
      "Percabangan kondisi dengan hasil Ya atau Tidak",
      "Deklarasi variabel baru",
      "Tampilan hasil ke layar monitor",
      "Penghentian paksa seluruh proses",
    ],
    answer: 0,
  },
  {
    q: "Manakah simbol flowchart yang tepat digunakan untuk membaca masukan data dari pengguna (READ nilai)?",
    options: [
      "Persegi panjang (Process)",
      "Jajar genjang (Input/Output)",
      "Belah ketupat (Decision)",
      "Lingkaran kecil (Connector)",
    ],
    answer: 1,
  },
  {
    q: "Tiga struktur dasar utama dalam penyusunan algoritma pemrograman adalah...",
    options: [
      "Runtunan (Sequence), Percabangan (Selection), dan Perulangan (Looping)",
      "Input, Kompilasi, dan Eksekusi",
      "Variabel, Konstanta, dan Tipe Data",
      "Flowchart, Pseudocode, dan Bahasa Mesin",
    ],
    answer: 0,
  },
  {
    q: "Tujuan utama penulisan algoritma menggunakan pseudocode adalah...",
    options: [
      "Menjalankan kode langsung tanpa melalui compiler",
      "Menggambarkan logika program dalam notasi terstruktur yang mudah dipahami manusia",
      "Menggantikan seluruh fungsi diagram alir secara visual",
      "Menyimpan data secara permanen ke dalam basis data",
    ],
    answer: 1,
  },
  {
    q: "Perhatikan potongan pseudocode: IF nilai >= 75 THEN PRINT 'Lulus' ELSE PRINT 'Remedial'. Jika diberikan input nilai = 75, keluaran yang tampil adalah...",
    options: ["Remedial", "Error sintaksis", "Lulus", "Tidak menampilkan keluaran"],
    answer: 2,
  },
  {
    q: "Pada struktur perulangan pseudocode: FOR i <- 1 TO 5 DO PRINT i, berapa kali perintah PRINT i akan dieksekusi?",
    options: ["4 kali", "5 kali", "6 kali", "Tak terbatas"],
    answer: 1,
  },
  {
    q: "Tipe data yang paling tepat dalam algoritma untuk menyimpan status kebenaran bernilai TRUE atau FALSE adalah...",
    options: ["Integer", "String", "Float", "Boolean"],
    answer: 3,
  },
  {
    q: "Diketahui nilai awal A <- 10 dan B <- 5, kemudian dijalankan instruksi A <- A + B lalu B <- A - B. Nilai akhir dari variabel B adalah...",
    options: ["5", "10", "15", "20"],
    answer: 1,
  },
];

function getYouTubeEmbedUrl(url) {
  if (!url) return null;
  const match = String(url).match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  return match ? `https://www.youtube.com/embed/${match[1]}?rel=0` : null;
}

function toggleMobileSidebar(forceClose = false) {
  const sidebar = $("lms-sidebar");
  const backdrop = $("sidebar-backdrop");
  if (!sidebar || !backdrop) return;
  const open = forceClose ? false : !sidebar.classList.contains("open");
  sidebar.classList.toggle("open", open);
  backdrop.classList.toggle("hidden", !open);
}

function switchSidebarTab(targetId) {
  flushAllVideoSessions();
  const role = getSession()?.role;
  const isDosen = role === "dosen" || role === "admin";
  if (targetId?.startsWith("dosen-") && !isDosen) {
    targetId = "mhs-pendahuluan";
    recapRows = [];
    if ($("recap-tbody")) $("recap-tbody").innerHTML = "";
  }
  if (targetId?.startsWith("dosen-")) {
    localStorage.setItem("algo_lms_active_tab_dosen", targetId);
  } else if (targetId?.startsWith("mhs-")) {
    localStorage.setItem("algo_lms_active_tab_mhs", targetId);
  }
  document.querySelectorAll(".sidebar-nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-lms-tab") === targetId);
  });
  document.querySelectorAll(".lms-panel").forEach((panel) => {
    panel.classList.toggle("hidden", panel.id !== `panel-${targetId}`);
  });
  toggleMobileSidebar(true);
}

function renderTujuanPembelajaran() {
  const { title, description, cpmk } = LMS_CONFIG.COURSE_INFO;
  $("course-title").textContent = title;
  $("course-desc").textContent = description;
  const box = $("cpmk-list");
  if (box) {
    box.innerHTML = cpmk
      .map((c) => `<div class="cpmk-item"><span class="cpmk-code">${c.code}</span><p class="cpmk-text">${c.text}</p></div>`)
      .join("");
  }
}

function renderGameStats(stats) {
  $("stat-lvl1").textContent = `${stats.scoreLevel1} / 60`;
  $("stat-lvl2").textContent = `${stats.scoreLevel2} / 60`;
  $("stat-total").textContent = `${stats.totalScore} Poin (${stats.totalStars} ★)`;
  $("stat-status").textContent = stats.status;
}

const activeVideoSessions = new Map();
let ytApiPromise = null;

function formatLocalDateTime(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function extractYouTubeId(url) {
  const match = String(url || "").match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

function loadYouTubeAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === "function") prev();
      resolve(window.YT);
    };
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

function isVideoEnded(v) {
  return (
    v?.endedByPlayer === true ||
    v?.statusTuntas === "Tuntas" ||
    v?.selesai === true ||
    v?.status === "ENDED"
  );
}

function flushVideoSession(row) {
  const s = activeVideoSessions.get(row);
  if (!s) return;
  if (s.playStartMs) {
    s.durasiDetik += Math.round((Date.now() - s.playStartMs) / 1000);
    s.playStartMs = null;
    if (s.player?.getCurrentTime) {
      s.posisiDetikTerakhir = Math.round(s.player.getCurrentTime() || 0);
      s.maxPosDetik = Math.max(s.maxPosDetik || 0, s.posisiDetikTerakhir);
    }
  } else if (!s.waktuMulai) {
    s.waktuMulai = formatLocalDateTime(new Date(s.openedMs));
    s.durasiDetik = Math.round((Date.now() - s.openedMs) / 1000);
  }
  const endedByPlayer = s.endedByPlayer === true;
  if (endedByPlayer) activeVideoSessions.delete(row);
  if (s.durasiDetik < 3 || !s.user?.nim) return;
  apiLogVideo({
    sessionId: s.sessionId,
    embedKey: s.embedKey,
    nim: s.user.nim,
    nama: s.user.nama,
    pertemuan: s.pertemuan,
    judulMateri: s.judulMateri,
    waktuMulai: s.waktuMulai,
    waktuSelesai: formatLocalDateTime(new Date()),
    durasiDetik: s.durasiDetik,
    posisiDetikTerakhir: s.posisiDetikTerakhir,
    maxPosDetik: s.maxPosDetik || s.posisiDetikTerakhir || 0,
    endedByPlayer,
    selesai: endedByPlayer,
  }).catch(() => {});
}

function flushAllVideoSessions() {
  Array.from(activeVideoSessions.keys()).forEach((row) => flushVideoSession(row));
}

function startVideoSession(row, user) {
  if (activeVideoSessions.has(row)) return;
  const iframe = row.querySelector("iframe[data-yt-id]");
  if (!iframe || !user?.nim) return;
  const ytId = iframe.dataset.ytId || "unknown";
  const slot = row.dataset.materiKey || row.dataset.judul || "0";
  const session = {
    sessionId: `${user.nim}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    embedKey: `yt:${ytId}:${slot}`,
    user,
    pertemuan: row.dataset.pertemuan || "",
    judulMateri: row.dataset.judul || "",
    waktuMulai: null,
    durasiDetik: 0,
    posisiDetikTerakhir: 0,
    maxPosDetik: 0,
    endedByPlayer: false,
    playStartMs: null,
    openedMs: Date.now(),
    player: null,
  };
  activeVideoSessions.set(row, session);
  loadYouTubeAPI().then((YT) => {
    if (!YT?.Player || !activeVideoSessions.has(row)) return;
    session.player = new YT.Player(iframe, {
      events: {
        onStateChange: (ev) => {
          if (ev.data === YT.PlayerState.PLAYING) {
            if (!session.waktuMulai) session.waktuMulai = formatLocalDateTime(new Date());
            session.playStartMs = Date.now();
          } else if (ev.data === YT.PlayerState.PAUSED || ev.data === YT.PlayerState.ENDED) {
            if (session.playStartMs) {
              session.durasiDetik += Math.round((Date.now() - session.playStartMs) / 1000);
              session.playStartMs = null;
            }
            if (session.player?.getCurrentTime) {
              session.posisiDetikTerakhir = Math.round(session.player.getCurrentTime() || 0);
              session.maxPosDetik = Math.max(session.maxPosDetik || 0, session.posisiDetikTerakhir);
            }
            if (ev.data === YT.PlayerState.ENDED) {
              session.endedByPlayer = true;
              flushVideoSession(row);
            }
          }
        },
      },
    });
  });
}

function getMateriDoneMap(nim) {
  try {
    return JSON.parse(localStorage.getItem(`algo_lms_materi_done_${nim}`) || "{}");
  } catch {
    return {};
  }
}

function markMateriDone(nim, key) {
  const map = getMateriDoneMap(nim);
  if (map[key]) return;
  map[key] = true;
  localStorage.setItem(`algo_lms_materi_done_${nim}`, JSON.stringify(map));
}

function renderMateriList(list, ctx = {}) {
  const container = $("lms-materi-grid");
  if (!container) return;
  if (!list?.length) {
    container.innerHTML = `<div class="empty-state-box">Belum ada materi yang diunggah pada tab 'Materi' di Spreadsheet.</div>`;
    return;
  }

  const { user, tugas = [], evaluasi = null, notify } = ctx;
  const doneMap = user?.nim ? getMateriDoneMap(user.nim) : {};

  const groups = [];
  const groupMap = new Map();
  list.forEach((m) => {
    const key = m.pertemuan || "Pertemuan 1";
    if (!groupMap.has(key)) {
      const grp = { title: key, items: [] };
      groupMap.set(key, grp);
      groups.push(grp);
    }
    groupMap.get(key).items.push(m);
  });

  const hasEvalScore = evaluasi && evaluasi.skor !== undefined && evaluasi.skor !== "";

  container.innerHTML = groups
    .map((grp, gIdx) => {
      const materiRows = grp.items
        .map((m, mIdx) => {
          const itemKey = `${grp.title}::${m.judul || mIdx}`;
          const isDone = !!doneMap[itemKey];
          const normType = normalizeMaterialType(m.tipe);
          const rawLink = m.link || m.url || "";
          const urlInfo = normalizeMaterialUrl(rawLink);
          const safeUrl = urlInfo.valid ? urlInfo.url : "#";
          const embedUrl = getYouTubeEmbedUrl(safeUrl);
          const ytId = extractYouTubeId(safeUrl);
          const apiEmbedUrl = embedUrl
            ? `${embedUrl}${embedUrl.includes("?") ? "&" : "?"}enablejsapi=1`
            : null;
          const mediaContent = apiEmbedUrl
            ? `<div class="video-embed-wrapper">
                 <iframe src="${apiEmbedUrl}" data-yt-id="${ytId || ""}" title="${m.judul}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy"></iframe>
               </div>
               <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm acc-yt-fallback">Buka Video di YouTube</a>`
            : urlInfo.valid && urlInfo.embedUrl !== safeUrl
              ? `<div class="video-embed-wrapper">
                   <iframe src="${urlInfo.embedUrl}" title="${m.judul}" allowfullscreen loading="lazy"></iframe>
                 </div>
                 <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm acc-yt-fallback">Buka di tab baru</a>`
              : `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Buka di tab baru</a>`;

          return `
            <div class="acc-row" data-materi-key="${itemKey}" data-pertemuan="${grp.title}" data-judul="${m.judul}">
              <button type="button" class="acc-row-main">
                <span class="acc-icon acc-icon-blue">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>
                </span>
                <span class="acc-info">
                  <span class="acc-title">${m.judul}</span>
                  <span class="acc-sub"><span class="badge badge-blue">${MATERIAL_TYPE_LABELS[normType] || "Materi"}</span> • ${m.deskripsi || "Pelajari bahan ajar ini"}</span>
                </span>
                <span class="acc-status ${isDone ? "acc-status-done" : "acc-status-todo"}">${isDone ? "✓ Done" : "To do"}</span>
              </button>
              <div class="acc-detail hidden">
                ${mediaContent}
              </div>
            </div>`;
        })
        .join("");

      const topicTugasTitle = `Tugas ${grp.title}`;
      const topicTugasList = tugas.filter(
        (t) =>
          (t.judulTugas || "").toLowerCase().includes(grp.title.toLowerCase()) ||
          (t.judulTugas || "").toLowerCase() === topicTugasTitle.toLowerCase()
      );
      const isTugasDone = topicTugasList.length > 0;
      const tugasHistoryId = `acc-tugas-history-${gIdx}`;

      const tugasRow = `
        <div class="acc-row" data-tugas-topic="${grp.title}">
          <button type="button" class="acc-row-main">
            <span class="acc-icon acc-icon-orange">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 3h6"></path><path d="M10 3v5l-4 7a3 3 0 0 0 2.6 4.5h6.8A3 3 0 0 0 18 15l-4-7V3"></path></svg>
            </span>
            <span class="acc-info">
              <span class="acc-title">Aktivitas &amp; Pengumpulan Tugas (${grp.title})</span>
              <span class="acc-sub">Kumpulkan tautan hasil praktikum untuk ${grp.title}</span>
            </span>
            <span class="acc-status ${isTugasDone ? "acc-status-done" : "acc-status-todo"}">${isTugasDone ? "✓ Done" : "To do"}</span>
          </button>
          <div class="acc-detail hidden">
            <form class="acc-inline-form" data-topic-form="${topicTugasTitle}">
              <div class="form-group">
                <label class="form-label">Link Jawaban (Google Drive / GitHub / Docs)</label>
                <input type="url" name="linkJawaban" class="form-input" placeholder="https://drive.google.com/..." required />
              </div>
              <div class="form-group">
                <label class="form-label">Catatan Tambahan (Opsional)</label>
                <textarea name="catatan" class="form-input" rows="2" placeholder="Ringkasan pengerjaan..."></textarea>
              </div>
              <button type="submit" class="btn btn-primary btn-sm">Kirim Jawaban Tugas</button>
            </form>
            <div id="${tugasHistoryId}" class="tugas-history-list" style="margin-top: 14px;"></div>
          </div>
        </div>`;

      const evalRow =
        gIdx === groups.length - 1
          ? `<div class="acc-row" data-eval-row="true">
               <button type="button" class="acc-row-main">
                 <span class="acc-icon acc-icon-purple">
                   <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
                 </span>
                 <span class="acc-info">
                   <span class="acc-title">Kuis Evaluasi Algoritma &amp; Flowchart (10 Soal)</span>
                   <span class="acc-sub">Asesmen akhir pemahaman algoritma &amp; flowchart</span>
                 </span>
                 <span class="acc-status ${hasEvalScore ? "acc-status-done" : "acc-status-todo"}">${hasEvalScore ? "✓ Done" : "To do"}</span>
               </button>
               <div class="acc-detail hidden">
                 <div id="eval-quiz-container"></div>
               </div>
             </div>`
          : "";

      return `
        <div class="acc-topic ${gIdx === 0 ? "open" : ""}">
          <button type="button" class="acc-topic-header">
            <span class="acc-topic-left">
              <span class="acc-topic-num">${gIdx + 1}</span>
              <span class="acc-topic-title">${grp.title}</span>
            </span>
            <span class="acc-chevron">▾</span>
          </button>
          <div class="acc-topic-body">
            ${materiRows}
            ${tugasRow}
            ${evalRow}
          </div>
        </div>`;
    })
    .join("");

  groups.forEach((grp, gIdx) => {
    const topicTugasTitle = `Tugas ${grp.title}`;
    const topicTugasList = tugas.filter(
      (t) =>
        (t.judulTugas || "").toLowerCase().includes(grp.title.toLowerCase()) ||
        (t.judulTugas || "").toLowerCase() === topicTugasTitle.toLowerCase()
    );
    renderTugasHistory(topicTugasList, `acc-tugas-history-${gIdx}`);
  });

  if (groups.length > 0) {
    renderEvaluasiQuiz(user, evaluasi, notify);
  }

  container.querySelectorAll(".acc-topic-header").forEach((hdr) => {
    hdr.addEventListener("click", () => {
      hdr.closest(".acc-topic")?.classList.toggle("open");
    });
  });

  container.querySelectorAll(".acc-detail").forEach((detail) => {
    detail.addEventListener("click", (e) => e.stopPropagation());
  });

  container.querySelectorAll(".acc-row-main").forEach((btn) => {
    btn.addEventListener("click", () => {
      const row = btn.closest(".acc-row");
      const detail = row?.querySelector(".acc-detail");
      if (!row || !detail) return;
      const isOpening = detail.classList.contains("hidden");
      detail.classList.toggle("hidden");

      if (row.querySelector("iframe[data-yt-id]")) {
        if (isOpening) {
          startVideoSession(row, user);
        } else {
          flushVideoSession(row);
        }
      }

      const mKey = row.dataset.materiKey;
      if (mKey && user?.nim) {
        markMateriDone(user.nim, mKey);
        const badge = row.querySelector(".acc-status");
        if (badge) {
          badge.className = "acc-status acc-status-done";
          badge.textContent = "✓ Done";
        }
      }
    });
  });

  container.querySelectorAll(".acc-inline-form").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!user) return;
      const submitBtn = form.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      submitBtn.textContent = "Mengirim Tugas...";
      try {
        const res = await apiSubmitTugas({
          nim: user.nim,
          nama: user.nama,
          kelas: user.kelas,
          judulTugas: form.dataset.topicForm,
          linkJawaban: form.querySelector('[name="linkJawaban"]').value.trim(),
          catatan: form.querySelector('[name="catatan"]').value.trim(),
        });
        if (res.status === "success") {
          form.reset();
          notify?.(`✓ ${res.message}`);
          await loadDashboardContent(user, notify);
        } else {
          notify?.(`✕ ${res.message || "Gagal mengirim tugas."}`);
        }
      } catch (err) {
        notify?.(`✕ ${err.message || "Gagal terhubung ke server."}`);
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Kirim Jawaban Tugas";
      }
    });
  });
}

function renderTugasHistory(list, targetId = "lms-tugas-history") {
  const box = $(targetId);
  if (!box) return;
  if (!list?.length) {
    box.innerHTML = `<div class="empty-state-box">Belum ada riwayat pengumpulan tugas untuk NIM Anda.</div>`;
    return;
  }
  box.innerHTML = list
    .map((t) => {
      const graded = t.nilai !== "Belum Dinilai";
      const rawTugasLink = String(t.linkJawaban || "").trim();
      const safeTugasLink = /^https?:\/\//i.test(rawTugasLink) ? rawTugasLink : "#";
      return `
        <div class="tugas-history-item">
          <div class="tugas-item-head">
            <span class="tugas-item-title">${t.judulTugas}</span>
            <span class="badge ${graded ? "badge-green" : "badge-yellow"}">${graded ? `Nilai: ${t.nilai}` : t.status}</span>
          </div>
          <div class="tugas-item-meta">Dikirim: ${t.timestamp} • Catatan: ${t.catatan}</div>
          <div class="tugas-item-footer">
            <a href="${safeTugasLink}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Lihat Tautan Jawaban</a>
          </div>
        </div>`;
    })
    .join("");
}

function renderEvaluasiQuiz(user, savedEvaluasi, notify) {
  const container = $("eval-quiz-container");
  if (!container || !user) return;

  const savedBadge = savedEvaluasi
    ? `<span class="badge badge-green">Skor Terakhir Tersimpan: ${savedEvaluasi.skor} / 100 (${savedEvaluasi.timestamp})</span>`
    : `<span class="badge badge-yellow">Belum Mengerjakan Evaluasi</span>`;

  const questionsHtml = EVAL_QUESTIONS.map((item, qIdx) => {
    const optionsHtml = item.options
      .map((opt, optIdx) => {
        const letter = String.fromCharCode(65 + optIdx);
        return `
          <label class="eval-option-label" data-q="${qIdx}" data-opt="${optIdx}">
            <input type="radio" name="eval_q_${qIdx}" value="${optIdx}" />
            <span><strong>${letter}.</strong> ${opt}</span>
          </label>`;
      })
      .join("");

    return `
      <div class="eval-question-item" id="eval-q-box-${qIdx}">
        <p class="eval-question-text">${qIdx + 1}. ${item.q}</p>
        <div class="eval-options-grid">${optionsHtml}</div>
      </div>`;
  }).join("");

  container.innerHTML = `
    <div class="eval-quiz-card">
      <div class="eval-quiz-header">
        <div>
          <span class="badge badge-blue">Tes Pemahaman Akhir</span>
          <h3 class="card-title" style="margin-top:8px;">Kuis Evaluasi Algoritma &amp; Flowchart (10 Soal)</h3>
          <div class="eval-identity-bar">
            <span class="badge badge-blue">Nama: ${user.nama}</span>
            <span class="badge badge-blue">NIM: ${user.nim}</span>
            ${savedBadge}
          </div>
        </div>
      </div>

      <form id="form-eval-quiz">
        <div class="eval-question-list">${questionsHtml}</div>
        <div id="eval-result-slot"></div>
        <div class="eval-quiz-footer">
          <span class="tugas-item-meta">Setiap soal bernilai 10 poin (Skor Maksimal: 100).</span>
          <div style="display:flex; gap:10px;">
            <button type="button" id="btn-reset-eval-quiz" class="btn btn-secondary hidden">Ulangi Kuis</button>
            <button type="submit" id="btn-submit-eval-quiz" class="btn btn-primary">Kirim Jawaban &amp; Simpan Skor</button>
          </div>
        </div>
      </form>
    </div>`;

  const form = $("form-eval-quiz");
  const btnSubmit = $("btn-submit-eval-quiz");
  const btnReset = $("btn-reset-eval-quiz");

  btnReset?.addEventListener("click", () => {
    renderEvaluasiQuiz(user, savedEvaluasi, notify);
    container.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const userAnswers = [];

    for (let i = 0; i < EVAL_QUESTIONS.length; i++) {
      const checked = form.querySelector(`input[name="eval_q_${i}"]:checked`);
      if (!checked) {
        notify?.(`✕ Harap jawab soal nomor ${i + 1} terlebih dahulu.`);
        $(`eval-q-box-${i}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      userAnswers.push(Number(checked.value));
    }

    let correctCount = 0;
    EVAL_QUESTIONS.forEach((item, idx) => {
      const chosen = userAnswers[idx];
      if (chosen === item.answer) correctCount++;

      form.querySelectorAll(`.eval-option-label[data-q="${idx}"]`).forEach((lbl) => {
        const optVal = Number(lbl.dataset.opt);
        const radio = lbl.querySelector("input");
        if (radio) radio.disabled = true;
        if (optVal === item.answer) {
          lbl.classList.add("correct");
        } else if (optVal === chosen && chosen !== item.answer) {
          lbl.classList.add("wrong");
        }
      });
    });

    const totalScore = correctCount * 10;
    btnSubmit.disabled = true;
    btnSubmit.textContent = "Menyimpan Skor...";

    try {
      const res = await apiSubmitEvaluasi({
        nim: user.nim,
        nama: user.nama,
        skor: totalScore,
      });

      $("eval-result-slot").innerHTML = `
        <div class="eval-result-banner">
          <div>
            <strong>Hasil Evaluasi — ${user.nama} (${user.nim})</strong>
            <div class="tugas-item-meta">Jawaban Benar: ${correctCount} dari ${EVAL_QUESTIONS.length} soal</div>
          </div>
          <div class="eval-result-score">Skor: ${totalScore} / 100</div>
        </div>`;

      btnSubmit.classList.add("hidden");
      btnReset?.classList.remove("hidden");

      if (res.status === "success") {
        notify?.(`✓ ${res.message} (Skor: ${totalScore})`);
      } else {
        notify?.(`✕ ${res.message || "Gagal menyimpan skor ke Spreadsheet."}`);
      }
    } catch (err) {
      btnSubmit.disabled = false;
      btnSubmit.textContent = "Kirim Jawaban & Simpan Skor";
      notify?.(`✕ ${err.message || "Gagal terhubung ke server."}`);
    }
  });
}

function renderEvaluasiSummary(user, stats, tugas, evaluasi) {
  $("eval-game-score").textContent = `${stats.totalScore} / 120 (${stats.totalStars} ★)`;
  $("eval-tugas-count").textContent = `${tugas.length} Tugas`;
  const nums = tugas.map((t) => Number(t.nilai)).filter((n) => !Number.isNaN(n));
  $("eval-tugas-avg").textContent = nums.length
    ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)
    : "Menunggu Nilai";
  const quizEl = $("eval-quiz-score");
  if (quizEl) {
    quizEl.textContent =
      evaluasi && evaluasi.skor !== undefined && evaluasi.skor !== ""
        ? `${evaluasi.skor} / 100`
        : "Belum Dikerjakan";
  }
  renderTugasHistory(tugas, "eval-summary-list");
}

function resetMateriForm() {
  $("form-add-materi")?.reset();
  $("materi-edit-row").value = "";
  $("materi-form-badge").textContent = "Tambah Konten";
  $("materi-form-heading").textContent = "Publikasikan Materi Baru";
  $("btn-add-materi").textContent = "Publikasikan Materi";
  $("btn-cancel-edit-materi")?.classList.add("hidden");
}

function startEditMateri(m) {
  $("materi-edit-row").value = m.rowNumber;
  $("materi-pertemuan").value = m.pertemuan;
  $("materi-judul").value = m.judul;
  $("materi-tipe").value = MATERIAL_TYPE_TO_SELECT_VALUE[normalizeMaterialType(m.tipe)] || "Referensi";
  $("materi-link").value = m.link || m.url || "";
  $("materi-deskripsi").value = m.deskripsi;
  $("materi-form-badge").textContent = `Edit Konten (${m.id})`;
  $("materi-form-heading").textContent = "Perbarui Modul Materi";
  $("btn-add-materi").textContent = "Simpan Perubahan";
  $("btn-cancel-edit-materi")?.classList.remove("hidden");
  $("form-add-materi")?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function escapeQuestionText(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function populateQuestionTopicFilter() {
  const topicFilter = $("bank-topic-filter");
  if (!topicFilter) return;
  const selectedTopic = topicFilter.value;
  const topics = [...new Set(questionBankData.map((item) => item.topic).filter(Boolean))].sort();
  topicFilter.innerHTML = `<option value="">Semua Topik</option>${topics
    .map((topic) => `<option value="${escapeQuestionText(topic)}">${escapeQuestionText(topic)}</option>`)
    .join("")}`;
  topicFilter.value = topics.includes(selectedTopic) ? selectedTopic : "";
}

function resetBankFilters() {
  $("bank-search-input").value = "";
  $("bank-status-filter").value = "";
  $("bank-topic-filter").value = "";
  renderQuestionBank();
}

function loadPracticeProgress(notify) {
  const stored = localStorage.getItem(PRACTICE_PROGRESS_STORAGE_KEY);
  if (!stored) {
    practiceProgress = { topics: {} };
    return;
  }
  try {
    const parsed = JSON.parse(stored);
    if (!parsed || typeof parsed !== "object" || !parsed.topics || typeof parsed.topics !== "object") {
      throw new Error("Format progres latihan lokal tidak valid.");
    }
    practiceProgress = parsed;
  } catch (err) {
    practiceProgress = { topics: {} };
    notify?.(`✕ Gagal memuat progres latihan: ${err.message}`);
  }
}

function persistPracticeProgress() {
  localStorage.setItem(PRACTICE_PROGRESS_STORAGE_KEY, JSON.stringify(practiceProgress));
}

function savePracticeProgress() {
  try {
    persistPracticeProgress();
    return true;
  } catch (err) {
    questionBankNotify?.(`✕ Gagal menyimpan progres latihan: ${err.message}`);
    return false;
  }
}

function getPracticeSubmitQueue() {
  const stored = localStorage.getItem(PRACTICE_SUBMIT_QUEUE_KEY);
  if (!stored) return [];
  const queue = JSON.parse(stored);
  if (!Array.isArray(queue)) throw new Error("Format antrean Practice tidak valid.");
  return queue;
}

async function submitPracticeAttempt(payload) {
  return apiSubmitCbtExam({
    sessionId: payload.session_id,
    nim: payload.nim,
    studentName: payload.student_name,
    examId: payload.exam_id,
    mode: "practice",
    answers: payload.answers,
  });
}

async function flushPracticeSubmitQueue(notify) {
  if (practiceQueueFlushing) return;
  let queue;
  try {
    queue = getPracticeSubmitQueue();
  } catch (err) {
    notify?.(`✕ Gagal membaca antrean Practice: ${err.message}`);
    return;
  }
  if (!queue.length) return;

  practiceQueueFlushing = true;
  const remaining = [];
  try {
    for (const payload of queue) {
      try {
        await submitPracticeAttempt(payload);
      } catch {
        remaining.push(payload);
      }
    }
    localStorage.setItem(PRACTICE_SUBMIT_QUEUE_KEY, JSON.stringify(remaining));
  } catch (err) {
    notify?.(`✕ Gagal menyimpan antrean Practice: ${err.message}`);
    return;
  } finally {
    practiceQueueFlushing = false;
  }

  if (remaining.length) {
    notify?.(`Sinkronisasi Practice tertunda untuk ${remaining.length} jawaban.`);
  } else {
    notify?.("✓ Jawaban Practice tertunda berhasil disinkronkan.");
  }
}

function getPracticeTopicProgress(topic, create = false) {
  if (!topic) return null;
  let state = practiceProgress.topics[topic];
  if (!state || typeof state !== "object") {
    if (!create) return null;
    state = { answers: {}, flags: [], submitted: [] };
    practiceProgress.topics[topic] = state;
  }
  if (!state.answers || typeof state.answers !== "object") state.answers = {};
  if (!Array.isArray(state.flags)) state.flags = [];
  if (!Array.isArray(state.submitted)) state.submitted = [];
  return state;
}

function hasPracticeProgress(topic) {
  const hasState = (state) =>
    state &&
    (Object.keys(state.answers || {}).length > 0 ||
      (state.flags || []).length > 0 ||
      (state.submitted || []).length > 0);
  if (topic) return hasState(getPracticeTopicProgress(topic));
  return Object.values(practiceProgress.topics).some(hasState);
}

function getPublishedQuestions() {
  return questionBankData.filter((item) => item.status === "published");
}

function populatePracticeTopicFilter() {
  const filter = $("practice-topic-filter");
  if (!filter) return;
  const selected = filter.value;
  const topics = [...new Set(getPublishedQuestions().map((item) => item.topic).filter(Boolean))].sort();
  filter.innerHTML = `<option value="">Semua Topik</option>${topics
    .map((topic) => `<option value="${escapeQuestionText(topic)}">${escapeQuestionText(topic)}</option>`)
    .join("")}`;
  filter.value = topics.includes(selected) ? selected : "";
  filter.dataset.currentTopic = filter.value;
}

function getPracticeQuestions() {
  const topic = $("practice-topic-filter")?.value || "";
  return getPublishedQuestions().filter((item) => !topic || item.topic === topic);
}

function getPracticeVisibleQuestions(questions) {
  if ($("practice-topic-filter")?.value) return questions;
  const start = practiceBatchIndex * PRACTICE_BATCH_SIZE;
  return questions.slice(start, start + PRACTICE_BATCH_SIZE);
}

function renderPracticeQuestion() {
  const container = $("practice-question-container");
  const counter = $("practice-counter");
  if (!container || !counter) return;
  const questions = getPracticeQuestions();
  counter.textContent = `${questions.length} soal published`;
  if (!questions.length) {
    container.innerHTML = `<div class="empty-state-box">Belum ada soal published untuk topik ini.</div>`;
    return;
  }
  const selectedTopic = $("practice-topic-filter")?.value || "";
  const batchCount = selectedTopic ? 1 : Math.ceil(questions.length / PRACTICE_BATCH_SIZE);
  practiceBatchIndex = Math.max(0, Math.min(practiceBatchIndex, batchCount - 1));
  const visibleQuestions = getPracticeVisibleQuestions(questions);
  practiceIndex = Math.min(practiceIndex, visibleQuestions.length - 1);
  const question = visibleQuestions[practiceIndex];
  const topic = selectedTopic || question.topic;
  const topicProgress = getPracticeTopicProgress(topic);
  const submitted = topicProgress?.submitted.includes(question.question_id) || false;
  const selected = topicProgress?.answers[question.question_id];
  const correctId = question.answer_key?.correct_option_id;
  const topicQuestions = getPublishedQuestions().filter((item) => item.topic === topic);
  const submittedQuestions = topicQuestions.filter((item) => topicProgress?.submitted.includes(item.question_id));
  const correctCount = submittedQuestions.filter(
    (item) => topicProgress?.answers[item.question_id] === item.answer_key?.correct_option_id
  ).length;
  const score = submittedQuestions.reduce(
    (total, item) =>
      topicProgress?.answers[item.question_id] === item.answer_key?.correct_option_id
        ? total + (Number(item.points) || 0)
        : total,
    0
  );
  const maxScore = topicQuestions.reduce((total, item) => total + (Number(item.points) || 0), 0);
  const reviewCount = topicProgress?.flags.filter((id) =>
    topicQuestions.some((item) => item.question_id === id)
  ).length || 0;
  const batchLabel = selectedTopic
    ? ""
    : ` • Batch ${practiceBatchIndex + 1}/${batchCount}`;
  counter.textContent = `${questions.length} soal published${batchLabel}`;
  container.innerHTML = `
    <article class="card practice-question-card">
      <div class="practice-question-head">
        <div>
          <span class="bank-question-id">${escapeQuestionText(question.question_id)} • ${escapeQuestionText(question.topic)}</span>
          <h2 class="practice-question-stem">${escapeQuestionText(question.stem)}</h2>
        </div>
        <span class="badge badge-blue">${practiceBatchIndex * PRACTICE_BATCH_SIZE + practiceIndex + 1}/${questions.length}</span>
      </div>
      <div class="practice-options">
        ${question.options
          .map(
            (option) => `
            <label class="practice-option ${submitted && option.id === correctId ? "is-correct" : ""} ${submitted && selected === option.id && option.id !== correctId ? "is-wrong" : ""}">
              <input type="radio" name="practice-answer" value="${escapeQuestionText(option.id)}" ${selected === option.id ? "checked" : ""} ${submitted ? "disabled" : ""} />
              <span><strong>${escapeQuestionText(option.id)}.</strong> ${escapeQuestionText(option.text)}</span>
            </label>`
          )
          .join("")}
      </div>
      <label class="practice-review">
        <input type="checkbox" id="practice-review" ${topicProgress?.flags.includes(question.question_id) ? "checked" : ""} />
        <span>Tandai ragu-ragu</span>
      </label>
      ${submittedQuestions.length
        ? `<div class="practice-result">Skor topik: ${score}/${maxScore} poin • Benar: ${correctCount}/${topicQuestions.length} soal • Ragu-ragu: ${reviewCount} soal</div>`
        : ""}
      ${submitted ? `<div class="practice-explanation"><strong>Pembahasan:</strong> ${escapeQuestionText(question.answer_key?.explanation || "-")}</div>` : ""}
      <div class="practice-actions">
        <button type="button" id="btn-practice-prev" class="btn btn-secondary btn-sm" ${practiceIndex === 0 && (!selectedTopic && practiceBatchIndex === 0) ? "disabled" : ""}>Sebelumnya</button>
        <button type="button" id="btn-practice-submit" class="btn btn-primary btn-sm" ${submitted ? "disabled" : ""}>Submit Jawaban</button>
        <button type="button" id="btn-practice-next" class="btn btn-secondary btn-sm" ${practiceIndex === visibleQuestions.length - 1 && (selectedTopic || practiceBatchIndex === batchCount - 1) ? "disabled" : ""}>Berikutnya</button>
      </div>
    </article>`;

  container.querySelectorAll('input[name="practice-answer"]').forEach((input) => {
    input.addEventListener("change", () => {
      const state = getPracticeTopicProgress(topic, true);
      state.answers[question.question_id] = input.value;
      savePracticeProgress();
    });
  });
  $("practice-review")?.addEventListener("change", (event) => {
    const state = getPracticeTopicProgress(topic, true);
    if (event.target.checked && !state.flags.includes(question.question_id)) state.flags.push(question.question_id);
    if (!event.target.checked) state.flags = state.flags.filter((id) => id !== question.question_id);
    savePracticeProgress();
  });
  $("btn-practice-prev")?.addEventListener("click", () => {
    if (practiceIndex > 0) practiceIndex -= 1;
    else if (!selectedTopic && practiceBatchIndex > 0) {
      practiceBatchIndex -= 1;
      practiceIndex = PRACTICE_BATCH_SIZE - 1;
    }
    renderPracticeQuestion();
  });
  $("btn-practice-next")?.addEventListener("click", () => {
    if (practiceIndex < visibleQuestions.length - 1) practiceIndex += 1;
    else if (!selectedTopic && practiceBatchIndex < batchCount - 1) {
      practiceBatchIndex += 1;
      practiceIndex = 0;
    }
    renderPracticeQuestion();
  });
  $("btn-practice-submit")?.addEventListener("click", async () => {
    const state = getPracticeTopicProgress(topic);
    if (!state?.answers[question.question_id]) {
      questionBankNotify?.("✕ Pilih satu jawaban terlebih dahulu.");
      return;
    }
    const current = getPracticeTopicProgress(topic, true);
    if (!current.submitted.includes(question.question_id)) current.submitted.push(question.question_id);
    const saved = savePracticeProgress();
    renderPracticeQuestion();
    if (!saved) return;

    const user = getSession();
    if (!user?.nim) return;
    const payload = {
      session_id: `PRAC-${user.nim}-${topic}-${question.question_id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      nim: user.nim,
      student_name: user.nama || "",
      exam_id: topic,
      answers: { [question.question_id]: current.answers[question.question_id] },
    };
    try {
      await submitPracticeAttempt(payload);
    } catch (err) {
      try {
        const queue = getPracticeSubmitQueue();
        if (!queue.some((item) => item.session_id === payload.session_id)) {
          queue.push(payload);
        }
        localStorage.setItem(PRACTICE_SUBMIT_QUEUE_KEY, JSON.stringify(queue));
        questionBankNotify?.("Sinkronisasi tertunda. Jawaban tetap tersimpan lokal dan akan dikirim saat koneksi tersedia.");
      } catch (queueError) {
        questionBankNotify?.(`✕ Jawaban tersimpan lokal, tetapi antrean sinkronisasi gagal disimpan: ${queueError.message}`);
      }
    }
  });
}

function resetCurrentPracticeTopic() {
  const selectedTopic = $("practice-topic-filter")?.value || "";
  const questions = getPracticeQuestions();
  const visibleQuestions = getPracticeVisibleQuestions(questions);
  const question = visibleQuestions[practiceIndex];
  const topic = selectedTopic || question?.topic;
  if (!topic) return;
  if (!hasPracticeProgress(topic)) {
    questionBankNotify?.("Belum ada progres latihan untuk topik ini.");
    return;
  }
  openPracticeConfirm(
    "Ulangi Topik Ini?",
    `Progres dan hasil topik "${topic}" akan dihapus.`,
    "Ulangi Topik",
    () => {
      delete practiceProgress.topics[topic];
      savePracticeProgress();
      practiceIndex = 0;
      practiceBatchIndex = 0;
      renderPracticeQuestion();
      questionBankNotify?.(`✓ Progres topik "${topic}" berhasil direset.`);
    }
  );
}

function openPracticeConfirm(title, description, confirmLabel, callback) {
  const modal = $("practice-confirm-modal");
  if (!modal) return;
  practiceConfirmCallback = callback;
  practiceConfirmReturnFocus = document.activeElement;
  $("practice-confirm-modal-title").textContent = title;
  $("practice-confirm-modal-desc").textContent = description;
  $("btn-practice-confirm").textContent = confirmLabel;
  modal.classList.remove("hidden");
  $("btn-practice-confirm-cancel").focus();
}

function closePracticeConfirm() {
  $("practice-confirm-modal")?.classList.add("hidden");
  practiceConfirmCallback = null;
  practiceConfirmReturnFocus?.focus();
  practiceConfirmReturnFocus = null;
}

function applyPracticeConfirm() {
  const callback = practiceConfirmCallback;
  closePracticeConfirm();
  callback?.();
}

function renderCbtExamList() {
  const list = $("cbt-exam-list");
  if (!list) return;
  const exams = examSetData.filter((exam) => exam.status === "published");
  list.innerHTML = exams.length
    ? exams
        .map(
          (exam) => `
          <article class="exam-set-card">
            <div class="exam-set-head">
              <div>
                <span class="bank-question-id">${escapeQuestionText(exam.exam_id)}</span>
                <h2 class="exam-set-title">${escapeQuestionText(exam.title)}</h2>
              </div>
              <span class="badge badge-blue">Published</span>
            </div>
            <div class="exam-set-meta">
              <span><strong>Durasi:</strong> ${escapeQuestionText(exam.duration_minutes)} menit</span>
              <span><strong>Soal:</strong> ${exam.question_refs?.length || 0}</span>
              <span><strong>SEB:</strong> ${exam.requires_seb ? "Diperlukan" : "Tidak Diperlukan"}</span>
            </div>
            <button type="button" class="btn btn-primary btn-sm btn-cbt-exam" data-exam-id="${escapeQuestionText(exam.exam_id)}">Buka Paket</button>
          </article>`
        )
        .join("")
    : `<div class="empty-state-box">Belum ada Paket Ujian published.</div>`;
  list.querySelectorAll(".btn-cbt-exam").forEach((button) => {
    button.addEventListener("click", () => openCbtGate(button.dataset.examId));
  });
}

function openCbtGate(examId) {
  const exam = examSetData.find((item) => item.exam_id === examId && item.status === "published");
  if (!exam) return;
  activeCbtExam = exam;
  $("cbt-gate-warning").innerHTML = exam.requires_seb
    ? `<strong>Gate SEB Diperlukan</strong><p>Gunakan Safe Exam Browser sebelum memulai ujian ini.</p>`
    : `<strong>SEB Tidak Diperlukan</strong><p>Paket ini dapat dikerjakan langsung.</p>`;
  $("cbt-payload-preview").textContent = JSON.stringify(buildExamPayload(exam), null, 2);
  $("cbt-gate").classList.remove("hidden");
  $("cbt-workspace").classList.add("hidden");
}

function renderCbtNav(payload) {
  const nav = $("cbt-question-nav");
  if (!nav) return;
  nav.innerHTML = payload.questions
    .map(
      (_, index) => `<button type="button" class="cbt-nav-btn ${index === cbtIndex ? "active" : ""} ${cbtAnswers.has(payload.questions[index].question_id) ? "answered" : ""}" data-cbt-index="${index}">${index + 1}</button>`
    )
    .join("");
  nav.querySelectorAll("[data-cbt-index]").forEach((button) => {
    button.addEventListener("click", () => {
      cbtIndex = Number(button.dataset.cbtIndex);
      renderCbtQuestion(payload);
    });
  });
}

function renderCbtQuestion(payload) {
  const container = $("cbt-question-container");
  if (!container) return;
  const question = payload.questions[cbtIndex];
  if (!question) return;
  container.innerHTML = `
    <div class="cbt-question-head">
      <span class="bank-question-id">${escapeQuestionText(question.question_id)} • ${escapeQuestionText(question.points)} poin</span>
      <h2 class="practice-question-stem">${escapeQuestionText(question.stem)}</h2>
    </div>
    <div class="practice-options">
      ${question.options
        .map(
          (option) => `
          <label class="practice-option">
            <input type="radio" name="cbt-answer" value="${escapeQuestionText(option.id)}" ${cbtAnswers.get(question.question_id) === option.id ? "checked" : ""} />
            <span><strong>${escapeQuestionText(option.id)}.</strong> ${escapeQuestionText(option.text)}</span>
          </label>`
        )
        .join("")}
    </div>`;
  container.querySelectorAll('input[name="cbt-answer"]').forEach((input) => {
    input.addEventListener("change", () => {
      cbtAnswers.set(question.question_id, input.value);
      renderCbtNav(payload);
    });
  });
  renderCbtNav(payload);
}

function updateCbtTimer() {
  const remaining = Math.max(0, cbtDeadline - Date.now());
  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  $("cbt-timer").textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  if (remaining <= 0 && !cbtSubmitting) submitCbt();
}

async function startCbt() {
  if (!activeCbtExam) return;
  const user = getSession();
  if (!user?.nim) {
    questionBankNotify?.("✕ Sesi mahasiswa tidak ditemukan. Silakan login kembali.");
    return;
  }

  $("btn-cbt-start").disabled = true;
  try {
    const res = await apiStartCbtSession({
      nim: user.nim,
      studentName: user.nama || "",
      examId: activeCbtExam.exam_id,
      durationMinutes: Math.max(1, Number(activeCbtExam.duration_minutes) || 120),
      limit: Math.max(1, activeCbtExam.question_refs?.length || 20),
    });
    cbtSessionId = res.session_id;
    const questions = Array.isArray(res.questions) && res.questions.length
      ? res.questions
      : buildExamPayload(activeCbtExam).questions;
    cbtPayload = { ...activeCbtExam, questions };
    const serverDeadline = Date.parse(res.deadline_at);
    cbtDeadline = Number.isFinite(serverDeadline)
      ? serverDeadline
      : Date.now() + Math.max(1, Number(activeCbtExam.duration_minutes) || 120) * 60000;

    cbtIndex = 0;
    cbtAnswers = new Map();
    cbtSubmitting = false;
    $("cbt-exam-title").textContent = activeCbtExam.title;
    $("cbt-workspace").classList.remove("hidden");
    $("cbt-gate").classList.add("hidden");
    $("cbt-score").classList.add("hidden");
    $("btn-cbt-submit").disabled = false;
    renderCbtQuestion(cbtPayload);
    clearInterval(cbtTimerId);
    updateCbtTimer();
    cbtTimerId = setInterval(updateCbtTimer, 250);
  } catch (err) {
    if (err.status === 403) {
      questionBankNotify?.("✕ Akses ditolak. Ujian ini wajib dijalankan melalui Safe Exam Browser.");
    } else if (err.status === 409) {
      questionBankNotify?.("✕ Ujian ini sudah pernah disubmit dan tidak dapat dikerjakan ulang.");
    } else {
      questionBankNotify?.(`✕ Gagal memulai ujian: ${err.message}`);
    }
  } finally {
    $("btn-cbt-start").disabled = false;
  }
}

async function submitCbt() {
  if (!activeCbtExam || cbtSubmitting) return;
  cbtSubmitting = true;
  clearInterval(cbtTimerId);
  cbtTimerId = null;
  $("btn-cbt-submit").disabled = true;

  try {
    let sessionId = cbtSessionId;
    let nim = "";
    let studentName = "";
    let examId = activeCbtExam?.exam_id || "";
    const isCbtSeb = new URLSearchParams(window.location.search).get("mode") === "cbt_seb";

    if (isCbtSeb) {
      const activeSession = JSON.parse(
        sessionStorage.getItem(CBT_SESSION_STORAGE_KEY) || "null"
      );
      if (!activeSession?.session_id) {
        throw new Error("Sesi CBT SEB tidak ditemukan. Mulai ulang ujian.");
      }
      sessionId = activeSession.session_id;
      nim = activeSession.nim || "";
      studentName = activeSession.student_name || "";
      examId = activeSession.exam_id || "";
    } else {
      const user = getSession();
      nim = user?.nim || "";
      studentName = user?.nama || "";
    }

    const answers = Object.fromEntries(cbtAnswers);
    const res = await apiSubmitCbtExam({
      sessionId,
      nim,
      studentName,
      examId,
      mode: "cbt_seb",
      answers,
    });
    $("cbt-score").textContent = `Skor: ${res.score} / ${res.max_score} (${res.percentage}%) — ID: ${res.result_id}`;
    $("cbt-score").classList.remove("hidden");
  } catch (err) {
    if (err.status === 403 || err.status === 409) {
      questionBankNotify?.(`✕ ${err.message}`);
    } else {
      questionBankNotify?.(`✕ Gagal mengirim ujian: ${err.message}`);
      $("btn-cbt-submit").disabled = false;
      cbtSubmitting = false;
    }

  }
}

export function startCbtFromGate(activeSession) {
  if (!activeSession?.session_id || !Array.isArray(activeSession.questions)) return;

  activeCbtExam = {
    exam_id: activeSession.exam_id,
    title: activeSession.title || activeSession.exam_id,
  };
  cbtSessionId = activeSession.session_id;
  cbtPayload = {
    ...activeCbtExam,
    questions: activeSession.questions,
  };
  cbtDeadline = Date.parse(activeSession.deadline_at);
  if (!Number.isFinite(cbtDeadline)) {
    cbtDeadline = Date.now() + 120 * 60000;
  }
  cbtIndex = 0;
  cbtAnswers = new Map();
  cbtSubmitting = false;

  switchSidebarTab("mhs-cbt");
  $("cbt-exam-title").textContent = activeCbtExam.title;
  $("cbt-workspace").classList.remove("hidden");
  $("cbt-gate").classList.add("hidden");
  $("cbt-score").classList.add("hidden");
  $("btn-cbt-submit").disabled = false;
  renderCbtQuestion(cbtPayload);
  clearInterval(cbtTimerId);
  updateCbtTimer();
  cbtTimerId = setInterval(updateCbtTimer, 250);
}

function renderStudentPracticeData() {
  populatePracticeTopicFilter();
  practiceIndex = 0;
  practiceBatchIndex = 0;
  renderPracticeQuestion();
  renderCbtExamList();
}

function renderQuestionBank() {
  const list = $("bank-question-list");
  const counter = $("bank-counter");
  if (!list || !counter) return;

  const search = $("bank-search-input").value.trim().toLowerCase();
  const status = $("bank-status-filter").value;
  const topic = $("bank-topic-filter").value;
  const filtered = questionBankData.filter((item) => {
    const searchable = [
      item.question_id,
      item.course_code,
      item.topic,
      item.type,
      item.difficulty,
      item.points,
    ].join(" ").toLowerCase();
    return (
      (!search || searchable.includes(search)) &&
      (!status || item.status === status) &&
      (!topic || item.topic === topic)
    );
  });

  counter.textContent = `Menampilkan ${filtered.length} dari ${questionBankData.length} data`;
  list.innerHTML = filtered.length
    ? filtered
        .map(
          (item) => `
          <article class="bank-question-card">
            <div class="bank-question-head">
              <div>
                <span class="bank-question-id">${escapeQuestionText(item.question_id)}</span>
                <h2 class="bank-question-topic">${escapeQuestionText(item.topic)}</h2>
              </div>
              <span class="badge ${item.status === "published" ? "badge-blue" : "badge-yellow"}">${escapeQuestionText(item.status)}</span>
            </div>
            <div class="bank-question-meta">
              <span><strong>Mata Kuliah:</strong> ${escapeQuestionText(item.course_code)}</span>
              <span><strong>Tipe:</strong> ${escapeQuestionText(item.type)}</span>
              <span><strong>Tingkat:</strong> ${escapeQuestionText(item.difficulty)}</span>
              <span><strong>Poin:</strong> ${escapeQuestionText(item.points)}</span>
            </div>
            <div class="bank-question-footer">
              <span class="bank-seb-pill ${item.seb_policy?.requires_seb ? "is-required" : ""}">
                SEB: ${item.seb_policy?.requires_seb ? "Diperlukan" : "Tidak Diperlukan"}
              </span>
              <div class="bank-question-actions">
                <button type="button" class="btn btn-secondary btn-sm btn-edit-bank-question" data-question-id="${escapeQuestionText(item.question_id)}">Edit</button>
                <button type="button" class="btn ${item.status === "published" ? "btn-secondary" : "btn-primary"} btn-sm btn-toggle-bank-status" data-question-id="${escapeQuestionText(item.question_id)}">
                  ${item.status === "published" ? "Kembalikan ke Draft" : "Publish"}
                </button>
              </div>
            </div>
          </article>`
        )
        .join("")
    : `<div class="empty-state-box">Tidak ada soal yang sesuai dengan filter.</div>`;

  list.querySelectorAll(".btn-edit-bank-question").forEach((btn) => {
    btn.addEventListener("click", () => openQuestionModal(questionBankData.find((item) => item.question_id === btn.dataset.questionId)));
  });
  list.querySelectorAll(".btn-toggle-bank-status").forEach((btn) => {
    btn.addEventListener("click", () => toggleQuestionStatus(btn.dataset.questionId));
  });
}

async function loadQuestionBank(notify, forceSample = false) {
  const list = $("bank-question-list");
  if (list) list.innerHTML = `<div class="empty-state-box">Memuat data bank soal...</div>`;
  try {
    if (!forceSample) {
      const stored = localStorage.getItem(QUESTION_BANK_STORAGE_KEY);
      if (stored) {
        const data = JSON.parse(stored);
        if (!Array.isArray(data)) throw new Error("Format state bank soal lokal tidak valid.");
        questionBankData = data;
        populateQuestionTopicFilter();
        renderQuestionBank();
        return true;
      }
    }

    const response = await fetch("./data/questions.sample.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`Gagal memuat data bank soal (${response.status}).`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("Format data bank soal tidak valid.");

    questionBankData = data;
    populateQuestionTopicFilter();
    renderQuestionBank();
    return true;
  } catch (err) {
    questionBankData = [];
    if (list) list.innerHTML = `<div class="empty-state-box">${escapeQuestionText(err.message || "Gagal memuat data bank soal.")}</div>`;
    if ($("bank-counter")) $("bank-counter").textContent = "Menampilkan 0 dari 0 data";
    notify?.(`✕ ${err.message || "Gagal memuat data bank soal."}`);
    return false;
  }
}

function persistQuestionBank() {
  localStorage.setItem(QUESTION_BANK_STORAGE_KEY, JSON.stringify(questionBankData));
}

function closeQuestionModal() {
  $("bank-question-modal")?.classList.add("hidden");
}

function openQuestionModal(question = null) {
  const form = $("form-bank-question");
  if (!form) return;
  form.reset();
  $("bank-edit-question-id").value = question?.question_id || "";
  $("bank-question-modal-title").textContent = question ? "Edit Soal" : "Tambah Soal";
  $("bank-question-modal-desc").textContent = question
    ? `Edit soal ${question.question_id}. Soal published akan dinaikkan versinya.`
    : "Isi detail soal dan kunci jawaban. Kunci jawaban tidak ditampilkan pada kartu daftar.";
  $("bank-question-id").value = question?.question_id || "";
  $("bank-course-code").value = question?.course_code || "";
  $("bank-topic").value = question?.topic || "";
  $("bank-type").value = question?.type || "multiple_choice";
  $("bank-difficulty").value = question?.difficulty || "easy";
  $("bank-points").value = question?.points || 1;
  $("bank-stem").value = question?.stem || "";
  $("bank-options").value = (question?.options || []).map((option) => `${option.id}|${option.text}`).join("\n");
  $("bank-correct-option-id").value = question?.answer_key?.correct_option_id || "";
  $("bank-explanation").value = question?.answer_key?.explanation || "";
  $("bank-shuffle-options").checked = question?.seb_policy?.shuffle_options ?? false;
  $("bank-allow-review").checked = question?.seb_policy?.allow_review_flag ?? false;
  $("bank-requires-seb").checked = question?.seb_policy?.requires_seb ?? false;
  $("bank-question-modal").classList.remove("hidden");
  $("bank-question-id").focus();
}

function parseQuestionOptions(value) {
  const options = value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const separator = line.indexOf("|");
      if (separator < 1) return null;
      return { id: line.slice(0, separator).trim(), text: line.slice(separator + 1).trim() };
    });
  if (options.some((option) => !option || !option.id || !option.text)) return null;
  if (options.length < 2 || new Set(options.map((option) => option.id)).size !== options.length) return null;
  return options;
}

function saveQuestionFromForm(notify) {
  const editQuestionId = $("bank-edit-question-id").value;
  const questionId = $("bank-question-id").value.trim();
  const options = parseQuestionOptions($("bank-options").value);
  const correctOptionId = $("bank-correct-option-id").value.trim();
  if (!options) {
    notify("✕ Options harus minimal 2 baris unik dengan format ID|Teks.");
    return;
  }
  if (!options.some((option) => option.id === correctOptionId)) {
    notify("✕ Correct Option ID harus cocok dengan salah satu ID opsi.");
    return;
  }
  if (questionBankData.some((item) => item.question_id === questionId && item.question_id !== editQuestionId)) {
    notify("✕ Question ID sudah digunakan.");
    return;
  }

  const existing = questionBankData.find((item) => item.question_id === editQuestionId);
  const status = existing?.status || "draft";
  const currentVersion = Number(existing?.version) || 1;
  const version = existing && status === "published" ? currentVersion + 1 : currentVersion;
  const question = {
    question_id: questionId,
    course_code: $("bank-course-code").value.trim(),
    topic: $("bank-topic").value.trim(),
    type: $("bank-type").value.trim(),
    difficulty: $("bank-difficulty").value,
    points: Number($("bank-points").value),
    status,
    stem: $("bank-stem").value.trim(),
    options,
    answer_key: {
      correct_option_id: correctOptionId,
      explanation: $("bank-explanation").value.trim(),
    },
    seb_policy: {
      shuffle_options: $("bank-shuffle-options").checked,
      allow_review_flag: $("bank-allow-review").checked,
      requires_seb: $("bank-requires-seb").checked,
    },
    version,
    updated_at: new Date().toISOString(),
  };

  const previousQuestionBank = questionBankData.slice();
  if (existing) {
    questionBankData[questionBankData.indexOf(existing)] = question;
  } else {
    questionBankData.push(question);
  }
  try {
    persistQuestionBank();
    populateQuestionTopicFilter();
    renderQuestionBank();
    closeQuestionModal();
    notify(`✓ Soal ${questionId} berhasil ${existing ? "diperbarui" : "ditambahkan"}.`);
  } catch (err) {
    questionBankData = previousQuestionBank;
    notify(`✕ Gagal menyimpan bank soal lokal: ${err.message}`);
  }
}

function toggleQuestionStatus(questionId) {
  const question = questionBankData.find((item) => item.question_id === questionId);
  if (!question) return;
  const previous = {
    status: question.status,
    version: question.version,
    updated_at: question.updated_at,
  };
  question.status = question.status === "published" ? "draft" : "published";
  question.version = (Number(question.version) || 1) + 1;
  question.updated_at = new Date().toISOString();
  try {
    persistQuestionBank();
    renderQuestionBank();
    questionBankNotify?.(`✓ Status soal ${questionId} diubah menjadi ${question.status}.`);
  } catch (err) {
    question.status = previous.status;
    question.version = previous.version;
    question.updated_at = previous.updated_at;
    questionBankNotify?.(`✕ Gagal menyimpan status soal: ${err.message}`);
  }
}

  function loadExamSets(notify) {
    const list = $("exam-set-list");
    try {
      const stored = localStorage.getItem(EXAM_SET_STORAGE_KEY);
      examSetData = stored ? JSON.parse(stored) : [];
      if (
        !Array.isArray(examSetData) ||
        examSetData.some((exam) => !exam?.exam_id || !Array.isArray(exam.question_refs))
      ) {
        throw new Error("Format Paket Ujian lokal tidak valid.");
      }
      renderExamSets();
    } catch (err) {
      examSetData = [];
      if (list) list.innerHTML = `<div class="empty-state-box">${escapeQuestionText(err.message)}</div>`;
      notify?.(`✕ ${err.message || "Gagal memuat Paket Ujian."}`);
    }
  }

  function persistExamSets() {
    localStorage.setItem(EXAM_SET_STORAGE_KEY, JSON.stringify(examSetData));
  }

  function renderExamSets() {
    const list = $("exam-set-list");
    const counter = $("exam-set-counter");
    if (!list || !counter) return;
    counter.textContent = `${examSetData.length} Paket Ujian`;
    list.innerHTML = examSetData.length
      ? examSetData
          .map(
            (exam) => `
            <article class="exam-set-card ${exam.status === "draft" ? "is-draft" : ""}">
              <div class="exam-set-head">
                <div>
                  <span class="bank-question-id">${escapeQuestionText(exam.exam_id)}</span>
                  <h2 class="exam-set-title">${escapeQuestionText(exam.title)}</h2>
                </div>
                <span class="badge ${exam.status === "published" ? "badge-blue" : "badge-yellow"}">${escapeQuestionText(exam.status)}</span>
              </div>
              <div class="exam-set-meta">
                <span><strong>Course:</strong> ${escapeQuestionText(exam.course_code)}</span>
                <span><strong>Durasi:</strong> ${escapeQuestionText(exam.duration_minutes)} menit</span>
                <span><strong>Soal:</strong> ${exam.question_refs?.length || 0}</span>
                <span><strong>SEB:</strong> ${exam.requires_seb ? "Ya" : "Tidak"}</span>
                <span><strong>Acak Opsi:</strong> ${exam.shuffle_options ? "Ya" : "Tidak"}</span>
              </div>
              <div class="exam-set-actions">
                <button type="button" class="btn btn-secondary btn-sm btn-preview-exam" data-exam-id="${escapeQuestionText(exam.exam_id)}">Preview Payload CBT</button>
                <div class="bank-question-actions">
                  <button type="button" class="btn btn-secondary btn-sm btn-edit-exam" data-exam-id="${escapeQuestionText(exam.exam_id)}">Edit</button>
                  <button type="button" class="btn ${exam.status === "published" ? "btn-secondary" : "btn-primary"} btn-sm btn-toggle-exam-status" data-exam-id="${escapeQuestionText(exam.exam_id)}">
                    ${exam.status === "published" ? "Kembalikan ke Draft" : "Publish"}
                  </button>
                </div>
              </div>
            </article>`
          )
          .join("")
      : `<div class="empty-state-box">Belum ada Paket Ujian.</div>`;

    list.querySelectorAll(".btn-edit-exam").forEach((btn) => {
      btn.addEventListener("click", () => openExamSetModal(examSetData.find((exam) => exam.exam_id === btn.dataset.examId)));
    });
    list.querySelectorAll(".btn-toggle-exam-status").forEach((btn) => {
      btn.addEventListener("click", () => toggleExamSetStatus(btn.dataset.examId));
    });
    list.querySelectorAll(".btn-preview-exam").forEach((btn) => {
      btn.addEventListener("click", () => previewExamPayload(btn.dataset.examId));
    });
  }

  function toggleExamSetStatus(examId) {
    const exam = examSetData.find((item) => item.exam_id === examId);
    if (!exam) return;
    const previous = exam.status;
    exam.status = exam.status === "published" ? "draft" : "published";
    try {
      persistExamSets();
      renderExamSets();
      questionBankNotify?.(`✓ Paket Ujian ${examId} diubah menjadi ${exam.status}.`);
    } catch (err) {
      exam.status = previous;
      questionBankNotify?.(`✕ Gagal menyimpan status Paket Ujian: ${err.message}`);
    }
  }

  function closeExamSetModal() {
    $("exam-set-modal")?.classList.add("hidden");
  }

  function openExamSetModal(exam = null) {
    const form = $("form-exam-set");
    if (!form) return;
    form.reset();
    $("exam-edit-id").value = exam?.exam_id || "";
    $("exam-set-modal-title").textContent = exam ? "Edit Paket Ujian" : "Buat Paket Ujian";
    $("exam-id").value = exam?.exam_id || "";
    $("exam-title").value = exam?.title || "";
    $("exam-course-code").value = exam?.course_code || "";
    $("exam-duration").value = exam?.duration_minutes || 60;
    $("exam-requires-seb").checked = exam?.requires_seb ?? false;
    $("exam-shuffle-options").checked = exam?.shuffle_options ?? false;
    const selectedIds = new Set(exam?.question_refs?.map((ref) => ref.question_id) || []);
    const published = questionBankData.filter((item) => item.status === "published");
    $("exam-question-picker").innerHTML = published.length
      ? published
          .map(
            (item) => `
            <label class="exam-question-option">
              <input type="checkbox" name="exam-question" value="${escapeQuestionText(item.question_id)}" ${selectedIds.has(item.question_id) ? "checked" : ""} />
              <span><strong>${escapeQuestionText(item.question_id)} — ${escapeQuestionText(item.topic)}</strong><small>Versi ${escapeQuestionText(item.version)} • ${escapeQuestionText(item.stem)}</small></span>
            </label>`
          )
          .join("")
      : `<div class="empty-state-box">Belum ada soal published.</div>`;
    document.querySelectorAll(".exam-question-option").forEach((label) => {
      const input = label.querySelector('input[type="checkbox"]');
      if (!input) return;
      const syncSelected = () => label.classList.toggle("is-selected", input.checked);
      syncSelected();
      input.addEventListener("change", syncSelected);
    });
    $("exam-set-modal").classList.remove("hidden");
    $("exam-id").focus();
  }

  function saveExamSetFromForm(notify) {
    const editId = $("exam-edit-id").value;
    const examId = $("exam-id").value.trim();
    if (examSetData.some((exam) => exam.exam_id === examId && exam.exam_id !== editId)) {
      notify("✕ Exam ID sudah digunakan.");
      return;
    }
    const selected = [...document.querySelectorAll('input[name="exam-question"]:checked')];
    if (!selected.length) {
      notify("✕ Pilih minimal satu soal published.");
      return;
    }
    const questionRefs = selected.map((input) => {
      const question = questionBankData.find((item) => item.question_id === input.value && item.status === "published");
      return question ? { question_id: question.question_id, version: Number(question.version) || 1 } : null;
    });
    if (questionRefs.some((ref) => !ref)) {
      notify("✕ Soal terpilih tidak lagi berstatus published.");
      return;
    }
    const existing = examSetData.find((exam) => exam.exam_id === editId);
    const exam = {
      exam_id: examId,
      title: $("exam-title").value.trim(),
      course_code: $("exam-course-code").value.trim(),
      duration_minutes: Number($("exam-duration").value),
      requires_seb: $("exam-requires-seb").checked,
      shuffle_options: $("exam-shuffle-options").checked,
      question_refs: questionRefs,
      status: existing?.status || "draft",
      updated_at: new Date().toISOString(),
    };
    const previous = examSetData.slice();
    if (existing) examSetData[examSetData.indexOf(existing)] = exam;
    else examSetData.push(exam);
    try {
      persistExamSets();
      renderExamSets();
      closeExamSetModal();
      notify(`✓ Paket Ujian ${examId} berhasil ${existing ? "diperbarui" : "dibuat"}.`);
    } catch (err) {
      examSetData = previous;
      notify(`✕ Gagal menyimpan Paket Ujian: ${err.message}`);
    }
  }

  function buildExamPayload(exam) {
    const questionRefs = [];
    const questions = exam.question_refs
      .map((ref) => {
        const question = questionBankData.find((item) => item.question_id === ref.question_id && item.status === "published");
        if (!question) return null;
        questionRefs.push({ question_id: question.question_id, version: ref.version });
        return {
          question_id: question.question_id,
          version: ref.version,
          type: question.type,
          difficulty: question.difficulty,
          points: question.points,
          stem: question.stem,
          options: question.options.map((option) => ({ id: option.id, text: option.text })),
        };
      })
      .filter(Boolean);
    return {
      exam_id: exam.exam_id,
      title: exam.title,
      course_code: exam.course_code,
      duration_minutes: exam.duration_minutes,
      requires_seb: exam.requires_seb,
      shuffle_options: exam.shuffle_options,
      status: exam.status,
      question_refs: questionRefs,
      questions,
    };
  }

  function previewExamPayload(examId) {
    const exam = examSetData.find((item) => item.exam_id === examId);
    if (!exam) return;
    $("exam-payload-output").textContent = JSON.stringify(buildExamPayload(exam), null, 2);
    $("exam-payload-modal").classList.remove("hidden");
  }

function renderDosenMateriList(list, notify) {
  cachedDosenMateri = list || [];
  const box = $("dosen-materi-list");
  if (!box) return;
  if (!cachedDosenMateri.length) {
    box.innerHTML = `<div class="empty-state-box">Belum ada materi yang dirilis. Tambahkan melalui form di samping.</div>`;
    return;
  }
  box.innerHTML = cachedDosenMateri
    .map((m) => {
      const rawLink = m.link || m.url || "";
      const urlInfo = normalizeMaterialUrl(rawLink);
      const safeLink = urlInfo.valid ? urlInfo.url : "#";
      const isEmbed = Boolean(getYouTubeEmbedUrl(safeLink));
      const normType = normalizeMaterialType(m.tipe);
      const typeLabel = MATERIAL_TYPE_LABELS[normType] || "Referensi";
      return `
        <div class="tugas-history-item">
          <div class="tugas-item-head">
            <span class="tugas-item-title">${m.pertemuan} — ${m.judul}</span>
            <span class="badge ${isEmbed ? "badge-green" : "badge-yellow"}">${isEmbed ? "YouTube Embed" : typeLabel}</span>
          </div>
          <div class="tugas-item-meta">${m.deskripsi}</div>
          <div class="tugas-item-footer">
            <a href="${safeLink}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Cek Tautan</a>
            <div class="dosen-materi-actions">
              <button type="button" class="btn btn-secondary btn-sm btn-edit-materi" data-row="${m.rowNumber}">Edit</button>
              <button type="button" class="btn btn-danger-outline btn-sm btn-delete-materi" data-row="${m.rowNumber}">Hapus</button>
            </div>
          </div>
        </div>`;
    })
    .join("");

  box.querySelectorAll(".btn-edit-materi").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = cachedDosenMateri.find((x) => x.rowNumber === Number(btn.dataset.row));
      if (target) startEditMateri(target);
    });
  });

  box.querySelectorAll(".btn-delete-materi").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const rowNum = Number(btn.dataset.row);
      const target = cachedDosenMateri.find((x) => x.rowNumber === rowNum);
      if (!window.confirm(`Yakin ingin menghapus "${target?.judul || "materi ini"}"?`)) return;
      btn.disabled = true;
      btn.textContent = "Menghapus...";
      try {
        const res = await apiDeleteMateri(rowNum);
        if (res.status === "success") {
          if (Number($("materi-edit-row")?.value) === rowNum) resetMateriForm();
          notify?.(`✓ ${res.message}`);
          await loadDosenContent(notify);
        } else {
          notify?.(`✕ ${res.message || "Gagal menghapus materi."}`);
        }
      } catch (err) {
        notify?.(`✕ ${err.message || "Gagal terhubung ke server."}`);
      } finally {
        btn.disabled = false;
        btn.textContent = "Hapus";
      }
    });
  });
}

function renderDosenTugasList(list, notify) {
  const box = $("dosen-tugas-list");
  if (!box) return;
  if (!list?.length) {
    box.innerHTML = `<div class="empty-state-box">Belum ada mahasiswa yang mengumpulkan tugas.</div>`;
    return;
  }
  box.innerHTML = list
    .map(
      (t) => `
      <div class="dosen-tugas-card">
        <div class="dosen-tugas-info">
          <div class="tugas-item-head">
            <span class="tugas-item-title">${t.nama} (${t.nim} • ${t.kelas})</span>
            <span class="badge ${t.status === "Dinilai" ? "badge-green" : "badge-yellow"}">${t.status}</span>
          </div>
          <div class="tugas-item-meta"><strong>${t.judulTugas}</strong> • ${t.timestamp}</div>
          <div class="tugas-item-meta">Catatan: ${t.catatan}</div>
          <a href="${t.linkJawaban}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Buka Jawaban Mahasiswa</a>
        </div>
        <div class="dosen-grade-box">
          <input type="number" min="0" max="100" class="grade-input" id="grade-input-${t.rowNumber}" value="${t.nilai}" placeholder="0-100" />
          <button type="button" class="btn btn-primary btn-sm btn-save-grade" data-row="${t.rowNumber}">Simpan Nilai</button>
        </div>
      </div>`
    )
    .join("");

  box.querySelectorAll(".btn-save-grade").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const rowNumber = btn.dataset.row;
      const nilai = $(`grade-input-${rowNumber}`)?.value.trim();
      if (nilai === "" || Number(nilai) < 0 || Number(nilai) > 100) {
        notify?.("✕ Masukkan angka nilai antara 0 sampai 100.");
        return;
      }
      btn.disabled = true;
      btn.textContent = "Menyimpan...";
      try {
        const res = await apiGradeTugas({ rowNumber, nilai });
        if (res.status === "success") {
          notify?.(`✓ ${res.message}`);
          await loadDosenContent(notify);
        } else {
          notify?.(`✕ ${res.message || "Gagal menyimpan nilai."}`);
        }
      } catch (err) {
        notify?.(`✕ ${err.message || "Gagal terhubung ke server."}`);
      } finally {
        btn.disabled = false;
        btn.textContent = "Simpan Nilai";
      }
    });
  });
}

function renderDosenGameTable(list) {
  const tbody = $("dosen-game-tbody");
  if (!tbody) return;
  if (!list?.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center">Belum ada data skor game.</td></tr>`;
    return;
  }
  tbody.innerHTML = list
    .map(
      (s) => `
      <tr>
        <td>${s.timestamp}</td>
        <td>${s.nim}</td>
        <td><strong>${s.nama}</strong></td>
        <td>${s.kelas}</td>
        <td>${s.scoreLevel1}</td>
        <td>${s.scoreLevel2}</td>
        <td><strong>${s.totalScore}</strong> (${s.totalStars} ★)</td>
        <td><span class="badge badge-blue">${s.status}</span></td>
      </tr>`
    )
    .join("");
}

function syncLogQuickFilterOptions() {
  const type = $("log-type-filter")?.value || "login";
  const isLogin = type === "login";
  const isVideo = type === "video";
  $("log-device-filter")?.classList.toggle("hidden", !isLogin);
  $("log-role-filter")?.classList.toggle("hidden", !isLogin);
  $("log-quick-filter")?.classList.toggle("hidden", !isVideo);
}

function buildRekapMahasiswa(data) {
  const norm = (v) => String(v || "").trim().toLowerCase();
  const logins = Array.isArray(data.loginList) ? data.loginList : [];
  const videos = Array.isArray(data.videoList) ? data.videoList : [];
  const tugas = Array.isArray(data.tugasList) ? data.tugasList : [];
  const scores = Array.isArray(data.scoreList) ? data.scoreList : [];
  const users = Array.isArray(data.userList) ? data.userList : Array.isArray(data.mahasiswaList) ? data.mahasiswaList : [];

  const map = new Map();
  const ensure = (nimRaw, namaRaw) => {
    const key = norm(nimRaw);
    if (!key) return null;
    if (!map.has(key)) {
      map.set(key, {
        nim: String(nimRaw || "").trim(),
        nama: String(namaRaw || "-").trim() || "-",
        loginTerakhir: "-",
        durasiVideo: 0,
        sesiVideo: 0,
        tuntasVideo: 0,
        tugasCount: 0,
        skorAlgo: null,
      });
    } else if (namaRaw && map.get(key).nama === "-") {
      map.get(key).nama = String(namaRaw).trim();
    }
    return map.get(key);
  };

  users.filter((u) => !u.role || norm(u.role) === "mahasiswa").forEach((u) => ensure(u.nim, u.nama));
  logins.forEach((l) => {
    if (l.role && norm(l.role) !== "mahasiswa") return;
    const entry = ensure(l.nim, l.nama);
    if (entry && entry.loginTerakhir === "-") {
      entry.loginTerakhir = l.timestamp || l.waktu || l.waktuLogin || l.Timestamp || "-";
    }
  });
  videos.forEach((v) => {
    const entry = ensure(v.nim, v.nama);
    if (!entry) return;
    entry.sesiVideo += 1;
    entry.durasiVideo += Number(v.durasiDetik) || 0;
    if (isVideoEnded(v)) {
      entry.tuntasVideo += 1;
    }
  });
  tugas.forEach((t) => {
    const entry = ensure(t.nim, t.nama);
    if (entry) entry.tugasCount += 1;
  });
  scores.forEach((s) => {
    const entry = ensure(s.nim, s.nama);
    if (!entry) return;
    const val = Number(s.totalScore ?? s.total ?? 0);
    if (entry.skorAlgo === null || val > entry.skorAlgo) entry.skorAlgo = val;
  });

  return Array.from(map.values());
}

function getFilteredLogs() {
  const query = ($("log-search-input")?.value || "").trim().toLowerCase();
  const type = $("log-type-filter")?.value || "login";
  const device = $("log-device-filter")?.value || "";
  const role = $("log-role-filter")?.value || "";
  const quick = $("log-quick-filter")?.value || "";

  if (type === "login") {
    return {
      type,
      total: cachedLoginLogs.length,
      rows: cachedLoginLogs.filter((l) => {
        const matchQuery = `${l.nim || ""} ${l.nama || ""} ${l.role || ""} ${l.perangkat || ""}`.toLowerCase().includes(query);
        const matchDevice = !device || l.perangkat === device;
        const matchRole = !role || l.role === role;
        return matchQuery && matchDevice && matchRole;
      }),
    };
  }

  if (type === "rekap") {
    const allRekap = buildRekapMahasiswa(cachedDosenSnapshot);
    return {
      type,
      total: allRekap.length,
      rows: allRekap.filter((r) => `${r.nim} ${r.nama}`.toLowerCase().includes(query)),
    };
  }

  return {
    type,
    total: cachedVideoLogs.length,
    rows: cachedVideoLogs.filter((v) => {
      const matchQuery = `${v.nim || ""} ${v.nama || ""} ${v.pertemuan || ""} ${v.judulMateri || ""}`.toLowerCase().includes(query);
      const isDone = isVideoEnded(v);
      const statusLabel = isDone ? "Tuntas" : "Sebagian";
      const matchQuick = !quick || statusLabel === quick;
      return matchQuery && matchQuick;
    }),
  };
}

function exportFilteredLogsToCsv() {
  const { type, rows } = getFilteredLogs();
  const esc = (val) => {
    const s = String(val ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headers =
    type === "login"
      ? ["Waktu", "NIM / ID", "Nama", "Role", "Perangkat"]
      : type === "rekap"
        ? ["NIM", "Nama", "Login Terakhir", "Durasi Video (dtk)", "Sesi / Tuntas", "Progres Tugas", "Skor ALGO MATCH"]
        : ["Waktu Catat", "NIM", "Nama", "Pertemuan", "Judul Materi", "Waktu Mulai", "Waktu Selesai", "Durasi (dtk)", "Posisi Terakhir (dtk)", "Status"];
  const dataRows =
    type === "login"
      ? rows.map((l) => [l.timestamp || l.waktu || l.waktuLogin || l.Timestamp || "-", l.nim || "-", l.nama || "-", l.role || "-", l.perangkat || "-"])
      : type === "rekap"
        ? rows.map((r) => [r.nim, r.nama, r.loginTerakhir, `${r.durasiVideo} dtk`, `${r.sesiVideo} / ${r.tuntasVideo} Tuntas`, `${r.tugasCount} Tugas`, r.skorAlgo !== null ? r.skorAlgo : "-"])
        : rows.map((v) => {
          const isDone = isVideoEnded(v);
          return [
            v.timestampCatat || v.timestamp || v.waktuCatat || "-",
            v.nim || "-",
            v.nama || "-",
            v.pertemuan || "-",
            v.judulMateri || "-",
            v.waktuMulai || "-",
            v.waktuSelesai || "-",
            v.durasiDetik ?? 0,
            v.posisiDetikTerakhir ?? 0,
            isDone ? "Tuntas" : "Sebagian",
          ];
        });
  const csv = [headers, ...dataRows].map((r) => r.map(esc).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `algo-lms-log-${type}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function renderDosenLogAktivitas() {
  syncLogQuickFilterOptions();
  const { type, rows, total } = getFilteredLogs();
  const hasActiveFilter =
    !!$("log-search-input")?.value.trim() ||
    ($("log-type-filter")?.value || "login") !== "login" ||
    !!$("log-device-filter")?.value ||
    !!$("log-role-filter")?.value ||
    !!$("log-quick-filter")?.value;
  $("log-filter-count").textContent = `Menampilkan ${rows.length} dari ${total} data`;
  $("btn-reset-log-filters")?.classList.toggle("hidden", !hasActiveFilter);

  $("log-stat-login").textContent = `${cachedLoginLogs.length} Sesi`;
  $("log-stat-video").textContent = `${cachedVideoLogs.length} Sesi`;
  const totalSec = cachedVideoLogs.reduce((sum, v) => sum + (Number(v.durasiDetik) || 0), 0);
  $("log-stat-durasi").textContent = `${totalSec} dtk`;

  $("log-login-card")?.classList.toggle("hidden", type !== "login");
  $("log-video-card")?.classList.toggle("hidden", type !== "video");
  $("log-rekap-card")?.classList.toggle("hidden", type !== "rekap");

  const loginBody = $("dosen-login-tbody");
  if (loginBody && type === "login") {
    loginBody.innerHTML = rows.length
      ? rows
          .map(
            (l) => `
          <tr>
            <td>${l.timestamp || l.waktu || l.waktuLogin || l.Timestamp || "-"}</td>
            <td><strong>${l.nim || "-"}</strong></td>
            <td>${l.nama || "-"}</td>
            <td><span class="badge ${l.role === "dosen" ? "badge-yellow" : "badge-blue"}">${l.role || "-"}</span></td>
            <td>${l.perangkat || "-"}</td>
          </tr>`
          )
          .join("")
      : `<tr><td colspan="5" style="text-align:center;">Belum ada data Log Login.</td></tr>`;
  }

  const videoBody = $("dosen-video-tbody");
  if (videoBody && type === "video") {
    videoBody.innerHTML = rows.length
      ? rows
          .map(
            (v) => {
              const isDone = isVideoEnded(v);
              return `
          <tr>
            <td>${v.timestampCatat || v.timestamp || v.waktuCatat || "-"}</td>
            <td><strong>${v.nim || "-"}</strong></td>
            <td>${v.nama || "-"}</td>
            <td>${v.pertemuan || "-"}</td>
            <td>${v.judulMateri || "-"}</td>
            <td>${v.waktuMulai || "-"}</td>
            <td>${v.waktuSelesai || "-"}</td>
            <td><span class="log-highlight-pill">${v.durasiDetik ?? 0} dtk</span></td>
            <td><span class="log-highlight-pill">${v.posisiDetikTerakhir ?? 0} dtk</span></td>
            <td><span class="badge ${isDone ? "badge-green" : "badge-yellow"}">${isDone ? "Tuntas" : "Sebagian"}</span></td>
          </tr>`;
            }
          )
          .join("")
      : `<tr><td colspan="10" style="text-align:center;">Belum ada data Log Video.</td></tr>`;
  }

  const rekapBody = $("dosen-rekap-tbody");
  if (rekapBody && type === "rekap") {
    rekapBody.innerHTML = rows.length
      ? rows
          .map(
            (r) => `
          <tr>
            <td><strong>${r.nim}</strong></td>
            <td>${r.nama}</td>
            <td>${r.loginTerakhir}</td>
            <td><span class="log-highlight-pill">${r.durasiVideo} dtk</span></td>
            <td>${r.sesiVideo} sesi (${r.tuntasVideo} Tuntas)</td>
            <td><span class="badge badge-blue">${r.tugasCount} Tugas</span></td>
            <td><span class="log-highlight-pill">${r.skorAlgo !== null ? r.skorAlgo : "-"}</span></td>
          </tr>`
          )
          .join("")
      : `<tr><td colspan="7" style="text-align:center;">Belum ada data Rekap Mahasiswa.</td></tr>`;
  }
}

function renderRecapTable() {
  const role = getSession()?.role;
  if (role !== "dosen" && role !== "admin") return;
  const query = ($("recap-search-input")?.value || "").trim().toLowerCase();
  const topicQuery = recapActiveView === "practice"
    ? ($("recap-practice-topic")?.value || "").trim().toLowerCase()
    : "";
  const nimQuery = ($("recap-practice-nim")?.value || "").trim().toLowerCase();
  const statusBox = $("recap-status-box");
  const tableWrap = $("recap-table-wrap");
  const thead = $("recap-thead");
  const tbody = $("recap-tbody");
  if (!thead || !tbody || !statusBox || !tableWrap) return;

  const filtered = recapRows.filter((r) => {
    const nim = String(r.nim || "").toLowerCase();
    const studentName = String(r.student_name || r.nama || "").toLowerCase();
    const topic = String(r.topic || "").toLowerCase();
    const searchText = recapActiveView === "practice"
      ? `${nim} ${studentName} ${topic} ${r.question_id || ""} ${r.selected_answer || ""}`.toLowerCase()
      : `${nim} ${studentName} ${r.exam_id || ""}`.toLowerCase();
    return nim.includes(nimQuery) && topic.includes(topicQuery) && searchText.includes(query);
  });

  if (!filtered.length) {
    tableWrap.classList.add("hidden");
    statusBox.classList.remove("hidden");
    statusBox.textContent = recapRows.length
      ? "Tidak ada data yang cocok dengan filter."
      : "Belum ada data rekap untuk ditampilkan.";
    return;
  }

  statusBox.classList.add("hidden");
  tableWrap.classList.remove("hidden");

  if (recapActiveView === "practice") {
    thead.innerHTML = `<tr><th>NIM</th><th>Nama</th><th>Topik</th><th>ID Soal</th><th>Jawaban Dipilih</th><th>Status</th><th>Waktu Percobaan</th></tr>`;
    tbody.innerHTML = filtered
      .map((r) => {
        const status = r.is_correct === true ? "Benar" : r.is_correct === false ? "Salah" : "-";
        return `<tr>
          <td><strong>${escapeQuestionText(r.nim || "-")}</strong></td>
          <td>${escapeQuestionText(r.student_name || "-")}</td>
          <td>${escapeQuestionText(r.topic || "-")}</td>
          <td>${escapeQuestionText(r.question_id || "-")}</td>
          <td>${escapeQuestionText(r.selected_answer || "-")}</td>
          <td><span class="badge ${r.is_correct === true ? "badge-green" : "badge-yellow"}">${status}</span></td>
          <td>${escapeQuestionText(r.attempted_at || "-")}</td>
        </tr>`;
      })
      .join("");
    return;
  }

  thead.innerHTML = `<tr><th>NIM</th><th>Nama</th><th>Exam ID</th><th>Skor / %</th><th>Status</th><th>Waktu Submit</th></tr>`;
  tbody.innerHTML = filtered
    .map((r) => {
      const score = r.percentage !== undefined ? `${r.score ?? 0} (${r.percentage}%)` : r.score ?? "-";
      const status = r.status || "submitted";
      return `<tr>
        <td><strong>${r.nim || "-"}</strong></td>
        <td>${r.student_name || r.nama || "-"}</td>
        <td>${r.exam_id || "-"}</td>
        <td><span class="log-highlight-pill">${score}</span></td>
        <td><span class="badge badge-blue">${status}</span></td>
        <td>${r.submitted_at || "-"}</td>
      </tr>`;
    })
    .join("");
}

async function loadDosenRecapAdmin(notify) {
  const role = getSession()?.role;
  if (role !== "dosen" && role !== "admin") return;
  const keyInput = $("recap-admin-key");
  const adminKey = (keyInput?.value || sessionStorage.getItem("algo_admin_key") || "").trim();
  const statusBox = $("recap-status-box");
  const tableWrap = $("recap-table-wrap");
  if (!adminKey) {
    tableWrap?.classList.add("hidden");
    statusBox?.classList.remove("hidden");
    if (statusBox) statusBox.textContent = "Masukkan Admin Key terlebih dahulu.";
    return;
  }
  sessionStorage.setItem("algo_admin_key", adminKey);
  tableWrap?.classList.add("hidden");
  statusBox?.classList.remove("hidden");
  if (statusBox) statusBox.textContent = "Memuat data rekap...";

  try {
    const res = await fetch(`/api/results-admin?view=${encodeURIComponent(recapActiveView)}`, {
      headers: { "x-admin-key": adminKey },
    });
    if (res.status === 401 || res.status === 403) {
      recapRows = [];
      if (statusBox) statusBox.textContent = "Akses ditolak (401/403). Periksa Admin Key Anda.";
      notify?.("✕ Kunci admin tidak valid.");
      return;
    }
    if (!res.ok) {
      recapRows = [];
      const message = res.status >= 500
        ? `Server gagal memuat rekap (${res.status}). Coba lagi.`
        : `Gagal memuat data rekap (${res.status}).`;
      if (statusBox) statusBox.textContent = message;
      notify?.(`✕ ${message}`);
      return;
    }
    const data = await res.json();
    recapRows = Array.isArray(data) ? data : [];
    renderRecapTable();
  } catch (err) {
    recapRows = [];
    if (statusBox) statusBox.textContent = err?.message || "Gagal terhubung ke server.";
    notify?.(`✕ ${err?.message || "Gagal memuat rekap."}`);
  }
}

async function downloadSebConfig(notify) {
  const examId = ($("recap-exam-id-input")?.value || "ALG101-UTS").trim();
  const adminKey = ($("recap-admin-key")?.value || sessionStorage.getItem("algo_admin_key") || "").trim();
  if (!examId) return notify?.("✕ Masukkan exam_id terlebih dahulu.");
  try {
    const headers = adminKey ? { "x-admin-key": adminKey } : {};
    const res = await fetch(`/api/seb-config?exam_id=${encodeURIComponent(examId)}`, { headers });
    if (!res.ok) {
      notify?.(`✕ Gagal mengunduh .seb (${res.status}).`);
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${examId}.seb`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    notify?.(`✕ ${err?.message || "Gagal mengunduh .seb."}`);
  }
}

export async function loadDosenContent(notify) {
  if ($("dosen-tugas-list")) $("dosen-tugas-list").innerHTML = `<div class="empty-state-box">Memuat data mahasiswa...</div>`;
  if ($("dosen-materi-list")) $("dosen-materi-list").innerHTML = `<div class="empty-state-box">Memuat daftar materi...</div>`;
  try {
    const res = await apiGetDosenData();
    if (res.status === "success") {
      const ungraded = (res.tugasList || []).filter((t) => t.status !== "Dinilai").length;
      $("dosen-stat-materi").textContent = `${(res.materiList || []).length} Modul`;
      $("dosen-stat-tugas").textContent = `${(res.tugasList || []).length} Kiriman`;
      $("dosen-stat-ungraded").textContent = `${ungraded} Tugas`;
      $("dosen-stat-players").textContent = `${(res.scoreList || []).length} Sesi`;
      renderDosenMateriList(res.materiList, notify);
      renderDosenTugasList(res.tugasList, notify);
      renderDosenGameTable(res.scoreList);
      cachedLoginLogs = res.loginList || [];
      cachedVideoLogs = res.videoList || [];
      cachedDosenSnapshot = res;
      renderDosenLogAktivitas();
    } else {
      notify?.(`✕ ${res.message || "Gagal memuat data dosen."}`);
    }
  } catch (err) {
    notify?.(`✕ ${err.message || "Gagal sinkron data Spreadsheet."}`);
  }
}

export async function loadDashboardContent(user, notify) {
  if (user.role === "dosen") {
    await loadQuestionBank(notify);
    loadExamSets(notify);
    return loadDosenContent(notify);
  }
  await loadQuestionBank(notify);
  loadExamSets(notify);
  renderStudentPracticeData();
  renderTujuanPembelajaran();
  if ($("lms-materi-grid")) $("lms-materi-grid").innerHTML = `<div class="empty-state-box">Memuat materi...</div>`;
  if ($("lms-tugas-history")) $("lms-tugas-history").innerHTML = `<div class="empty-state-box">Memuat riwayat tugas...</div>`;
  try {
    const res = await apiGetDashboardData(user.nim);
    if (res.status === "success") {
      renderGameStats(res.gameStats);
      renderMateriList(res.materi, {
        user,
        tugas: res.tugas,
        evaluasi: res.evaluasi,
        notify,
      });
      renderEvaluasiSummary(user, res.gameStats, res.tugas, res.evaluasi);
    } else {
      notify?.(`✕ ${res.message || "Gagal memuat data LMS."}`);
    }
  } catch (err) {
    notify?.(`✕ ${err.message || "Gagal sinkron data Spreadsheet."}`);
  }
}

export function showDashboardView(user, notify) {
  document.body.classList.add("lms-in-dashboard");
  void flushPracticeSubmitQueue(notify);
  $("lms-auth-section")?.classList.add("hidden");
  $("lms-dashboard-section")?.classList.remove("hidden");

  const isDosen = user.role === "dosen";
  $("sidebar-avatar").textContent = (user.nama || "U").trim().charAt(0).toUpperCase();
  $("sidebar-user-name").textContent = user.nama;
  $("sidebar-user-meta").textContent = isDosen ? `ID: ${user.nim} • Pengajar` : `${user.kelas} • NIM: ${user.nim}`;
  $("sidebar-role-badge").textContent = isDosen ? "Mode Dosen" : "Mode Mahasiswa";
  $("sidebar-nav-label").textContent = isDosen ? "PANEL PENGAJAR" : "MODUL PEMBELAJARAN";

  $("sidebar-menu-mahasiswa")?.classList.toggle("hidden", isDosen);
  $("sidebar-menu-dosen")?.classList.toggle("hidden", !isDosen);
  document.querySelector('[data-lms-tab="dosen-recap-cbt"]')?.classList.toggle("hidden", !isDosen);
  if (!isDosen) {
    $("panel-dosen-recap-cbt")?.classList.add("hidden");
    recapRows = [];
    if ($("recap-tbody")) $("recap-tbody").innerHTML = "";
  }

  if (isDosen) {
    $("dosen-hero-title").textContent = `Halo, ${user.nama}! Kelola Kelas Digital.`;
    const saved = localStorage.getItem("algo_lms_active_tab_dosen");
    const valid = saved && saved.startsWith("dosen-") && $(`panel-${saved}`);
    switchSidebarTab(valid ? saved : "dosen-ringkasan");
  } else {
    $("hero-welcome-title").textContent = `Halo, ${user.nama}! Mari Mulai Petualangan Belajarmu.`;
    const saved = localStorage.getItem("algo_lms_active_tab_mhs");
    const valid = saved && saved.startsWith("mhs-") && $(`panel-${saved}`);
    const hashTarget = window.location.hash.slice(1);
    const requested = hashTarget?.startsWith("mhs-") && $(`panel-${hashTarget}`) ? hashTarget : null;
    switchSidebarTab(requested || (valid ? saved : "mhs-pendahuluan"));
  }
  loadDashboardContent(user, notify);
}

export function initDashboardUI({ onLogout, notify }) {
  questionBankNotify = notify;
  loadPracticeProgress(notify);
  document.querySelectorAll(".sidebar-nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchSidebarTab(btn.dataset.lmsTab));
  });
  $("btn-hero-start")?.addEventListener("click", () => switchSidebarTab("mhs-materi"));
  $("practice-topic-filter")?.addEventListener("change", (event) => {
    const previousTopic = $("practice-topic-filter").dataset.currentTopic || "";
    const nextTopic = event.target.value;
    const applyTopic = () => {
      event.target.value = nextTopic;
      $("practice-topic-filter").dataset.currentTopic = nextTopic;
      practiceIndex = 0;
      practiceBatchIndex = 0;
      renderPracticeQuestion();
    };
    if (hasPracticeProgress(previousTopic)) {
      event.target.value = previousTopic;
      openPracticeConfirm(
        "Pindah Topik?",
        "Progres atau hasil topik sebelumnya belum di-reset.",
        "Pindah Topik",
        applyTopic
      );
      return;
    }
    applyTopic();
  });
  $("btn-practice-reset")?.addEventListener("click", resetCurrentPracticeTopic);
  $("btn-practice-confirm-cancel")?.addEventListener("click", closePracticeConfirm);
  $("btn-practice-confirm")?.addEventListener("click", applyPracticeConfirm);
  $("practice-confirm-modal")?.addEventListener("click", (event) => {
    if (event.target === $("practice-confirm-modal")) closePracticeConfirm();
  });
  $("btn-cbt-start")?.addEventListener("click", startCbt);
  $("btn-cbt-submit")?.addEventListener("click", submitCbt);
  $("btn-dosen-hero-grade")?.addEventListener("click", () => switchSidebarTab("dosen-penilaian"));
  $("bank-search-input")?.addEventListener("input", renderQuestionBank);
  $("bank-status-filter")?.addEventListener("change", renderQuestionBank);
  $("bank-topic-filter")?.addEventListener("change", renderQuestionBank);
  $("btn-reset-bank-filters")?.addEventListener("click", () => {
    resetBankFilters();
  });
  $("btn-add-bank-question")?.addEventListener("click", () => openQuestionModal());
  $("btn-bank-question-cancel")?.addEventListener("click", closeQuestionModal);
  $("btn-bank-question-close")?.addEventListener("click", closeQuestionModal);
  $("bank-question-modal")?.addEventListener("click", (e) => {
    if (e.target === $("bank-question-modal")) closeQuestionModal();
  });
  $("form-bank-question")?.addEventListener("submit", (e) => {
    e.preventDefault();
    saveQuestionFromForm(notify);
  });
  $("btn-reset-bank-sample")?.addEventListener("click", async () => {
    if (!window.confirm("Reset semua perubahan Bank Soal ke data sampel?")) return;
    try {
      localStorage.removeItem(QUESTION_BANK_STORAGE_KEY);
      const loaded = await loadQuestionBank(notify, true);
      if (!loaded) return;
      resetBankFilters();
      notify("✓ Bank Soal dikembalikan ke data sampel.");
    } catch (err) {
      notify(`✕ Gagal reset Bank Soal: ${err.message}`);
    }
  });
  $("btn-add-exam-set")?.addEventListener("click", () => openExamSetModal());
  $("btn-exam-set-cancel")?.addEventListener("click", closeExamSetModal);
  $("btn-exam-set-close")?.addEventListener("click", closeExamSetModal);
  $("exam-set-modal")?.addEventListener("click", (e) => {
    if (e.target === $("exam-set-modal")) closeExamSetModal();
  });
  $("form-exam-set")?.addEventListener("submit", (e) => {
    e.preventDefault();
    saveExamSetFromForm(notify);
  });
  $("btn-exam-payload-close")?.addEventListener("click", () => {
    $("exam-payload-modal")?.classList.add("hidden");
  });
  $("exam-payload-modal")?.addEventListener("click", (e) => {
    if (e.target === $("exam-payload-modal")) $("exam-payload-modal").classList.add("hidden");
  });
  $("btn-mobile-sidebar")?.addEventListener("click", () => toggleMobileSidebar());
  $("sidebar-backdrop")?.addEventListener("click", () => toggleMobileSidebar(true));

  $("btn-refresh-lms")?.addEventListener("click", async () => {
    const user = getSession();
    if (!user) return;
    notify("Menyinkronkan data terbaru...");
    await flushVideoLogQueue();
    await flushPracticeSubmitQueue(notify);
    loadDashboardContent(user, notify);
  });
  window.addEventListener("online", () => {
    void flushPracticeSubmitQueue(notify);
  });

  $("form-submit-tugas")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const user = getSession();
    if (!user) return;
    const btn = $("btn-submit-tugas");
    btn.disabled = true;
    btn.textContent = "Mengirim Tugas...";
    try {
      const res = await apiSubmitTugas({
        nim: user.nim,
        nama: user.nama,
        kelas: user.kelas,
        judulTugas: $("tugas-judul").value,
        linkJawaban: $("tugas-link").value.trim(),
        catatan: $("tugas-catatan").value.trim(),
      });
      if (res.status === "success") {
        e.target.reset();
        notify(`✓ ${res.message}`);
        await loadDashboardContent(user, notify);
      } else {
        notify(`✕ ${res.message || "Gagal mengirim tugas."}`);
      }
    } catch (err) {
      notify?.(`✕ ${err.message || "Gagal terhubung ke server."}`);
    } finally {
      btn.disabled = false;
      btn.textContent = "Kirim Jawaban Tugas";
    }
  });

  $("btn-cancel-edit-materi")?.addEventListener("click", resetMateriForm);
  $("log-search-input")?.addEventListener("input", renderDosenLogAktivitas);
  $("log-type-filter")?.addEventListener("change", () => {
    if ($("log-quick-filter")) $("log-quick-filter").value = "";
    renderDosenLogAktivitas();
  });
  $("log-device-filter")?.addEventListener("change", renderDosenLogAktivitas);
  $("log-role-filter")?.addEventListener("change", renderDosenLogAktivitas);
  $("log-quick-filter")?.addEventListener("change", renderDosenLogAktivitas);
  $("btn-reset-log-filters")?.addEventListener("click", () => {
    $("log-search-input").value = "";
    $("log-type-filter").value = "login";
    $("log-device-filter").value = "";
    $("log-role-filter").value = "";
    $("log-quick-filter").value = "";
    renderDosenLogAktivitas();
  });
  $("btn-export-log-csv")?.addEventListener("click", exportFilteredLogsToCsv);
  if ($("recap-admin-key")) {
    $("recap-admin-key").value = sessionStorage.getItem("algo_admin_key") || "";
  }
  $("btn-recap-load")?.addEventListener("click", () => loadDosenRecapAdmin(notify));
  ["recap-search-input", "recap-practice-topic", "recap-practice-nim"].forEach((id) => {
    const input = $(id);
    input?.addEventListener("input", renderRecapTable);
    input?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      renderRecapTable();
    });
  });
  $("btn-recap-tab-cbt")?.addEventListener("click", () => {
    recapActiveView = "cbt";
    recapRows = [];
    renderRecapTable();
    $("btn-recap-tab-cbt")?.classList.replace("btn-secondary", "btn-primary");
    $("btn-recap-tab-practice")?.classList.replace("btn-primary", "btn-secondary");
    loadDosenRecapAdmin(notify);
  });
  $("btn-recap-tab-practice")?.addEventListener("click", () => {
    recapActiveView = "practice";
    recapRows = [];
    renderRecapTable();
    $("btn-recap-tab-practice")?.classList.replace("btn-secondary", "btn-primary");
    $("btn-recap-tab-cbt")?.classList.replace("btn-primary", "btn-secondary");
    loadDosenRecapAdmin(notify);
  });
  $("btn-download-seb")?.addEventListener("click", () => downloadSebConfig(notify));

  $("form-add-materi")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const urlRes = normalizeMaterialUrl($("materi-link").value);
    if (!urlRes.valid) {
      notify?.(`✕ ${urlRes.error}`);
      return;
    }
    const editRow = $("materi-edit-row").value.trim();
    const payload = {
      pertemuan: $("materi-pertemuan").value.trim(),
      judul: $("materi-judul").value.trim(),
      tipe: normalizeMaterialType($("materi-tipe").value),
      link: urlRes.url,
      url: urlRes.url,
      embedUrl: urlRes.embedUrl,
      deskripsi: $("materi-deskripsi").value.trim(),
    };
    const btn = $("btn-add-materi");
    btn.disabled = true;
    btn.textContent = editRow ? "Menyimpan Perubahan..." : "Mempublikasikan...";
    try {
      const res = editRow
        ? await apiUpdateMateri({ rowNumber: Number(editRow), ...payload })
        : await apiAddMateri(payload);
      if (res.status === "success") {
        resetMateriForm();
        notify(`✓ ${res.message}`);
        await loadDosenContent(notify);
      } else {
        notify?.(`✕ ${res.message || "Gagal menyimpan materi."}`);
      }
    } catch (err) {
      notify?.(`✕ ${err.message || "Gagal terhubung ke server."}`);
    } finally {
      btn.disabled = false;
      btn.textContent = $("materi-edit-row").value ? "Simpan Perubahan" : "Publikasikan Materi";
    }
  });

  const logoutModal = $("logout-confirm-modal");
  const closeLogoutModal = () => logoutModal?.classList.add("hidden");

  $("btn-lms-logout")?.addEventListener("click", () => {
    logoutModal?.classList.remove("hidden");
  });

  $("btn-logout-cancel")?.addEventListener("click", closeLogoutModal);
  logoutModal?.addEventListener("click", (e) => {
    if (e.target === logoutModal) closeLogoutModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if ($("practice-confirm-modal") && !$("practice-confirm-modal").classList.contains("hidden")) closePracticeConfirm();
      if (logoutModal && !logoutModal.classList.contains("hidden")) closeLogoutModal();
      if ($("bank-question-modal") && !$("bank-question-modal").classList.contains("hidden")) closeQuestionModal();
    }
  });

  $("btn-logout-confirm")?.addEventListener("click", () => {
    closeLogoutModal();
    clearSession();
    localStorage.removeItem("algo_lms_active_tab_mhs");
    localStorage.removeItem("algo_lms_active_tab_dosen");
    document.body.classList.remove("lms-in-dashboard");
    toggleMobileSidebar(true);
    notify("Anda telah keluar dari Kelas Digital.");
    onLogout();
  });
}