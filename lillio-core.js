/**
 * Lillio journal API scraper.
 * Runs in the page context (same origin) so session cookies apply.
 */

const THUMB_URL_PATTERN =
  /thumb|thumbnail|_thumb|_small|_sm\.|\/small\/|\/preview\/|resize|w=\d{1,3}(?:[&/?]|$)|width=\d{1,3}(?:[&/?]|$)|h=\d{1,3}(?:[&/?]|$)/i;

const MIN_FULL_IMAGE_BYTES = 15_000;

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

function buildFilename(childName, dateStr, mediaId, ext) {
  const path = `Lillio Photos/${sanitizeName(childName)}/${monthFolder(dateStr)}/`;
  const datePrefix = dateStr ? `${dateStr}_` : "";
  return `${path}${datePrefix}${mediaId}.${ext}`;
}

function parseActivityDate(activity, intervalDate) {
  const raw =
    activity?.list_date ||
    activity?.created_at ||
    activity?.date ||
    activity?.taken_at ||
    intervalDate;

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

function extensionFromUrl(url, fallback) {
  const match = String(url).split("?")[0].match(/\.([a-z0-9]{2,5})$/i);
  return match ? match[1].toLowerCase() : fallback;
}

function isThumbnailUrl(url) {
  return THUMB_URL_PATTERN.test(String(url || ""));
}

function collectImageCandidates(image) {
  if (!image || typeof image !== "object") {
    return [];
  }

  const ordered = [
    image.original?.url,
    image.full?.url,
    image.url,
    image.big?.url,
    image.large?.url,
    image.medium?.url,
  ].filter(Boolean);

  const deduped = [];
  const seen = new Set();
  for (const url of ordered) {
    if (!seen.has(url)) {
      seen.add(url);
      deduped.push(url);
    }
  }
  return deduped;
}

async function pickBestImageUrl(candidates) {
  const nonThumb = candidates.filter((url) => !isThumbnailUrl(url));
  const pool = nonThumb.length ? nonThumb : candidates;

  for (const url of pool) {
    try {
      const head = await fetch(url, {
        method: "HEAD",
        credentials: "include",
      });
      if (!head.ok) {
        continue;
      }
      const length = parseInt(head.headers.get("content-length") || "0", 10);
      if (length > 0 && length < MIN_FULL_IMAGE_BYTES) {
        continue;
      }
      return url;
    } catch {
      // HEAD may be blocked; fall back to first non-thumb candidate.
    }
  }

  return pool[0] || null;
}

async function resolveMedia(activity, intervalDate) {
  if (!activity) {
    return null;
  }

  const id = String(activity.activity_file_id || activity.id || "");
  if (!id) {
    return null;
  }

  const date = parseActivityDate(activity, intervalDate);

  if (activity.video?.url) {
    const videoUrl = activity.video.url;
    if (isThumbnailUrl(videoUrl)) {
      return null;
    }
    return {
      id,
      url: videoUrl,
      ext: extensionFromUrl(videoUrl, "mp4"),
      date,
      kind: "video",
    };
  }

  const candidates = collectImageCandidates(activity.image);
  if (!candidates.length) {
    return null;
  }

  const imageUrl = await pickBestImageUrl(candidates);
  if (!imageUrl || isThumbnailUrl(imageUrl)) {
    return null;
  }

  return {
    id,
    url: imageUrl,
    ext: extensionFromUrl(imageUrl, "jpg"),
    date,
    kind: "photo",
  };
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

async function fetchChildren() {
  const resp = await fetch("/accounts", { credentials: "include" });
  if (!resp.ok || /\/log_?in|\/sign_?in/.test(resp.url)) {
    return null;
  }

  const html = await resp.text();
  const looksLikeLogin =
    /type=["']?password/i.test(html) ||
    /action=["']?\/log_?in/i.test(html) ||
    /id=["']?new_user/i.test(html);

  if (looksLikeLogin && !/\/accounts\//.test(html)) {
    return null;
  }

  const doc = new DOMParser().parseFromString(html, "text/html");
  const byId = new Map();

  doc.querySelectorAll('a[href*="/accounts/"]').forEach((anchor) => {
    const match = (anchor.getAttribute("href") || "").match(
      /\/accounts\/(\d+)(?:$|\?|#|\/)/
    );
    if (!match) {
      return;
    }

    const childId = match[1];
    const name = (anchor.textContent || "").trim().replace(/\s+/g, " ");
    if (!byId.has(childId)) {
      byId.set(childId, { id: childId, name: name || `Child ${childId}` });
    } else if (!byId.get(childId).name && name) {
      byId.get(childId).name = name;
    }
  });

  return Array.from(byId.values());
}

async function fetchJournalPage(childId, page, cancelled) {
  if (cancelled()) {
    return null;
  }

  const resp = await fetch(`/accounts/${childId}/journal_api?page=${page}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });

  if (resp.status === 401 || resp.status === 403 || /\/log_?in|\/sign_?in/.test(resp.url)) {
    throw new Error("signin");
  }

  if (!resp.ok) {
    throw new Error(`journal_api returned ${resp.status}`);
  }

  return resp.json();
}

function flattenActivities(data) {
  const intervals = data?.intervals || {};
  const activities = [];

  for (const [intervalDate, entries] of Object.entries(intervals)) {
    if (!Array.isArray(entries)) {
      continue;
    }

    for (const entry of entries) {
      const activity = entry?.activity || entry;
      if (activity && typeof activity === "object") {
        activities.push({ activity, intervalDate });
      }
    }
  }

  return activities;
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

async function streamChild(child, options, state) {
  const seenActivityKeys = new Set();
  let page = 1;
  const maxPages = 1000;

  while (page <= maxPages) {
    if (options.cancelled()) {
      return;
    }

    let data;
    try {
      data = await fetchJournalPage(child.id, page, options.cancelled);
    } catch (error) {
      if (error.message === "signin") {
        throw error;
      }
      throw new Error(`Failed to read journal for ${child.name}: ${error.message}`);
    }

    if (!data) {
      return;
    }

    const entries = flattenActivities(data);
    if (!entries.length) {
      return;
    }

    let newOnPage = 0;

    for (const { activity, intervalDate } of entries) {
      if (options.cancelled()) {
        return;
      }

      const actKey =
        activity.id != null || activity.activity_file_id != null
          ? `a${activity.id ?? ""}|f${activity.activity_file_id ?? ""}`
          : JSON.stringify(activity);

      if (!seenActivityKeys.has(actKey)) {
        seenActivityKeys.add(actKey);
        newOnPage += 1;
      }

      const media = await resolveMedia(activity, intervalDate);
      if (!media) {
        continue;
      }

      const mediaKey = `${child.id}:${media.id}`;
      if (state.seen.has(mediaKey)) {
        continue;
      }
      state.seen.add(mediaKey);
      state.totalFound += 1;

      if (!withinDateRange(media.date, options.dateFrom, options.dateTo)) {
        state.skippedByDate += 1;
        continue;
      }

      if (options.skipDownloaded && state.alreadyDownloaded[mediaKey]) {
        state.skippedExisting += 1;
        continue;
      }

      const filename = buildFilename(child.name, media.date, media.id, media.ext);

      state.status = `Downloading ${child.name} — ${state.succeeded + 1} saved…`;
      options.onProgress({ ...state });

      try {
        await downloadOne(media.url, filename);
        state.succeeded += 1;
        state.alreadyDownloaded[mediaKey] = true;
        await chrome.storage.local.set({
          lillioDownloaded: state.alreadyDownloaded,
        });
      } catch (error) {
        console.warn("Download failed:", media.id, error);
        state.failed += 1;
      }

      state.done += 1;
      options.onProgress({ ...state });
      await sleep(options.delayMs);
    }

    if (newOnPage === 0) {
      return;
    }

    page += 1;
    await sleep(300);
  }
}

async function runLillioDownload(options) {
  const state = {
    totalFound: 0,
    succeeded: 0,
    failed: 0,
    skippedByDate: 0,
    skippedExisting: 0,
    done: 0,
    status: "Finding children…",
    seen: new Set(),
    alreadyDownloaded: {},
  };

  const store = await chrome.storage.local.get("lillioDownloaded");
  state.alreadyDownloaded = store.lillioDownloaded || {};
  options.onProgress({ ...state });

  const children = await fetchChildren();
  if (children === null) {
    throw new Error("Not signed in. Open Lillio and log in first.");
  }
  if (!children.length) {
    throw new Error("No children found on your Lillio account.");
  }

  state.status = `Found ${children.length} child profile(s). Scanning journals…`;
  options.onProgress({ ...state });

  for (const child of children) {
    if (options.cancelled()) {
      break;
    }
    state.status = `Scanning ${child.name}…`;
    options.onProgress({ ...state });
    await streamChild(child, options, state);
  }

  return state;
}

// Export for content script injection context
if (typeof globalThis !== "undefined") {
  globalThis.LillioDownloader = { runLillioDownload };
}
