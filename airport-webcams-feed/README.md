# Airport Webcams shared feed

This repository does the YouTube lookups for everyone who uses the Airport Webcams extension, so they don't need their own YouTube key. Every 3 hours a GitHub job:

- finds airport streams that are **live right now** (every 6 hours), and
- reads the **upcoming streams** from the channels in `data/cams.json`,

then saves the results to `feed/youtube.json`, which the extension reads. It uses about 1,800 of YouTube's 10,000 free daily quota units, however many people use the extension.

`data/cams.json` is also the shared camera list: edit it here and every copy of the extension picks up the change within 12 hours.

---

## Setup (about 15 minutes, one time)

### 1. Create the repository
1. Sign in to [github.com](https://github.com) (a free account is fine).
2. Click **+** (top right) → **New repository**.
3. Name it `airport-webcams-feed`, choose **Public**, and leave every "Add …" box unticked. Click **Create repository**.

Public is fine: the feed only holds public YouTube information. Your key is stored separately as a secret and is never visible.

### 2. Upload these files
1. On the new, empty repository page, click **uploading an existing file**.
2. Drag in everything from this folder: `README.md` and the `data`, `scripts` and `feed` folders. Then click **Commit changes**.
3. The `.github` folder is hidden on most computers, so add it by hand:
   - Click **Add file** → **Create new file**.
   - For the name, type exactly `.github/workflows/update-feed.yml` (typing the slashes creates the folders).
   - Open `.github/workflows/update-feed.yml` from this folder in any text editor, copy everything, and paste it in.
   - Click **Commit changes**.

   (On a Mac you can also show hidden files in Finder with Cmd+Shift+. and drag `.github` in.)

### 3. Add your YouTube key as a secret
1. In the repository, go to **Settings** → **Secrets and variables** → **Actions**.
2. Click **New repository secret**.
3. Name: `YOUTUBE_API_KEY` (exactly). Secret: your YouTube Data API key. Click **Add secret**.

Tip: in the Google Cloud console, under **APIs & Services → Credentials**, edit the key and set **API restrictions** to **YouTube Data API v3** only.

### 4. Run it the first time
1. Open the **Actions** tab. If GitHub asks, click **I understand my workflows, go ahead and enable them**.
2. Click **Update YouTube feed** on the left, then **Run workflow** → **Run workflow**.
3. After about a minute it shows a green tick, and `feed/youtube.json` appears in the repository.

From now on it runs by itself every 3 hours, and also right after you edit `data/cams.json`.

### 5. Connect the extension
- In the extension: **Settings → Shared feed**, paste `https://github.com/YOUR-NAME/airport-webcams-feed`, and click **Save & load**.
- To make it the default for everyone who installs your Web Store version, set `DEFAULT_FEED_REPO` in the extension's `config.js` to the same address before uploading.

---

## Day to day

- **Add or fix a camera:** open `data/cams.json` on GitHub, click the pencil icon, edit, and **Commit changes**. Each entry looks like:
  `{"iata": "ORD", "label": "Name", "kind": "youtube", "url": "https://www.youtube.com/@channel/streams", "note": "optional"}`
  `kind` is `youtube` for a YouTube channel or video, or `page` for any other web page. `iata` can also be an ICAO code. YouTube channel links get live badges and appear in the schedule.
- **Check it's working:** the **Actions** tab lists every run. A red cross means a run failed; click it to see why. The usual causes are a wrong or missing `YOUTUBE_API_KEY` secret, or the daily quota running out.
- **If it stops updating:** GitHub pauses scheduled jobs in repositories that have had no activity for 60 days, and emails you first. Re-enable it under **Actions** → **Update YouTube feed** → **Enable workflow**.

## What's in here

| Path | What it is |
| --- | --- |
| `.github/workflows/update-feed.yml` | The schedule: when the job runs |
| `scripts/build-feed.mjs` | The job: does the YouTube lookups and writes the feed |
| `data/cams.json` | The shared camera list |
| `feed/youtube.json` | The feed the extension reads (written by the job) |
| `feed/channels.json` | Cached channel details, so each run uses less quota (written by the job) |
