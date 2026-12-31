/** Episodi di un podcast, da feed RSS o da canale YouTube, come "brani" dell'app. */
import { fromRssEpisode, fromYtEpisode } from "../library/tracks.js";

/**
 * @param {object} app
 * @param {object} pod  {id, kind: "rss"|"yt", feedUrl?, channelId?, title, art}
 * @param {{fresh?: boolean}} [o]
 * @returns {Promise<{info: object, episodes: object[], more: (() => Promise<object[]>)|null}>}
 */
export async function loadEpisodes(app, pod, { fresh = false } = {}) {
  if (pod.kind === "rss") {
    const f = await app.pods.feed(pod.feedUrl, { fresh });
    // Copertina: quella di Apple (600 px) se c'è; quelle dei feed arrivano anche a 3000 px.
    const info = { ...pod, title: f.title || pod.title, author: f.author || pod.author, art: pod.art || f.art, description: f.description };
    return { info, episodes: f.episodes.map((e) => fromRssEpisode(e, info)), more: null };
  }
  // Canale YouTube: la scheda "Video" (senza Shorts, con durata) è l'elenco; il feed pubblico
  // dà le date esatte degli ultimi 15 video.
  const [feedR, pageR] = await Promise.allSettled([app.yt.channelFeed(pod.channelId), app.yt.channelVideos(pod.channelId)]);
  if (feedR.status === "rejected" && pageR.status === "rejected") throw pageR.reason;
  const feed = feedR.status === "fulfilled" ? feedR.value : { title: "", entries: [] };
  const dates = new Map(feed.entries.map((e) => [e.videoId, e.published]));
  const info = { ...pod, title: pod.title || feed.title, description: pod.description || "" };
  const withDate = (v) => ({ ...v, published: dates.get(v.videoId) || relativeDateIt(v.meta) });
  let token = null;
  let episodes;
  if (pageR.status === "fulfilled" && pageR.value.items.length) {
    episodes = pageR.value.items.map((v) => fromYtEpisode(withDate(v), info));
    token = pageR.value.continuation;
  } else {
    episodes = feed.entries.filter((e) => !e.short).map((e) => fromYtEpisode(e, info));
  }
  const more = token
    ? async () => {
        if (!token) return [];
        const page = await app.yt.channelVideos(pod.channelId, token);
        token = page.continuation;
        return page.items.map((v) => fromYtEpisode(withDate(v), info));
      }
    : null;
  return { info, episodes, more };
}

/** Data approssimata da "3 giorni fa", "1 settimana fa", "2 mesi fa"... (testi di YouTube in italiano). */
export function relativeDateIt(text, now = Date.now()) {
  const m = String(text || "").match(/(\d+)\s+(second|minut|or|giorn|settiman|mes|ann)\w*\s+fa/i);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = { second: 1e3, minut: 6e4, or: 36e5, giorn: 864e5, settiman: 6048e5, mes: 2592e6, ann: 31536e6 }[m[2].toLowerCase()];
  return new Date(now - n * unit).toISOString();
}

/** Ultimi episodi di tutti i podcast attivati (al massimo 3 feed alla volta). */
export async function latestEpisodes(app, pods, { days = 21, limit = 40 } = {}) {
  const since = Date.now() - days * 86400000;
  const out = [];
  const queue = [...pods];
  const worker = async () => {
    while (queue.length) {
      const pod = queue.shift();
      try {
        const { episodes } = await loadEpisodes(app, pod);
        out.push(...episodes.filter((e) => e.published && Date.parse(e.published) >= since).slice(0, 5));
      } catch (e) {
        console.warn("[podcast] feed non disponibile", pod.title, e);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return out.sort((a, b) => (b.published || "").localeCompare(a.published || "")).slice(0, limit);
}
