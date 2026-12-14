import { getSession } from "./lms-session.js";
import { initAuthUI, showAuthView } from "./lms-auth-ui.js";
import { initDashboardUI, showDashboardView } from "./lms-dashboard-ui.js";

function showToast(message) {
  const toast = document.getElementById("toast-notification");
  if (!toast) return;
  const raw = String(message || "");
  const isError = raw.trim().startsWith("✕");
  const cleanText = raw.replace(/^[✓✕]\s*/, "");

  toast.className = `toast ${isError ? "toast-error" : "toast-success"}`;
  toast.innerHTML = `
    <span class="toast-icon">${isError ? "✕" : "✓"}</span>
    <span class="toast-text">${cleanText}</span>
    <button type="button" class="toast-close" aria-label="Tutup">×</button>
  `;
  toast.querySelector(".toast-close")?.addEventListener("click", () => {
    clearTimeout(toast._timer);
    toast.classList.add("hidden");
  });

  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add("hidden"), 3500);
}

function initThemeToggle() {
  const syncButtons = (isDark) => {
    document.querySelectorAll(".btn-theme-toggle").forEach((btn) => {
      btn.textContent = isDark ? "☀️ Light" : "🌙 Dark";
    });
  };
  syncButtons(document.documentElement.getAttribute("data-theme") === "dark");
  window.addEventListener("storage", (e) => {
    if (e.key !== "algo_lms_theme") return;
    const isDark = e.newValue === "dark";
    if (isDark) {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    syncButtons(isDark);
  });
  document.querySelectorAll(".btn-theme-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextDark = document.documentElement.getAttribute("data-theme") !== "dark";
      if (nextDark) {
        document.documentElement.setAttribute("data-theme", "dark");
        localStorage.setItem("algo_lms_theme", "dark");
      } else {
        document.documentElement.removeAttribute("data-theme");
        localStorage.setItem("algo_lms_theme", "light");
      }
      syncButtons(nextDark);
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initThemeToggle();
  initAuthUI({
    onLoginSuccess: (user) => showDashboardView(user, showToast),
    notify: showToast,
  });

  initDashboardUI({
    onLogout: () => showAuthView(),
    notify: showToast,
  });

  const activeUser = getSession();
  if (activeUser) {
    showDashboardView(activeUser, showToast);
  } else {
    showAuthView();
  }
});