# Keepsake: Photo Downloader for Daycare Apps

Chrome extension to bulk-download your own child's photos and videos from **Lillio** (formerly HiMama), **Kidizz**, or **Bitcare**, organized by date. Not affiliated with or endorsed by any nursery platform.

## Supported apps

| Platform | Site |
|---|---|
| Lillio / HiMama | `app.lillio.com`, `*.himama.com` |
| Kidizz | `*.kidizz.com` |
| Bitcare | `app.bitcare.com` |

## Features

- **Automatic scanning** — finds all children on your account and paginates through each app's photo API. No clicking through tabs or pages.
- **Dated filenames & folders** — saves to `Downloads/[Platform] Photos/Child Name/2024-03/2024-03-15_12345.jpg`
- **Date filtering** — optional from/to range in the popup
- **Full-resolution downloads** — each platform adapter prefers full-size media over thumbnails, using whatever signal that platform's API exposes (URL pattern + byte-size checks on Lillio; dedicated full-res fields or download-by-ID endpoints on Kidizz and Bitcare)
- **Resume-friendly** — optionally skips files you've already downloaded

## Install (unpacked)

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select this folder:  
   `/Users/geannaflavetta/Documents/keepsake-photo-downloader`

## Use

1. Sign in to your nursery app (Lillio, Kidizz, or Bitcare)
2. Click the extension icon in the toolbar
3. Optionally set a date range
4. Click **Download all**

Photos save to your **Downloads** folder under `[Platform] Photos/`.

## How it works

The extension uses each app's same-origin APIs while you're logged in:

- **Lillio:** `GET /accounts`, `GET /accounts/{id}/journal_api?page=N`
- **Kidizz:** `GET /api/apizz/scope/user/me`, `GET /api/apizz/v2/news/feed/feed?...`
- **Bitcare:** `GET /spa/portals`, `GET /contacts/{id}/photos?date_before=...`

It runs entirely in your browser. Nothing is sent to third-party servers.

## Tips

- Keep the nursery app tab open while downloading
- For a one-time full backup, leave dates blank and uncheck "Skip already downloaded" only on the first run
- If downloads fail partway, run again — already-saved files are skipped by default

## Uninstall

Remove the extension from `chrome://extensions` when you're done. Your downloaded files stay in Downloads.
