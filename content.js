let activeRun = null;

const PLATFORM_RUNNERS = {
  lillio: {
    label: "Lillio",
    folder: "Lillio Photos",
    runner: () => globalThis.LillioDownloader?.runLillioDownload,
  },
  kidizz: {
    label: "Kidizz",
    folder: "Kidizz Photos",
    runner: () => globalThis.KidizzDownloader?.runKidizzDownload,
  },
  bitcare: {
    label: "Bitcare",
    folder: "Bitcare Photos",
    runner: () => globalThis.BitcareDownloader?.runBitcareDownload,
  },
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const platform = detectPlatform();

  if (message?.type === "ping") {
    sendResponse({
      ok: Boolean(platform),
      platform,
      label: platform ? PLATFORM_RUNNERS[platform].label : null,
    });
    return false;
  }

  if (message?.type === "getStatus") {
    sendResponse({
      running: Boolean(activeRun),
      state: activeRun?.lastState || null,
      platform: activeRun?.platform || platform,
    });
    return false;
  }

  if (message?.type === "cancelDownload") {
    if (activeRun) {
      activeRun.cancelled = true;
      sendResponse({ ok: true });
    } else {
      sendResponse({ ok: false });
    }
    return false;
  }

  if (message?.type === "startDownload") {
    if (activeRun) {
      sendResponse({ ok: false, error: "A download is already running." });
      return false;
    }

    startDownload(message.options || {})
      .then((result) => sendResponse({ ok: true, result, platform }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: String(error.message || error),
          platform,
        })
      );

    return true;
  }

  return false;
});

function detectPlatform() {
  const host = location.host;

  if (
    host === "app.lillio.com" ||
    host === "app.himama.com" ||
    host.endsWith(".himama.com")
  ) {
    return "lillio";
  }

  if (/(^|\.)kidizz\.com$/.test(host)) {
    return "kidizz";
  }

  if (host === "app.bitcare.com") {
    return "bitcare";
  }

  return null;
}

async function startDownload(options) {
  const platform = detectPlatform();
  if (!platform) {
    throw new Error("Open a supported nursery app and sign in first.");
  }

  const config = PLATFORM_RUNNERS[platform];
  const runDownload = config.runner();
  if (!runDownload) {
    throw new Error(`${config.label} downloader failed to load.`);
  }

  const run = {
    platform,
    cancelled: false,
    lastState: null,
  };
  activeRun = run;

  try {
    const result = await runDownload({
      dateFrom: options.dateFrom || "",
      dateTo: options.dateTo || "",
      skipDownloaded: options.skipDownloaded !== false,
      delayMs: options.delayMs ?? 350,
      cancelled: () => run.cancelled,
      onProgress: (state) => {
        run.lastState = { ...state, seen: undefined, platform };
        chrome.runtime.sendMessage({
          type: "downloadProgress",
          state: run.lastState,
        });
      },
    });

    run.lastState = {
      ...result,
      seen: undefined,
      status: "Complete",
      platform,
      downloadFolder: config.folder,
    };
    chrome.runtime.sendMessage({
      type: "downloadProgress",
      state: run.lastState,
    });

    return run.lastState;
  } finally {
    activeRun = null;
  }
}
