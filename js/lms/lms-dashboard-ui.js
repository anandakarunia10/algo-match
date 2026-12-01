import { LMS_CONFIG } from "./lms-config.js";
import { clearSession, getSession } from "./lms-session.js";
import {
  apiGetDashboardData,
  apiSubmitTugas,
  apiGetDosenData,
  apiAddMateri,
  apiUpdateMateri,
  apiDeleteMateri,
  apiGradeTugas,
} from "./lms-api.js";

let cachedDosenMateri = [];
const $ = (id) => document.getElementById(id);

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

function renderMateriList(list) {
  const grid = $("lms-materi-grid");
  if (!grid) return;
  if (!list?.length) {
    grid.innerHTML = `<div class="empty-state-box">Belum ada materi yang diunggah pada tab 'Materi' di Spreadsheet.</div>`;
    return;
  }
  grid.innerHTML = list
    .map((m) => {
      const embedUrl = getYouTubeEmbedUrl(m.link);
      const mediaContent = embedUrl
        ? `<div class="video-embed-wrapper">
             <iframe
               src="${embedUrl}"
               title="${m.judul}"
               allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
               allowfullscreen
               loading="lazy">
             </iframe>
           </div>`
        : `<div class="card-footer">
             <a href="${m.link}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-full">Buka Materi</a>
           </div>`;

      return `
        <article class="card">
          <div class="materi-card-top">
            <span class="badge badge-blue">${m.pertemuan}</span>
            <span class="badge badge-yellow">${m.tipe}</span>
          </div>
          <h3 class="card-title">${m.judul}</h3>
          <p class="card-desc">${m.deskripsi}</p>
          ${mediaContent}
        </article>`;
    })
    .join("");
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
      return `
        <div class="tugas-history-item">
          <div class="tugas-item-head">
            <span class="tugas-item-title">${t.judulTugas}</span>
            <span class="badge ${graded ? "badge-green" : "badge-yellow"}">${graded ? `Nilai: ${t.nilai}` : t.status}</span>
          </div>
          <div class="tugas-item-meta">Dikirim: ${t.timestamp} • Catatan: ${t.catatan}</div>
          <div class="tugas-item-footer">
            <a href="${t.linkJawaban}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Lihat Tautan Jawaban</a>
          </div>
        </div>`;
    })
    .join("");
}

function renderEvaluasiSummary(stats, tugas) {
  $("eval-game-score").textContent = `${stats.totalScore} / 120 (${stats.totalStars} ★)`;
  $("eval-tugas-count").textContent = `${tugas.length} Tugas`;
  const nums = tugas.map((t) => Number(t.nilai)).filter((n) => !Number.isNaN(n));
  $("eval-tugas-avg").textContent = nums.length
    ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)
    : "Menunggu Nilai";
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
  $("materi-tipe").value = m.tipe;
  $("materi-link").value = m.link;
  $("materi-deskripsi").value = m.deskripsi;
  $("materi-form-badge").textContent = `Edit Konten (${m.id})`;
  $("materi-form-heading").textContent = "Perbarui Modul Materi";
  $("btn-add-materi").textContent = "Simpan Perubahan";
  $("btn-cancel-edit-materi")?.classList.remove("hidden");
  $("form-add-materi")?.scrollIntoView({ behavior: "smooth", block: "center" });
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
      const isEmbed = Boolean(getYouTubeEmbedUrl(m.link));
      return `
        <div class="tugas-history-item">
          <div class="tugas-item-head">
            <span class="tugas-item-title">${m.pertemuan} — ${m.judul}</span>
            <span class="badge ${isEmbed ? "badge-green" : "badge-yellow"}">${isEmbed ? "YouTube Embed" : m.tipe}</span>
          </div>
          <div class="tugas-item-meta">${m.deskripsi}</div>
          <div class="tugas-item-footer">
            <a href="${m.link}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Cek Tautan</a>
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
    } else {
      notify?.(`✕ ${res.message || "Gagal memuat data dosen."}`);
    }
  } catch (err) {
    notify?.(`✕ ${err.message || "Gagal sinkron data Spreadsheet."}`);
  }
}

export async function loadDashboardContent(user, notify) {
  if (user.role === "dosen") return loadDosenContent(notify);
  renderTujuanPembelajaran();
  if ($("lms-materi-grid")) $("lms-materi-grid").innerHTML = `<div class="empty-state-box">Memuat materi...</div>`;
  if ($("lms-tugas-history")) $("lms-tugas-history").innerHTML = `<div class="empty-state-box">Memuat riwayat tugas...</div>`;
  try {
    const res = await apiGetDashboardData(user.nim);
    if (res.status === "success") {
      renderGameStats(res.gameStats);
      renderMateriList(res.materi);
      renderTugasHistory(res.tugas, "lms-tugas-history");
      renderEvaluasiSummary(res.gameStats, res.tugas);
    } else {
      notify?.(`✕ ${res.message || "Gagal memuat data LMS."}`);
    }
  } catch (err) {
    notify?.(`✕ ${err.message || "Gagal sinkron data Spreadsheet."}`);
  }
}

export function showDashboardView(user, notify) {
  document.body.classList.add("lms-in-dashboard");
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

  if (isDosen) {
    $("dosen-hero-title").textContent = `Halo, ${user.nama}! Kelola Kelas Digital.`;
    switchSidebarTab("dosen-ringkasan");
  } else {
    $("hero-welcome-title").textContent = `Halo, ${user.nama}! Mari Mulai Petualangan Belajarmu.`;
    switchSidebarTab("mhs-pendahuluan");
  }
  loadDashboardContent(user, notify);
}

export function initDashboardUI({ onLogout, notify }) {
  document.querySelectorAll(".sidebar-nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchSidebarTab(btn.dataset.lmsTab));
  });
  $("btn-hero-start")?.addEventListener("click", () => switchSidebarTab("mhs-materi"));
  $("btn-dosen-hero-grade")?.addEventListener("click", () => switchSidebarTab("dosen-penilaian"));
  $("btn-mobile-sidebar")?.addEventListener("click", () => toggleMobileSidebar());
  $("sidebar-backdrop")?.addEventListener("click", () => toggleMobileSidebar(true));

  $("btn-refresh-lms")?.addEventListener("click", () => {
    const user = getSession();
    if (!user) return;
    notify("Menyinkronkan data terbaru...");
    loadDashboardContent(user, notify);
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

  $("form-add-materi")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const editRow = $("materi-edit-row").value.trim();
    const payload = {
      pertemuan: $("materi-pertemuan").value.trim(),
      judul: $("materi-judul").value.trim(),
      tipe: $("materi-tipe").value,
      link: $("materi-link").value.trim(),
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

  $("btn-lms-logout")?.addEventListener("click", () => {
    clearSession();
    document.body.classList.remove("lms-in-dashboard");
    toggleMobileSidebar(true);
    notify("Anda telah keluar dari Kelas Digital.");
    onLogout();
  });
}