/**
 * Kidizz photo/video scraper.
 * Uses same-origin session cookies on *.kidizz.com.
 */

const KZ_API = `${location.origin}/api/apizz`;
const KZ_ROOT = "Kidizz Photos";
const KZ_STORAGE_KEY = "kidizzDownloaded";

const {
  sleep,
  parseDateFromFields,
  extensionFromUrl,
  createRunState,
  loadDownloadState,
  processMediaItem,
} = globalThis.ArchiverShared;

function kzFetch(path, options) {
  return fetch(`${KZ_API}${path}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
    ...options,
  });
}

function kzChildName(child) {
  if (!child) {
    return "Photos";
  }
  const first = child.firstName || child.firstname || child.first_name;
  const last = child.lastName || child.lastname || child.last_name;
  const combined = [first, last].filter(Boolean).join(" ");
  return combined || child.name || child.fullName || child.full_name || "Photos";
}

function kzFullResUrl(url) {
  if (!url || typeof url !== "string") {
    return null;
  }
  return url.replace(/(^|\/)nc\d+_/, "$1");
}

function kzMediaList(item) {
  if (!item) {
    return [];
  }
  const direct = item.attachments || item.medias;
  if (Array.isArray(direct) && direct.length) {
    return direct;
  }
  const nested =
    item.post?.images ||
    item.news?.post?.images ||
    item.images ||
    item.photos;
  return Array.isArray(nested) ? nested : [];
}

function kzItemDate(item) {
  return parseDateFromFields(
    [item, item?.post, item?.news, item?.news?.post],
    [
      "publishedAt",
      "createdAt",
      "date",
      "datetime",
      "published_at",
      "created_at",
      "createdDate",
      "created",
    ]
  );
}

function kzResolveMedia(att, item, fallbackName) {
  if (!att) {
    return null;
  }

  const direct =
    att.id == null
      ? kzFullResUrl(att.url || att.originalUrl || att.src || att.downloadUrl)
      : null;

  if (att.id == null && !direct) {
    return null;
  }

  const type = String(att.attachmentType || "").toUpperCase();
  if (type && type !== "IMAGE" && type !== "VIDEO") {
    return null;
  }

  const isVideo = type === "VIDEO" || /video/i.test(att.mimeType || "");
  let ext = "";

  if (att.filename) {
    const match = String(att.filename).match(/\.([a-z0-9]{2,4})$/i);
    if (match) {
      ext = match[1].toLowerCase();
    }
  }

  if (!ext && att.mimeType) {
    const sub = (String(att.mimeType).split("/")[1] || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    if (sub === "jpeg") {
      ext = "jpg";
    } else if (sub === "quicktime") {
      ext = "mov";
    } else if (/^[a-z0-9]{2,4}$/.test(sub)) {
      ext = sub;
    }
  }

  if (!ext && direct) {
    ext = extensionFromUrl(direct, isVideo ? "mp4" : "jpg");
  }

  if (!ext) {
    ext = isVideo ? "mp4" : "jpg";
  }

  const id =
    att.id != null
      ? String(att.id)
      : String(direct.split("/").pop() || "")
          .replace(/\.[a-z0-9]+$/i, "") || direct;

  return {
    id,
    url:
      att.id != null
        ? `${KZ_API}/media-attachment/download/${encodeURIComponent(att.id)}`
        : direct,
    ext,
    date: kzItemDate(item),
    childName: item?.childName || fallbackName,
  };
}

async function kzGetChildren(attempt = 0) {
  try {
    const resp = await kzFetch("/scope/user/me");
    if (!resp.ok) {
      if (resp.status >= 500 && attempt < 1) {
        await sleep(1500);
        return kzGetChildren(attempt + 1);
      }
      return resp.status === 401 || resp.status === 403 ? null : [];
    }

    const data = await resp.json();
    const kids =
      (Array.isArray(data) && data) ||
      data.children ||
      data.kids ||
      data.data?.children ||
      data.data?.kids ||
      data.user?.children ||
      [];

    return Array.isArray(kids) ? kids : [];
  } catch {
    if (attempt < 1) {
      await sleep(1500);
      return kzGetChildren(attempt + 1);
    }
    return [];
  }
}

async function kzStreamChild(child, options, state) {
  const childId = child?.id ?? child?.childId;
  if (childId == null) {
    return;
  }

  const fallbackName = kzChildName(child);
  let token = "";
  let guard = 0;
  const maxPages = 1000;

  while (guard++ < maxPages) {
    if (options.cancelled()) {
      return;
    }

    const qs =
      `childIds[]=${encodeURIComponent(childId)}` +
      "&pageSize=100&publishedStatus=PublishedAndOwnerDelayed" +
      (token ? `&paginationToken=${encodeURIComponent(token)}` : "");

    const resp = await fetch(`${KZ_API}/v2/news/feed/feed?${qs}`, {
      credentials: "include",
      headers: { Accept: "application/json" },
    });

    if (resp.status === 401 || resp.status === 403 || /\/log_?in|\/sign_?in/.test(resp.url || "")) {
      throw new Error("signin");
    }

    if (!resp.ok) {
      throw new Error(`Kidizz feed API returned ${resp.status}`);
    }

    const data = await resp.json();
    const items = data.items || data.data?.items || [];

    if (!Array.isArray(items)) {
      return;
    }

    for (const item of items) {
      if (options.cancelled()) {
        return;
      }

      for (const att of kzMediaList(item)) {
        if (options.cancelled()) {
          return;
        }

        const media = kzResolveMedia(att, item, fallbackName);
        if (!media) {
          continue;
        }

        await processMediaItem({
          state,
          mediaKey: `${childId}:${media.id}`,
          media,
          childName: media.childName || fallbackName,
          rootFolder: KZ_ROOT,
          options,
        });
      }
    }

    const next = data.nextToken || data.data?.nextToken;
    if (!next || next === token) {
      return;
    }
    token = next;
    await sleep(300);
  }
}

async function runKidizzDownload(options) {
  const state = createRunState(KZ_STORAGE_KEY);
  await loadDownloadState(state);
  options.onProgress({ ...state, seen: undefined });

  let children = await kzGetChildren();
  if (children === null) {
    throw new Error("Not signed in. Open Kidizz and log in first.");
  }

  if (!children.length) {
    await sleep(2000);
    children = await kzGetChildren();
  }

  if (!children.length) {
    throw new Error("No children found on your Kidizz account.");
  }

  state.status = `Found ${children.length} child profile(s). Scanning feed…`;
  options.onProgress({ ...state, seen: undefined });

  for (const child of children) {
    if (options.cancelled()) {
      break;
    }
    state.status = `Scanning ${kzChildName(child)}…`;
    options.onProgress({ ...state, seen: undefined });
    await kzStreamChild(child, options, state);
  }

  return state;
}

if (typeof globalThis !== "undefined") {
  globalThis.KidizzDownloader = { runKidizzDownload };
}
