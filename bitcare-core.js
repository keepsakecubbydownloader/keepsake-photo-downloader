/**
 * Bitcare photo/video scraper.
 * Uses same-origin session cookies on app.bitcare.com.
 */

const BC_ORIGIN = location.origin;
const BC_ROOT = "Bitcare Photos";
const BC_STORAGE_KEY = "bitcareDownloaded";

const {
  sleep,
  parseIsoDate,
  extensionFromUrl,
  createRunState,
  loadDownloadState,
  processMediaItem,
} = globalThis.ArchiverShared;

function bcFetch(path, options) {
  return fetch(`${BC_ORIGIN}${path}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
    ...options,
  });
}

function bcUnwrap(value) {
  return value && typeof value === "object" && "response" in value
    ? value.response
    : value;
}

function bcMediaUrl(raw) {
  if (!raw) {
    return null;
  }
  const value = String(raw);
  if (/^https?:\/\//.test(value)) {
    return value;
  }
  const match = value.match(/\/photos.*/);
  return BC_ORIGIN + (match ? match[0] : value.startsWith("/") ? value : `/${value}`);
}

function bcChildName(child) {
  if (!child) {
    return "Photos";
  }
  const combined = [child.first_name, child.last_name].filter(Boolean).join(" ");
  return child.name || combined || "Photos";
}

async function bcGetChildren() {
  const children = [];
  const pushChild = (id, name) => {
    if (id == null || children.some((child) => String(child.id) === String(id))) {
      return;
    }
    children.push({ id, name: name || `Child ${id}` });
  };

  let signedIn = true;

  try {
    let parentId = null;
    try {
      const portalsResp = await bcFetch("/spa/portals");
      if (portalsResp.status === 401 || portalsResp.status === 403) {
        signedIn = false;
      } else {
        const portals = bcUnwrap(await portalsResp.json());
        parentId =
          portals?.contact_id ||
          portals?.contactId ||
          portals?.contact?.id ||
          null;

        if (!parentId && portals?.account_id) {
          const account = bcUnwrap(
            await (await bcFetch(`/spa/account/${portals.account_id}`)).json()
          );
          parentId = account?.contact_id || account?.id || null;
        }
      }
    } catch {
      // Fall through to URL-based child detection.
    }

    if (parentId) {
      const list = bcUnwrap(
        await (
          await bcFetch(
            `/contacts/${encodeURIComponent(parentId)}/responsible-child-contract-list.json`
          )
        ).json()
      );
      const entries = Array.isArray(list) ? list : list?.children || list?.data || [];

      for (const entry of entries) {
        const child = entry?.child || entry?.contact || entry;
        const id =
          child?.id ||
          child?.contact_id ||
          (child?.contracts && entry?.id) ||
          null;
        const name =
          child?.name ||
          [child?.first_name, child?.last_name].filter(Boolean).join(" ") ||
          null;
        pushChild(id, name);
      }
    }
  } catch {
    // Fall through to URL-based child detection.
  }

  if (!children.length) {
    const match = location.pathname.match(/\/contacts\/([^/?#]+)/);
    if (match) {
      pushChild(match[1], null);
    }
  }

  if (!children.length && !signedIn) {
    return null;
  }

  return children;
}

function bcResolveMedia(item) {
  if (!item || item.id == null) {
    return null;
  }

  const url = bcMediaUrl(item.original || item.medium);
  if (!url) {
    return null;
  }

  const isVideo = /video/i.test(item.type || "");
  let ext = "";

  if (item.filename) {
    const match = String(item.filename).match(/\.([a-z0-9]{2,4})$/i);
    if (match) {
      ext = match[1].toLowerCase();
    }
  }

  if (!ext) {
    ext = extensionFromUrl(url, isVideo ? "mp4" : "jpg");
  }

  return {
    id: String(item.id),
    url,
    ext,
    date: parseIsoDate(item.date),
  };
}

async function bcStreamChild(child, options, state) {
  const childId = child.id;
  let cursor = "";
  let guard = 0;
  const maxPages = 2000;

  while (guard++ < maxPages) {
    if (options.cancelled()) {
      return;
    }

    const qs = cursor ? `?date_before=${encodeURIComponent(cursor)}` : "";
    const resp = await fetch(
      `${BC_ORIGIN}/contacts/${encodeURIComponent(childId)}/photos${qs}`,
      {
        credentials: "include",
        headers: { Accept: "application/json" },
      }
    );

    if (resp.status === 401 || resp.status === 403 || /\/log_?in|\/sign_?in/.test(resp.url || "")) {
      throw new Error("signin");
    }

    if (!resp.ok) {
      throw new Error(`Bitcare photos API returned ${resp.status}`);
    }

    const data = bcUnwrap(await resp.json());
    const items = data?.photos || (Array.isArray(data) ? data : []);

    if (!Array.isArray(items) || items.length === 0) {
      return;
    }

    let oldest = cursor;
    const seenBeforePage = state.seen.size;

    for (const item of items) {
      if (options.cancelled()) {
        return;
      }

      if (item?.date) {
        oldest = item.date;
      }

      const media = bcResolveMedia(item);
      if (!media) {
        continue;
      }

      await processMediaItem({
        state,
        mediaKey: `${childId}:${media.id}`,
        media,
        childName: child.name,
        rootFolder: BC_ROOT,
        options,
      });
    }

    if (data?.more === false) {
      return;
    }

    const newThisPage = state.seen.size - seenBeforePage;
    if (!oldest || (oldest === cursor && newThisPage === 0)) {
      return;
    }

    cursor = oldest;
    await sleep(300);
  }
}

async function runBitcareDownload(options) {
  const state = createRunState(BC_STORAGE_KEY);
  await loadDownloadState(state);
  options.onProgress({ ...state, seen: undefined });

  const children = await bcGetChildren();
  if (children === null) {
    throw new Error("Not signed in. Open Bitcare and log in first.");
  }
  if (!children.length) {
    throw new Error(
      "No children found on your Bitcare account. Open your child's page and try again."
    );
  }

  state.status = `Found ${children.length} child profile(s). Scanning photos…`;
  options.onProgress({ ...state, seen: undefined });

  for (const child of children) {
    if (options.cancelled()) {
      break;
    }
    state.status = `Scanning ${bcChildName(child)}…`;
    options.onProgress({ ...state, seen: undefined });
    await bcStreamChild(child, options, state);
  }

  return state;
}

if (typeof globalThis !== "undefined") {
  globalThis.BitcareDownloader = { runBitcareDownload };
}
