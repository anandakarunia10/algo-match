import { apiGetDashboardData } from "./lms/lms-api.js";

const CURATED_RESOURCES = [
  {
    pertemuan: "Pengantar",
    judul: "Pengenalan Logika Algoritma & Pemrograman Dasar",
    deskripsi: "Video pengantar memahami cara kerja berpikir komputasional sebelum menyusun flowchart dan kode program.",
    tipe: "Video",
    link: "https://www.youtube.com/watch?v=zOjov-2OZ0E",
  },
];

let allResources = [];
let activeFilter = "all";
let searchQuery = "";

const $ = (id) => document.getElementById(id);

function toEmbedUrl(rawUrl) {
  if (!rawUrl || rawUrl === "#") return null;
  const url = String(rawUrl).trim();

  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (ytMatch) {
    return `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`;
  }

  const driveFileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveFileMatch) {
    return `https://drive.google.com/file/d/${driveFileMatch[1]}/preview`;
  }

  const driveOpenMatch = url.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
  if (driveOpenMatch) {
    return `https://drive.google.com/file/d/${driveOpenMatch[1]}/preview`;
  }

  if (url.startsWith("https://")) {
    return url;
  }

  return null;
}

function normalizeCategory(tipe) {
  const lower = String(tipe || "").toLowerCase();
  if (lower.includes("video")) return "Video";
  if (lower.includes("modul") || lower.includes("pdf") || lower.includes("slide")) return "Modul";
  return "Interaktif";
}

function openFullscreenModal(item) {
  const embedUrl = toEmbedUrl(item.link);
  if (!embedUrl) return;
  $("sb-modal-badge").textContent = `${item.pertemuan} • ${item.tipe}`;
  $("sb-modal-title").textContent = item.judul;
  $("sb-modal-iframe").src = embedUrl;
  $("sb-modal")?.classList.remove("hidden");
}

function closeFullscreenModal() {
  $("sb-modal")?.classList.add("hidden");
  if ($("sb-modal-iframe")) $("sb-modal-iframe").src = "";
}

function renderResources() {
  const grid = $("sb-materi-grid");
  if (!grid) return;

  const filtered = allResources.filter((item) => {
    const matchCategory = activeFilter === "all" || normalizeCategory(item.tipe) === activeFilter;
    const keyword = searchQuery.toLowerCase();
    const matchSearch =
      !keyword ||
      item.judul.toLowerCase().includes(keyword) ||
      item.deskripsi.toLowerCase().includes(keyword) ||
      item.pertemuan.toLowerCase().includes(keyword);
    return matchCategory && matchSearch;
  });

  if (!filtered.length) {
    grid.innerHTML = `<div class="sb-empty-state">Tidak ada materi yang sesuai dengan filter atau kata kunci pencarian.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((item, idx) => {
      const embedUrl = toEmbedUrl(item.link);
      const embedBlock = embedUrl
        ? `<div class="sb-embed-frame">
             <iframe
               src="${embedUrl}"
               title="${item.judul}"
               allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
               allowfullscreen
               loading="lazy">
             </iframe>
           </div>`
        : `<div class="sb-empty-state">Pratinjau embed tidak tersedia untuk tautan ini.</div>`;

      return `
        <article class="card sb-card">
          <div>
            <div class="sb-card-top">
              <span class="badge badge-blue">${item.pertemuan}</span>
              <span class="badge badge-yellow">${item.tipe}</span>
            </div>
            <h3 class="card-title">${item.judul}</h3>
            <p class="card-desc">${item.deskripsi}</p>
          </div>
          ${embedBlock}
          <div class="sb-card-actions">
            <button type="button" class="btn btn-primary btn-full btn-sb-expand" data-idx="${idx}">
              Perbesar Tampilan
            </button>
          </div>
        </article>`;
    })
    .join("");

  grid.querySelectorAll(".btn-sb-expand").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = filtered[Number(btn.dataset.idx)];
      if (item) openFullscreenModal(item);
    });
  });
}

async function initSumberBelajar() {
  document.querySelectorAll(".sb-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".sb-filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeFilter = btn.dataset.filter || "all";
      renderResources();
    });
  });

  $("sb-search-input")?.addEventListener("input", (e) => {
    searchQuery = e.target.value.trim();
    renderResources();
  });

  $("sb-modal-close")?.addEventListener("click", closeFullscreenModal);
  $("sb-modal-backdrop")?.addEventListener("click", closeFullscreenModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeFullscreenModal();
  });

  allResources = [...CURATED_RESOURCES];
  renderResources();

  try {
    const res = await apiGetDashboardData("");
    if (res.status === "success" && Array.isArray(res.materi) && res.materi.length > 0) {
      allResources = [...res.materi, ...CURATED_RESOURCES];
      renderResources();
    }
  } catch {
    renderResources();
  }
}

document.addEventListener("DOMContentLoaded", initSumberBelajar);