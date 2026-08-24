const dateFrom = document.getElementById("dateFrom");
const dateTo = document.getElementById("dateTo");
const skipDownloaded = document.getElementById("skipDownloaded");
const startBtn = document.getElementById("startBtn");
const cancelBtn = document.getElementById("cancelBtn");
const warning = document.getElementById("warning");
const statusBox = document.getElementById("status");
const statusText = document.getElementById("statusText");
const progressBar = document.getElementById("progressBar");
const stats = document.getElementById("stats");
const statSaved = document.getElementById("statSaved");
const statFound = document.getElementById("statFound");
const statSkippedDate = document.getElementById("statSkippedDate");
const statSkippedExisting = document.getElementById("statSkippedExisting");
const statFailed = document.getElementById("statFailed");
const headerTitle = document.getElementById("headerTitle");
const headerSubtitle = document.getElementById("headerSubtitle");
const footerText = document.getElementById("footerText");

const PLATFORMS = {
  lillio: {
    label: "Lillio",
    pattern:
      /^https?:\/\/(app\.lillio\.com|app\.himama\.com|([a-z0-9-]+\.)?himama\.com)\//,
    scripts: ["lillio-core.js", "content.js"],
    folder: "Lillio Photos",
    signInHint: "Open app.lillio.com (or HiMama) and sign in, then open this popup again.",
    openHint: "Open app.lillio.com first.",
  },
  kidizz: {
    label: "Kidizz",
    pattern: /^https?:\/\/([a-z0-9-]+\.)?kidizz\.com\//,
    scripts: ["archiver-shared.js", "kidizz-core.js", "content.js"],
    folder: "Kidizz Photos",
    signInHint: "Open your Kidizz site and sign in, then open this popup again.",
    openHint: "Open Kidizz first.",
  },
  bitcare: {
    label: "Bitcare",
    pattern: /^https?:\/\/app\.bitcare\.com\//,
    scripts: ["archiver-shared.js", "bitcare-core.js", "content.js"],
    folder: "Bitcare Photos",
    signInHint: "Open app.bitcare.com and sign in, then open this popup again.",
    openHint: "Open app.bitcare.com first.",
  },
};

let running = false;
let activePlatform = null;

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "downloadProgress") {
    updateProgress(message.state);
  }
});

document.addEventListener("DOMContentLoaded", async () => {
  await loadSettings();
  await checkTab();
});

startBtn.addEventListener("click", startDownload);
cancelBtn.addEventListener("click", cancelDownload);

dateFrom.addEventListener("change", saveSettings);
dateTo.addEventListener("change", saveSettings);
skipDownloaded.addEventListener("change", saveSettings);

function settingsKeys(platform) {
  return {
    dateFrom: `${platform}DateFrom`,
    dateTo: `${platform}DateTo`,
    skipDownloaded: `${platform}SkipDownloaded`,
  };
}

function detectPlatform(url) {
  for (const [id, config] of Object.entries(PLATFORMS)) {
    if (config.pattern.test(url)) {
      return id;
    }
  }
  return null;
}

function updatePlatformUi(platform) {
  const config = PLATFORMS[platform];
  headerTitle.textContent = "Keepsake";
  headerSubtitle.textContent =
    "Bulk download your child's photos & videos, organized by date.";
  footerText.textContent = `Sign in to ${config.label} first, then click Download all. The extension scans every child profile automatically.`;
}

async function loadSettings() {
  if (!activePlatform) {
    return;
  }

  const keys = settingsKeys(activePlatform);
  const stored = await chrome.storage.local.get([
    keys.dateFrom,
    keys.dateTo,
    keys.skipDownloaded,
  ]);

  dateFrom.value = stored[keys.dateFrom] || "";
  dateTo.value = stored[keys.dateTo] || "";
  skipDownloaded.checked = stored[keys.skipDownloaded] !== false;
}

