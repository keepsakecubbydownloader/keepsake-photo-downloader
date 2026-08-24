/**
 * Shared helpers for nursery photo archiver platform adapters.
 */

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeName(name) {
  const cleaned = String(name || "")
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .replace(/[. ]+$/, "");
  return cleaned || "Photos";
}

function monthFolder(dateStr) {
  return /^\d{4}-\d{2}/.test(dateStr) ? dateStr.slice(0, 7) : "undated";
}

function buildFilename(rootFolder, childName, dateStr, mediaId, ext) {
  const path = `${rootFolder}/${sanitizeName(childName)}/${monthFolder(dateStr)}/`;
  const datePrefix = dateStr ? `${dateStr}_` : "";
  return `${path}${datePrefix}${mediaId}.${ext}`;
}

function parseIsoDate(raw) {
  if (!raw) {
    return "";
  }
  const isoMatch = String(raw).match(/(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) {
    return isoMatch[1];
  }
  const parsed = Date.parse(String(raw));
  if (Number.isNaN(parsed)) {
    return "";
  }
  const d = new Date(parsed);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function parseDateFromFields(sources, fields) {
  for (const src of sources) {
    if (!src) {
      continue;
    }
    for (const field of fields) {
      const date = parseIsoDate(src[field]);
      if (date) {
        return date;
      }
    }
  }
  return "";
}

function withinDateRange(dateStr, from, to) {
  if (!from && !to) {
    return true;
  }
  if (!dateStr) {
    return true;
  }
  if (from && dateStr < from) {
    return false;
  }
  if (to && dateStr > to) {
    return false;
  }
  return true;
}

function extensionFromUrl(url, fallback) {
  const match = String(url).split("?")[0].match(/\.([a-z0-9]{2,5})$/i);
  return match ? match[1].toLowerCase() : fallback;
}

async function downloadOne(url, filename) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: "download", url, filename }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (response?.success) {
        resolve();
      } else {
        reject(new Error(response?.error || "Download failed"));
      }
    });
  });
}

function createRunState(storageKey) {
  return {
    totalFound: 0,
    succeeded: 0,
    failed: 0,
    skippedByDate: 0,
    skippedExisting: 0,
    done: 0,
    status: "Starting…",
    seen: new Set(),
    alreadyDownloaded: {},
    storageKey,
  };
}

async function loadDownloadState(state) {
  const store = await chrome.storage.local.get(state.storageKey);
  state.alreadyDownloaded = store[state.storageKey] || {};
}

async function markDownloaded(state, mediaKey) {
  state.alreadyDownloaded[mediaKey] = true;
  await chrome.storage.local.set({
    [state.storageKey]: state.alreadyDownloaded,
  });
}

async function processMediaItem({
  state,
  mediaKey,
  media,
  childName,
  rootFolder,
  options,
}) {
  if (state.seen.has(mediaKey)) {
    return;
  }
  state.seen.add(mediaKey);
  state.totalFound += 1;

  if (!withinDateRange(media.date, options.dateFrom, options.dateTo)) {
    state.skippedByDate += 1;
    return;
  }

  if (options.skipDownloaded && state.alreadyDownloaded[mediaKey]) {
    state.skippedExisting += 1;
    return;
  }

  const filename = buildFilename(
    rootFolder,
    childName,
    media.date,
    media.id,
    media.ext
  );

  state.status = `Downloading ${childName} — ${state.succeeded + 1} saved…`;
  options.onProgress({ ...state, seen: undefined });

  try {
    await downloadOne(media.url, filename);
    state.succeeded += 1;
    await markDownloaded(state, mediaKey);
  } catch (error) {
    console.warn("Download failed:", media.id, error);
    state.failed += 1;
  }

  state.done += 1;
  options.onProgress({ ...state, seen: undefined });
  await sleep(options.delayMs ?? 350);
}

if (typeof globalThis !== "undefined") {
  globalThis.ArchiverShared = {
    sleep,
    sanitizeName,
    monthFolder,
    buildFilename,
    parseIsoDate,
    parseDateFromFields,
    withinDateRange,
    extensionFromUrl,
    downloadOne,
    createRunState,
    loadDownloadState,
    markDownloaded,
    processMediaItem,
  };
}
