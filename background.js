const filenameByUrl = new Map();

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  let filename;
  try {
    filename =
      filenameByUrl.get(item.url) ||
      filenameByUrl.get(item.finalUrl);
    filenameByUrl.delete(item.url);
    filenameByUrl.delete(item.finalUrl);
  } catch {
    filename = null;
  }

  if (filename) {
    suggest({ filename, conflictAction: "uniquify" });
  } else {
    suggest();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "download") {
    return false;
  }

  const url = String(message.url || "").trim();
  const filename = String(message.filename || "keepsake-photo.jpg");

  if (!url) {
    sendResponse({ success: false, error: "Missing URL" });
    return false;
  }

  filenameByUrl.set(url, filename);

  chrome.downloads.download(
    { url, conflictAction: "uniquify", saveAs: false },
    (downloadId) => {
      if (chrome.runtime.lastError) {
        filenameByUrl.delete(url);
        sendResponse({
          success: false,
          error: chrome.runtime.lastError.message || "Download failed",
        });
        return;
      }

      if (downloadId === undefined) {
        sendResponse({ success: false, error: "No download ID returned" });
        return;
      }

      waitForDownload(downloadId)
        .then((result) => sendResponse(result))
        .catch((error) =>
          sendResponse({ success: false, error: String(error.message || error) })
        );
    }
  );

  return true;
});

function waitForDownload(downloadId) {
  return new Promise((resolve) => {
    let polls = 0;
    const maxPolls = 600;

    const check = () => {
      chrome.downloads.search({ id: downloadId }, (items) => {
        if (chrome.runtime.lastError || !items?.length) {
          resolve({ success: false, error: "Download not found" });
          return;
        }

        const item = items[0];
        if (item.state === "complete") {
          resolve({ success: true, downloadId });
          return;
        }

        if (item.state === "interrupted") {
          resolve({
            success: false,
            error: item.error || "Download interrupted",
          });
          return;
        }

        polls += 1;
        if (polls >= maxPolls) {
          resolve({ success: false, error: "Download timed out" });
          return;
        }

        setTimeout(check, polls < 10 ? 200 : 500);
      });
    };

    check();
  });
}