async function saveSettings() {
  if (!activePlatform) {
    return;
  }

  const keys = settingsKeys(activePlatform);
  await chrome.storage.local.set({
    [keys.dateFrom]: dateFrom.value,
    [keys.dateTo]: dateTo.value,
    [keys.skipDownloaded]: skipDownloaded.checked,
  });
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function checkTab() {
  const tab = await getActiveTab();
  activePlatform = tab?.url ? detectPlatform(tab.url) : null;

  if (!activePlatform) {
    showWarning(
      "Open Lillio, Kidizz, or Bitcare and sign in, then open this popup again."
    );
    startBtn.disabled = true;
    return;
  }

  updatePlatformUi(activePlatform);
  await loadSettings();

  try {
    const response = await sendTabMessage(tab.id, { type: "ping" });
    if (!response?.ok || response.platform !== activePlatform) {
      throw new Error("Content script not ready");
    }
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: PLATFORMS[activePlatform].scripts,
    });
  }
}

function showWarning(text) {
  warning.textContent = text;
  warning.classList.remove("hidden");
}

function setRunning(isRunning) {
  running = isRunning;
  startBtn.disabled = isRunning;
  cancelBtn.classList.toggle("hidden", !isRunning);
  statusBox.classList.remove("hidden");
  stats.classList.toggle("hidden", !isRunning);
}

function updateProgress(state) {
  if (!state) {
    return;
  }

  statusText.textContent = state.status || "Working…";
  statSaved.textContent = state.succeeded ?? 0;
  statFound.textContent = state.totalFound ?? 0;
  statSkippedDate.textContent = state.skippedByDate ?? 0;
  statSkippedExisting.textContent = state.skippedExisting ?? 0;
  statFailed.textContent = state.failed ?? 0;

  const total = Math.max(state.totalFound || 0, state.done || 0, 1);
  const pct = Math.min(100, Math.round(((state.done || 0) / total) * 100));
  progressBar.style.width = `${pct}%`;
}

async function startDownload() {
  const tab = await getActiveTab();
  const platform = tab?.url ? detectPlatform(tab.url) : null;

  if (!tab?.id || !platform) {
    showWarning("Open a supported nursery app first.");
    return;
  }

  activePlatform = platform;
  updatePlatformUi(platform);

  setRunning(true);
  updateProgress({
    status: "Starting…",
    succeeded: 0,
    totalFound: 0,
    skippedByDate: 0,
    skippedExisting: 0,
    failed: 0,
    done: 0,
  });

  await saveSettings();

  let response;
  try {
    response = await sendTabMessage(tab.id, {
      type: "startDownload",
      options: {
        dateFrom: dateFrom.value,
        dateTo: dateTo.value,
        skipDownloaded: skipDownloaded.checked,
      },
    });
  } catch (error) {
    response = { ok: false, error: String(error.message || error) };
  }

  setRunning(false);

  if (!response?.ok) {
    statusText.textContent = response?.error || "Download failed.";
    progressBar.style.width = "0%";
    return;
  }

  updateProgress(response.result);
  statusText.textContent = buildSummary(response.result, platform);
  progressBar.style.width = "100%";
}

async function cancelDownload() {
  const tab = await getActiveTab();
  if (!tab?.id) {
    return;
  }
  await sendTabMessage(tab.id, { type: "cancelDownload" });
  statusText.textContent = "Cancelling…";
}

function buildSummary(state, platform) {
  const folder =
    state?.downloadFolder || PLATFORMS[platform]?.folder || "Downloads";

  if (!state) {
    return "Done.";
  }
  if (state.failed > 0) {
    return `Finished with ${state.succeeded} saved and ${state.failed} failed. Try again to retry failures.`;
  }
  if (state.succeeded === 0 && state.skippedExisting > 0) {
    return "Everything matching your filters was already downloaded.";
  }
  if (state.succeeded === 0 && state.skippedByDate > 0) {
    return "No photos in the selected date range.";
  }
  return `All done — ${state.succeeded} file(s) saved to Downloads/${folder}/`;
}

function sendTabMessage(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(response);
    });
  });
}
