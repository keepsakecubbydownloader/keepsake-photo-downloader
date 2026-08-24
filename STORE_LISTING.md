# Chrome Web Store listing text

Paste these into the Developer Dashboard fields. Replace the `[FILL IN]` markers before submitting.

## Extension name
Keepsake: Photo Downloader for Daycare Apps

## Short description (132 char max)
Bulk-download your own child's photos & videos from Lillio, Kidizz, or Bitcare, organized by date. Not affiliated with any of them.

## Detailed description

Keepsake: Photo Downloader for Daycare Apps saves your child's photos and videos from your Lillio (formerly HiMama), Kidizz, or Bitcare account to your computer, all at once, sorted into folders by child and month.

**What it does**
- Signs in as you already are — uses your existing, logged-in session on whichever platform your child's daycare uses. The extension never asks for or sees your password.
- Finds every child on your account and works through their photo/video history automatically.
- Saves full-resolution originals (not thumbnails) to `Downloads/[Platform] Photos/[Child Name]/[Year-Month]/`.
- Optional date range filter, so you can grab just one term or season.
- Skips files you've already downloaded on a re-run, so it's safe to use more than once.
- Downloads one file at a time — no aggressive parallel requests to your daycare's servers.

**Supported platforms**
- Lillio (formerly HiMama) — app.lillio.com, *.himama.com
- Kidizz — *.kidizz.com
- Bitcare — app.bitcare.com

**What it doesn't do**
- No account creation, no login of its own — it rides on the session you already have open.
- No data collection. Nothing is sent anywhere. There are no analytics, no tracking, and no external servers involved — everything happens locally in your browser. See the full [privacy policy](PRIVACY_POLICY_URL).
- No ability to access any account other than the one you're already signed into.

**Disclaimer**
This is an independent, unofficial tool built by a parent for other parents. It is not affiliated with, endorsed by, or connected to Lillio, Kidizz, Bitcare, or any nursery platform in any way. Platform names are used here only to describe compatibility.

If this saves you time, you're welcome to [buy me a coffee](https://buymeacoffee.com/keepsakecubby) — completely optional, never required to use the extension.

## Category
Productivity (or Household/Lifestyle if offered in your region)

## Privacy policy URL
`https://keepsakecubbydownloader.github.io/keepsake-photo-downloader/privacy-policy.html`

## Single purpose statement (for the "Privacy practices" tab)
This extension has a single purpose: to let a signed-in Lillio, Kidizz, or Bitcare user download their own child's photos and videos from their account to their local computer.

## Permission justifications (for the "Privacy practices" tab)
- **downloads** — Required to save the user's photos/videos to their Downloads folder.
- **storage** — Required to remember the user's date-range/skip-downloaded settings and which files have already been saved, entirely on-device.
- **scripting** — Required to inject the extension's script into an already-open tab if it wasn't loaded automatically (e.g., right after install/update).
- **Host permission: app.lillio.com, *.himama.com** — Required to read the signed-in user's own photo/video listings from Lillio. No other site is accessed.
- **Host permission: *.kidizz.com** — Required to read the signed-in user's own photo/video listings from Kidizz. No other site is accessed.
- **Host permission: app.bitcare.com** — Required to read the signed-in user's own photo/video listings from Bitcare. No other site is accessed.

## Data disclosure checklist (Chrome Web Store "Privacy practices" form)
- Does this item collect or use personal data? **No**
- Does this item collect or transmit any of the following? Personally identifiable info / Health info / Financial info / Authentication info / Personal comms / Location / Web history / User activity / Website content: **None — leave all unchecked**
- Certify: data usage complies with the Developer Program Policies — **Yes**
