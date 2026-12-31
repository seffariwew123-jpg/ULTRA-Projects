const DEFAULT_SETTINGS = {
  enabled: true,
  defaultQuality: "1080",
  downloadMode: "local",
  localServerUrl: "http://127.0.0.1:9753",
  customApiUrl: ""
};

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  const merged = { ...DEFAULT_SETTINGS, ...existing };
  await chrome.storage.local.set(merged);
});

async function getSettings() {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  return { ...DEFAULT_SETTINGS, ...stored };
}

function sanitizeFilename(name) {
  return (name || "youtube-video")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120) || "youtube-video";
}

async function checkLocalServer(serverUrl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${serverUrl.replace(/\/$/, "")}/api/health`, {
      method: "GET",
      signal: controller.signal
    });
    if (!res.ok) return { online: false };
    const data = await res.json();
    return { online: true, ytDlp: Boolean(data.ytDlp), ffmpeg: Boolean(data.ffmpeg) };
  } catch {
    return { online: false };
  } finally {
    clearTimeout(timer);
  }
}

async function handleLocalDownload(settings, payload) {
  const baseUrl = (settings.localServerUrl || DEFAULT_SETTINGS.localServerUrl).replace(/\/$/, "");
  let response;
  try {
    response = await fetch(`${baseUrl}/api/download`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: payload.url,
        quality: payload.quality,
        format: payload.format || "mp4",
        title: payload.title || ""
      })
    });
  } catch {
    return {
      ok: false,
      code: "SERVER_OFFLINE",
      message: "السيرفر المحلي غير متصل. شغّل server/start.bat ثم أعد المحاولة."
    };
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok || !data.downloadUrl) {
    return {
      ok: false,
      code: "DOWNLOAD_FAILED",
      message: data.error || "تعذر تجهيز التحميل من السيرفر المحلي."
    };
  }

  const ext = payload.format === "audio" ? "mp3" : "mp4";
  const filename = data.filename || `${sanitizeFilename(payload.title)}.${ext}`;

  await chrome.downloads.download({
    url: data.downloadUrl,
    filename,
    saveAs: false
  });

  return { ok: true, filename };
}

async function handleCustomApiDownload(settings, payload) {
  const apiUrl = (settings.customApiUrl || "").trim();
  if (!apiUrl) {
    return {
      ok: false,
      code: "NO_CUSTOM_API",
      message: "يرجى إدخال رابط API في إعدادات الإضافة أو استخدام السيرفر المحلي."
    };
  }

  let response;
  try {
    response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        url: payload.url,
        videoQuality: payload.quality === "audio" ? "1080" : String(payload.quality),
        downloadMode: payload.format === "audio" ? "audio" : "auto",
        audioFormat: "mp3",
        filenameStyle: "pretty"
      })
    });
  } catch {
    return {
      ok: false,
      code: "API_UNREACHABLE",
      message: "تعذر الاتصال برابط الـ API المخصص."
    };
  }

  const data = await response.json().catch(() => ({}));
  const directUrl = data.url || data.downloadUrl;
  if (!response.ok || !directUrl) {
    return {
      ok: false,
      code: "API_ERROR",
      message: data.error?.code || data.error || "لم يُرجع الـ API رابط تحميل صالح."
    };
  }

  const ext = payload.format === "audio" ? "mp3" : "mp4";
  const filename = data.filename || `${sanitizeFilename(payload.title)}.${ext}`;

  await chrome.downloads.download({
    url: directUrl,
    filename,
    saveAs: false
  });

  return { ok: true, filename };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== "object") return false;

  if (message.action === "CHECK_SERVER") {
    getSettings().then(async (settings) => {
      const status = await checkLocalServer(settings.localServerUrl);
      sendResponse(status);
    });
    return true;
  }

  if (message.action === "START_DOWNLOAD") {
    getSettings().then(async (settings) => {
      if (!settings.enabled) {
        sendResponse({ ok: false, message: "الإضافة معطّلة حالياً." });
        return;
      }

      const result =
        settings.downloadMode === "custom"
          ? await handleCustomApiDownload(settings, message.payload)
          : await handleLocalDownload(settings, message.payload);

      sendResponse(result);
    });
    return true;
  }

  return false;
});
