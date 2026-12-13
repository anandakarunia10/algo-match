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

document.addEventListener("DOMContentLoaded", () => {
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