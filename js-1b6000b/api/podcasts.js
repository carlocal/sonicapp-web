/**
 * Podcast: ricerca nell'elenco di Apple Podcasts (iTunes Search, gratuito e senza chiave) e
 * lettura dei feed RSS, da cui arrivano gli episodi e il file audio originale.
 * I feed non permettono la lettura dal browser: passano dall'app Android (core/net.js).
 * I podcast su YouTube (canali) usano invece api/youtube.js.
 */
import { http } from "../core/net.js";
import { HOUR, DAY } from "../core/kv.js";
import { hashString, parseDuration } from "../core/text.js";
import { t } from "../core/i18n.js";

export class PodcastClient {
  /** @param {import("../core/kv.js").KvCache} cache */
  constructor(cache) {
    this.cache = cache;
  }

  /** Podcast per nome → [{id, kind:"rss", title, author, art, feedUrl, genre}] */
  async search(term, country = "IT") {
    const qs = new URLSearchParams({ media: "podcast", entity: "podcast", term, limit: "25", country });
    const r = await this.cache.wrap(`itunes:${country}:${term.toLowerCase()}`, DAY, () => http(`https://itunes.apple.com/search?${qs}`));
    return (r.results || [])
      .filter((x) => x.feedUrl)
      .map((x) => ({
        id: rssId(x.feedUrl),
        kind: "rss",
        title: x.collectionName,
        author: x.artistName,
        art: x.artworkUrl600 || x.artworkUrl100,
        feedUrl: x.feedUrl,
        genre: x.primaryGenreName || "",
      }));
  }

  /** Feed RSS letto e interpretato (cache di un'ora, `fresh` per forzare). */
  async feed(feedUrl, { fresh = false } = {}) {
    const key = `rss:${feedUrl}`;
    if (fresh) await this.cache.delete(key);
    return this.cache.wrap(key, HOUR, async () => {
      const xml = await http(feedUrl, { corsFree: true, as: "text", timeout: 25000, retries: 1 });
      return parseFeed(xml, feedUrl);
    });
  }
}

/** Versione ridotta di una copertina, quando il server accetta la dimensione nell'indirizzo. */
export function smallArt(url, size = 600) {
  if (!url) return url;
  return url.replace(/([?&]max-w=)\d+/, `$1${size}`).replace(/([?&]max-h=)\d+/, `$1${size}`);
}

/** Id stabile di un podcast RSS dal suo indirizzo. */
export const rssId = (feedUrl) => "rss:" + hashString(String(feedUrl).replace(/^https?:\/\//, "").replace(/\/$/, ""));

/**
 * Feed RSS di un podcast → {title, author, art, description, episodes:[{guid,title,audioUrl,published,duration,description,image}]}
 * @param {string} xml
 * @param {string} feedUrl
 */
export function parseFeed(xml, feedUrl = "") {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error(t("Invalid feed"));
  const ch = doc.getElementsByTagName("channel")[0];
  if (!ch) throw new Error(t("Feed has no channel"));
  const NS_IT = "http://www.itunes.com/dtds/podcast-1.0.dtd";
  const NS_CONTENT = "http://purl.org/rss/1.0/modules/content/";
  const child = (el, name) => [...el.children].find((c) => c.localName === name && !c.namespaceURI?.includes("itunes"));
  const itunes = (el, name) => [...el.children].find((c) => c.localName === name && c.namespaceURI === NS_IT);
  const text = (el) => (el ? el.textContent.trim() : "");

  const chImage = itunes(ch, "image")?.getAttribute("href") || text(child(ch, "image")?.querySelector("url"));
  const episodes = [];
  for (const it of ch.getElementsByTagName("item")) {
    const enc = child(it, "enclosure");
    const audioUrl = enc?.getAttribute("url");
    if (!audioUrl) continue;
    const pub = text(child(it, "pubDate"));
    const desc =
      text([...it.children].find((c) => c.localName === "encoded" && c.namespaceURI === NS_CONTENT)) ||
      text(child(it, "description")) ||
      text(itunes(it, "summary"));
    episodes.push({
      guid: text(child(it, "guid")) || audioUrl,
      title: text(child(it, "title")),
      audioUrl,
      published: pub ? new Date(pub).toISOString() : null,
      duration: parseDuration(text(itunes(it, "duration"))) || null,
      description: stripHtml(desc).slice(0, 2000),
      image: smallArt(itunes(it, "image")?.getAttribute("href") || null, 300),
    });
  }
  episodes.sort((a, b) => (b.published || "").localeCompare(a.published || ""));
  return {
    id: rssId(feedUrl),
    title: text(child(ch, "title")),
    author: text(itunes(ch, "author")) || text(child(ch, "managingEditor")),
    art: smallArt(chImage) || null,
    description: stripHtml(text(child(ch, "description")) || text(itunes(ch, "summary"))).slice(0, 1500),
    feedUrl,
    episodes,
  };
}

/** Testo semplice da un frammento HTML (senza eseguire nulla). */
export function stripHtml(html) {
  if (!html || !/[<&]/.test(html)) return html || "";
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  doc.querySelectorAll("br, p, li").forEach((el) => el.append("\n"));
  return (doc.body.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
}
