import { TEXT } from "./app-text.js";

const THEME_STORAGE_KEY = "l1210-print-helper:theme";

export function createBusyOverlayController(overlayEl, titleEl, messageEl) {
  function show(title = TEXT.loadingPreviewTitle, message = TEXT.loadingPreviewMessage) {
    titleEl.textContent = title;
    messageEl.textContent = message;
    overlayEl.classList.remove("hidden");
  }

  function hide() {
    overlayEl.classList.add("hidden");
  }

  return { show, hide };
}

export function initThemeToggle(toggleBtn, labelEl) {
  const applyTheme = (theme) => {
    document.body.dataset.theme = theme;
    toggleBtn.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
    labelEl.textContent = theme === "dark" ? TEXT.themeDark : TEXT.themeLight;
  };

  const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
  const defaultTheme = savedTheme || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  applyTheme(defaultTheme);

  toggleBtn.addEventListener("click", () => {
    const nextTheme = document.body.dataset.theme === "dark" ? "light" : "dark";
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    applyTheme(nextTheme);
  });
}

export function initStepCards() {
  document.querySelectorAll("[data-collapsible]").forEach((card) => {
    const toggle = card.querySelector(".stepToggle");
    if (!toggle) {
      return;
    }

    toggle.addEventListener("click", () => {
      const willExpand = card.classList.contains("is-collapsed");
      card.classList.toggle("is-collapsed", !willExpand);
      toggle.setAttribute("aria-expanded", willExpand ? "true" : "false");
    });
  });
}
