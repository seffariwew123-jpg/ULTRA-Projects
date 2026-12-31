(() => {
  const BAR_ID = "ytdl-watch-bar";
  const SHORTS_BTN_CLASS = "ytdl-shorts-btn-wrap";
  const MODAL_ID = "ytdl-quality-modal-overlay";
  const TOAST_ID = "ytdl-toast";

  const QUALITIES = [
    { value: "2160", label: "2160p", badge: "4K", format: "mp4" },
    { value: "1440", label: "1440p", badge: "2K", format: "mp4" },
    { value: "1080", label: "1080p", badge: "FHD", format: "mp4" },
    { value: "720", label: "720p", badge: "HD", format: "mp4" },
    { value: "480", label: "480p", badge: "SD", format: "mp4" },
    { value: "360", label: "360p", badge: "LOW", format: "mp4" },
    { value: "audio", label: "MP3", badge: "صوت", format: "audio" }
  ];

  let state = {
    enabled: true,
    defaultQuality: "1080"
  };

  let observer = null;
  let injectTimer = null;

  const DOWNLOAD_SVG = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 3v12"></path>
      <path d="m7 10 5 5 5-5"></path>
      <path d="M5 20h14"></path>
    </svg>
  `;

  const CHEVRON_SVG = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6"></path>
    </svg>
  `;

  const CLOSE_SVG = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M18 6 6 18"></path>
      <path d="m6 6 12 12"></path>
    </svg>
  `;

  function isWatchPage() {
    return location.pathname === "/watch" && new URLSearchParams(location.search).has("v");
  }

  function isShortsPage() {
    return location.pathname.startsWith("/shorts/");
  }

  function getVideoTitle() {
    if (isShortsPage()) {
      const activeTitle = document.querySelector(
        "ytd-reel-video-renderer[is-active] h2.title, ytd-reel-video-renderer[is-active] yt-formatted-string.ytd-reel-player-header-renderer, #shorts-title"
      );
      return activeTitle?.textContent?.trim() || document.title.replace(" - YouTube", "").trim() || "YouTube Short";
    }
    const titleEl = document.querySelector("ytd-watch-metadata #title h1 yt-formatted-string, ytd-watch-metadata #title h1");
    return titleEl?.textContent?.trim() || document.title.replace(" - YouTube", "").trim() || "YouTube Video";
  }

  function getCleanVideoUrl() {
    if (isShortsPage()) {
      return `${location.origin}${location.pathname}`;
    }
    const v = new URLSearchParams(location.search).get("v");
    return v ? `https://www.youtube.com/watch?v=${v}` : location.href;
  }

  function showToast(message, type = "info") {
    let toast = document.getElementById(TOAST_ID);
    if (!toast) {
      toast = document.createElement("div");
      toast.id = TOAST_ID;
      document.body.appendChild(toast);
    }
    toast.className = `ytdl-toast ytdl-toast--${type}`;
    toast.textContent = message;
    toast.classList.add("ytdl-toast--visible");

    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => {
      toast.classList.remove("ytdl-toast--visible");
    }, 4200);
  }

  async function triggerDownload(qualityObj, buttonEl = null) {
    const url = getCleanVideoUrl();
    const title = getVideoTitle();

    if (buttonEl) {
      buttonEl.disabled = true;
      buttonEl.classList.add("ytdl-loading");
    }

    showToast(`جاري تجهيز التحميل (${qualityObj.label})...`, "info");

    try {
      const response = await chrome.runtime.sendMessage({
        action: "START_DOWNLOAD",
        payload: {
          url,
          quality: qualityObj.value,
          format: qualityObj.format,
          title,
          isShort: isShortsPage()
        }
      });

      if (response?.ok) {
        showToast(`بدأ التحميل: ${response.filename || title}`, "success");
      } else {
        showToast(response?.message || "فشل بدء التحميل.", "error");
      }
    } catch {
      showToast("حدث خطأ في الاتصال بالإضافة.", "error");
    } finally {
      if (buttonEl) {
        buttonEl.disabled = false;
        buttonEl.classList.remove("ytdl-loading");
      }
    }
  }

  function removeAllInjected() {
    document.getElementById(BAR_ID)?.remove();
    document.querySelectorAll(`.${SHORTS_BTN_CLASS}`).forEach((el) => el.remove());
    document.getElementById(MODAL_ID)?.remove();
  }

  function buildWatchBar() {
    const bar = document.createElement("div");
    bar.id = BAR_ID;
    bar.setAttribute("dir", "rtl");

    const selectedQuality =
      QUALITIES.find((q) => q.value === state.defaultQuality) || QUALITIES[2];

    bar.innerHTML = `
      <div class="ytdl-bar-left">
        <div class="ytdl-brand">
          <span class="ytdl-brand-icon">${DOWNLOAD_SVG}</span>
          <span class="ytdl-brand-name">YTDownloader</span>
        </div>
      </div>
      <div class="ytdl-bar-controls">
        <div class="ytdl-select-wrap">
          <button type="button" class="ytdl-quality-trigger" aria-haspopup="listbox" aria-expanded="false">
            <span class="ytdl-quality-current">${selectedQuality.label}</span>
            <span class="ytdl-quality-badge">${selectedQuality.badge}</span>
            <span class="ytdl-chevron">${CHEVRON_SVG}</span>
          </button>
          <div class="ytdl-quality-menu" role="listbox"></div>
        </div>
        <button type="button" class="ytdl-download-btn">
          <span class="ytdl-btn-icon">${DOWNLOAD_SVG}</span>
          <span class="ytdl-btn-text">تحميل</span>
        </button>
      </div>
    `;

    let currentQuality = selectedQuality;
    const triggerBtn = bar.querySelector(".ytdl-quality-trigger");
    const currentLabel = bar.querySelector(".ytdl-quality-current");
    const currentBadge = bar.querySelector(".ytdl-quality-badge");
    const menu = bar.querySelector(".ytdl-quality-menu");
    const downloadBtn = bar.querySelector(".ytdl-download-btn");

    QUALITIES.forEach((q) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = `ytdl-quality-option${q.value === currentQuality.value ? " is-selected" : ""}`;
      item.setAttribute("role", "option");
      item.innerHTML = `
        <span>${q.label}</span>
        <span class="ytdl-opt-badge">${q.badge}</span>
      `;
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        currentQuality = q;
        currentLabel.textContent = q.label;
        currentBadge.textContent = q.badge;
        menu.querySelectorAll(".ytdl-quality-option").forEach((el) => el.classList.remove("is-selected"));
        item.classList.add("is-selected");
        menu.classList.remove("is-open");
        triggerBtn.setAttribute("aria-expanded", "false");
      });
      menu.appendChild(item);
    });

    triggerBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = menu.classList.toggle("is-open");
      triggerBtn.setAttribute("aria-expanded", String(open));
    });

    document.addEventListener("click", () => {
      menu.classList.remove("is-open");
      triggerBtn.setAttribute("aria-expanded", "false");
    });

    downloadBtn.addEventListener("click", () => {
      triggerDownload(currentQuality, downloadBtn);
    });

    return bar;
  }

  function injectWatchBar() {
    if (!state.enabled || !isWatchPage()) return;
    if (document.getElementById(BAR_ID)) return;

    const aboveFold = document.querySelector("ytd-watch-metadata #above-the-fold");
    const titleEl = aboveFold?.querySelector("#title") || document.querySelector("ytd-watch-metadata #title");
    if (!titleEl || !titleEl.parentElement) return;

    const bar = buildWatchBar();
    titleEl.parentElement.insertBefore(bar, titleEl);
  }

  function openShortsQualityModal(anchorBtn) {
    document.getElementById(MODAL_ID)?.remove();

    const overlay = document.createElement("div");
    overlay.id = MODAL_ID;
    overlay.setAttribute("dir", "rtl");

    overlay.innerHTML = `
      <div class="ytdl-modal-card" role="dialog" aria-modal="true" aria-label="اختر جودة التحميل">
        <div class="ytdl-modal-header">
          <div class="ytdl-modal-title-wrap">
            <span class="ytdl-brand-icon">${DOWNLOAD_SVG}</span>
            <div>
              <div class="ytdl-modal-title">YTDownloader</div>
              <div class="ytdl-modal-subtitle">اختر الجودة للبدء بالتحميل</div>
            </div>
          </div>
          <button type="button" class="ytdl-modal-close" aria-label="إغلاق">${CLOSE_SVG}</button>
        </div>
        <div class="ytdl-modal-grid"></div>
      </div>
    `;

    const grid = overlay.querySelector(".ytdl-modal-grid");
    QUALITIES.forEach((q) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `ytdl-modal-option${q.value === state.defaultQuality ? " is-default" : ""}`;
      btn.innerHTML = `
        <span class="ytdl-modal-q">${q.label}</span>
        <span class="ytdl-opt-badge">${q.badge}</span>
      `;
      btn.addEventListener("click", () => {
        overlay.remove();
        triggerDownload(q, anchorBtn);
      });
      grid.appendChild(btn);
    });

    overlay.querySelector(".ytdl-modal-close").addEventListener("click", () => overlay.remove());
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) overlay.remove();
    });

    document.body.appendChild(overlay);
  }

  function injectShortsButton() {
    if (!state.enabled || !isShortsPage()) return;

    const actionContainers = document.querySelectorAll(
      [
        "ytd-reel-video-renderer #actions",
        "ytd-reel-player-overlay-renderer #actions",
        "ytd-shorts #actions",
        "ytd-reel-video-renderer reel-action-bar-view-model",
        "ytd-reel-player-overlay-renderer reel-action-bar-view-model"
      ].join(", ")
    );

    actionContainers.forEach((actionsEl) => {
      if (actionsEl.querySelector(`.${SHORTS_BTN_CLASS}`)) return;

      const wrap = document.createElement("div");
      wrap.className = SHORTS_BTN_CLASS;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ytdl-shorts-btn";
      btn.title = "تحميل الفيديو - YTDownloader";
      btn.setAttribute("aria-label", "تحميل الفيديو");
      btn.innerHTML = DOWNLOAD_SVG;

      const label = document.createElement("span");
      label.className = "ytdl-shorts-label";
      label.textContent = "تحميل";

      ["mousedown", "pointerdown", "dblclick"].forEach((evt) => {
        wrap.addEventListener(evt, (e) => e.stopPropagation());
      });

      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openShortsQualityModal(btn);
      });

      wrap.appendChild(btn);
      wrap.appendChild(label);

      const likeBtn = actionsEl.querySelector(
        "#like-button, like-button-view-model, ytd-toggle-button-renderer"
      );
      if (likeBtn) {
        if (getComputedStyle(likeBtn).position === "static") {
          likeBtn.style.position = "relative";
        }
        likeBtn.style.overflow = "visible";
        likeBtn.appendChild(wrap);
      } else {
        actionsEl.prepend(wrap);
      }
    });
  }

  function runInjection() {
    if (!state.enabled) {
      removeAllInjected();
      return;
    }

    if (isWatchPage()) {
      injectWatchBar();
    } else {
      document.getElementById(BAR_ID)?.remove();
    }

    if (isShortsPage()) {
      injectShortsButton();
    }
  }

  function scheduleInjection() {
    clearTimeout(injectTimer);
    injectTimer = setTimeout(runInjection, 180);
  }

  async function init() {
    const stored = await chrome.storage.local.get(["enabled", "defaultQuality"]);
    state.enabled = stored.enabled !== undefined ? Boolean(stored.enabled) : true;
    state.defaultQuality = stored.defaultQuality || "1080";

    runInjection();

    window.addEventListener("yt-navigate-finish", () => {
      document.getElementById(BAR_ID)?.remove();
      document.getElementById(MODAL_ID)?.remove();
      scheduleInjection();
    });

    observer = new MutationObserver(() => {
      if (state.enabled) scheduleInjection();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.enabled) {
        state.enabled = Boolean(changes.enabled.newValue);
      }
      if (changes.defaultQuality) {
        state.defaultQuality = changes.defaultQuality.newValue || "1080";
      }
      runInjection();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
