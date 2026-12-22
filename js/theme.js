// js/theme.js — Light / Dark Mode Switcher
(function () {
  const saved = localStorage.getItem("artisan-hub-theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute("data-theme", saved || (prefersDark ? "dark" : "light"));
})();

window.toggleTheme = function () {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("artisan-hub-theme", next);
  updateThemeButton(next);
};

function updateThemeButton(theme) {
  const btn = document.getElementById("theme-toggle-btn");
  if (!btn) return;
  btn.textContent = theme === "dark" ? "☀️ Light" : "🌙 Dark";
}

document.addEventListener("DOMContentLoaded", () => {
  updateThemeButton(document.documentElement.getAttribute("data-theme") || "light");
});