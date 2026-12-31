document.addEventListener("DOMContentLoaded", async () => {
  const enabledToggle = document.getElementById("enabledToggle");
  const defaultQuality = document.getElementById("defaultQuality");
  const downloadMode = document.getElementById("downloadMode");
  const customApiWrap = document.getElementById("customApiWrap");
  const customApiUrl = document.getElementById("customApiUrl");
  const localServerHint = document.getElementById("localServerHint");
  const serverStatus = document.getElementById("serverStatus");
  const serverStatusText = document.getElementById("serverStatusText");

  const stored = await chrome.storage.local.get([
    "enabled",
    "defaultQuality",
    "downloadMode",
    "customApiUrl"
  ]);

  enabledToggle.checked = stored.enabled !== undefined ? Boolean(stored.enabled) : true;
  defaultQuality.value = stored.defaultQuality || "1080";
  downloadMode.value = stored.downloadMode || "local";
  customApiUrl.value = stored.customApiUrl || "";

  function syncModeUI() {
    const isCustom = downloadMode.value === "custom";
    customApiWrap.classList.toggle("hidden", !isCustom);
    localServerHint.classList.toggle("hidden", isCustom);
    serverStatus.classList.toggle("hidden", isCustom);
  }

  async function refreshServerStatus() {
    if (downloadMode.value !== "local") return;
    serverStatus.className = "status-pill status-checking";
    serverStatusText.textContent = "جاري الفحص...";
    try {
      const res = await chrome.runtime.sendMessage({ action: "CHECK_SERVER" });
      if (res?.online) {
        serverStatus.className = "status-pill status-online";
        serverStatusText.textContent = res.ytDlp ? "متصل (yt-dlp)" : "متصل";
      } else {
        serverStatus.className = "status-pill status-offline";
        serverStatusText.textContent = "غير متصل";
      }
    } catch {
      serverStatus.className = "status-pill status-offline";
      serverStatusText.textContent = "غير متصل";
    }
  }

  syncModeUI();
  refreshServerStatus();

  enabledToggle.addEventListener("change", () => {
    chrome.storage.local.set({ enabled: enabledToggle.checked });
  });

  defaultQuality.addEventListener("change", () => {
    chrome.storage.local.set({ defaultQuality: defaultQuality.value });
  });

  downloadMode.addEventListener("change", () => {
    chrome.storage.local.set({ downloadMode: downloadMode.value });
    syncModeUI();
    refreshServerStatus();
  });

  customApiUrl.addEventListener("input", () => {
    chrome.storage.local.set({ customApiUrl: customApiUrl.value.trim() });
  });
});
