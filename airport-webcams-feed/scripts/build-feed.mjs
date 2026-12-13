// Builds feed/youtube.json for the Airport Webcams extension.
// Runs in GitHub Actions on a schedule (see .github/workflows/update-feed.yml).
// Needs the YOUTUBE_API_KEY secret. Uses about 2,000 of the 10,000 free daily quota units
// in total, however many people use the extension.

import { readFile, writeFile, mkdir } from 'node:fs/promises';

const KEY = process.env.YOUTUBE_API_KEY;
const API = 'https://www.googleapis.com/youtube/v3/';
const FEED = 'feed/youtube.json';
const CHANNELS = 'feed/channels.json';           // channel -> uploads playlist (saves quota)
const DISCOVERY_EVERY = 6 * 3600e3;              // live search: 400 units each run
const DISCOVERY_QUERIES = ['airport live', 'plane spotting live', 'airport live cam runway', 'airport webcam live'];
const now = Date.now();
let used = 0;                                    // quota units spent this run

if (!KEY) { console.error('Missing YOUTUBE_API_KEY secret. See README step 3.'); process.exit(1); }

async function yt(path, params, cost = 1) {
  const r = await fetch(API + path + '?' + new URLSearchParams({ ...params, key: KEY }));
  used += cost;
  if (!r.ok) {
    const body = await r.text();
    throw new Error(`YouTube ${path} ${r.status}: ${body.slice(0, 300)}`);
  }
  return r.json();
}
const readJSON = async (f, fallback) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return fallback; } };
const decode = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// Channel URLs from the camera list: https://www.youtube.com/@handle/... or /channel/UC...
function channelPath(url) {
  try {
    const u = new URL(url);
    if (!u.hostname.endsWith('youtube.com')) return null;
    const m = u.pathname.match(/^\/(@[\w.\-]+|channel\/UC[\w-]+)/);
    return m ? m[1] : null;
  } catch { return null; }
}

// ---------- live discovery: what's live right now ----------
async function discovery() {
  const seen = new Map();
  for (const q of DISCOVERY_QUERIES) {
    const j = await yt('search', { part: 'snippet', type: 'video', eventType: 'live', maxResults: 50, q }, 100);
    for (const it of j.items || []) {
      const vid = it.id && it.id.videoId;
      if (!vid || seen.has(vid)) continue;
      const s = it.snippet || {};
      seen.set(vid, {
        id: `yt-${vid}`, kind: 'discovered', source: 'discovered', videoId: vid,
        label: decode(s.title || 'Live stream'), channel: decode(s.channelTitle || ''),
        url: `https://www.youtube.com/watch?v=${vid}`, embed: `https://www.youtube.com/embed/${vid}?autoplay=1`,
        note: s.channelTitle ? `Found live on YouTube · ${decode(s.channelTitle)}` : 'Found live on YouTube'
      });
    }
  }
  return [...seen.values()];
}

// ---------- schedule: upcoming and live streams from the channels in the camera list ----------
async function upcoming(cams) {
  const channels = new Map();
  for (const c of cams) {
    const p = channelPath(c.url); if (!p) continue;
    if (!channels.has(p)) channels.set(p, { codes: [], label: c.label });
    if (c.iata && !channels.get(p).codes.includes(c.iata)) channels.get(p).codes.push(c.iata);
  }
  const cache = await readJSON(CHANNELS, {});
  for (const p of channels.keys()) {
    if (cache[p] && now - cache[p].ts < 30 * 864e5) continue;
    const params = p.startsWith('@') ? { forHandle: p } : { id: p.slice(8) };
    try {
      const j = await yt('channels', { part: 'snippet,contentDetails', ...params });
      const it = (j.items || [])[0];
      cache[p] = it ? { id: it.id, uploads: it.contentDetails.relatedPlaylists.uploads, title: it.snippet.title, ts: now } : { missing: true, ts: now };
    } catch (e) { console.warn(`channel ${p}: ${e.message}`); }
  }
  await writeFile(CHANNELS, JSON.stringify(cache, null, 1) + '\n');

  const vids = new Map();
  for (const p of channels.keys()) {
    const c = cache[p]; if (!c || !c.uploads) continue;
    try {
      const j = await yt('playlistItems', { part: 'contentDetails', playlistId: c.uploads, maxResults: 10 });
      for (const it of j.items || []) vids.set(it.contentDetails.videoId, p);
    } catch (e) { console.warn(`uploads ${p}: ${e.message}`); }
  }
  const items = [], ids = [...vids.keys()];
  for (let i = 0; i < ids.length; i += 50) {
    const j = await yt('videos', { part: 'snippet,liveStreamingDetails', id: ids.slice(i, i + 50).join(',') });
    for (const v of j.items || []) {
      const kind = v.snippet.liveBroadcastContent;
      if (kind !== 'upcoming' && kind !== 'live') continue;
      const d = v.liveStreamingDetails || {};
      const start = Date.parse(d.scheduledStartTime || d.actualStartTime || '') || null;
      if (kind === 'upcoming' && (!start || start < now - 2 * 3600e3 || start > now + 21 * 864e5)) continue;
      const p = vids.get(v.id), ch = channels.get(p) || { codes: [] };
      items.push({ videoId: v.id, title: decode(v.snippet.title), channel: (cache[p] && cache[p].title) || v.snippet.channelTitle || ch.label,
                   channelPath: p, homeCodes: ch.codes, start, status: kind });
    }
  }
  items.sort((a, b) => (a.status === 'live' ? -1 : 0) - (b.status === 'live' ? -1 : 0) || (a.start || 0) - (b.start || 0));
  return items;
}

// ---------- main ----------
await mkdir('feed', { recursive: true });
const cams = await readJSON('data/cams.json', []);
const prev = await readJSON(FEED, {});
const feed = { version: 1, generated: now, discovery: prev.discovery || null, upcoming: prev.upcoming || null };

const force = process.argv.includes('--force');
if (force || !feed.discovery || now - feed.discovery.ts >= DISCOVERY_EVERY - 10 * 60e3) {
  try { feed.discovery = { ts: now, cams: await discovery() }; console.log(`discovery: ${feed.discovery.cams.length} live streams`); }
  catch (e) { console.error('discovery failed:', e.message); }
} else console.log('discovery: kept previous (runs every 6 hours)');

try { feed.upcoming = { ts: now, items: await upcoming(cams) }; console.log(`schedule: ${feed.upcoming.items.length} upcoming/live streams`); }
catch (e) { console.error('schedule failed:', e.message); }

await writeFile(FEED, JSON.stringify(feed) + '\n');
console.log(`quota used this run: ~${used} units`);
if (!feed.discovery && !feed.upcoming) process.exit(1);
