/**
 * YouTube e YouTube Music, senza chiave: le stesse richieste interne ("InnerTube") che fanno i
 * siti ufficiali. Servono solo per TROVARE i brani (id del video); l'ascolto passa dal lettore
 * ufficiale incorporato (IFrame API).
 *
 * YouTube non permette queste richieste dal browser: passano dall'app Android (o dal server di
 * sviluppo in locale), vedi core/net.js.
 */
import { http, canBypassCors } from "../core/net.js";
import { parseDuration } from "../core/text.js";
import { t, tn, locale } from "../core/i18n.js";

const YTM = "https://music.youtube.com/youtubei/v1/";
const YT = "https://www.youtube.com/youtubei/v1/";
const DESKTOP_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const CTX_MUSIC = { client: { clientName: "WEB_REMIX", clientVersion: "1.20241211.01.00", hl: "it", gl: "IT" } };
const CTX_WEB = { client: { clientName: "WEB", clientVersion: "2.20241212.01.00", hl: "it", gl: "IT" } };
// Filtri di ricerca di YouTube Music ("solo brani", "solo video") e di YouTube ("solo canali").
const PARAMS = {
  songs: "EgWKAQIIAWoMEA4QChADEAQQCRAF",
  videos: "EgWKAQIQAWoMEA4QChADEAQQCRAF",
  channels: "EgIQAg%3D%3D",
};
const CHANNEL_VIDEOS_TAB = "EgZ2aWRlb3PyBgQKAjoA";

export class YouTubeClient {
  /**
   * @param {{instances?: () => string[]}} [o]  istanze Invidious da usare senza app Android
   */
  constructor({ instances = () => [] } = {}) {
    this.instances = instances;
    this.memo = new Map();
  }

  /** Senza app Android né proxy: richieste a un'istanza Invidious (ricerca e canali). */
  get viaInvidious() {
    return !canBypassCors();
  }

  async _inv(path) {
    const hit = this.memo.get(path);
    if (hit && hit.exp > Date.now()) return hit.p;
    const p = (async () => {
      let last = null;
      for (const base of this.instances() || []) {
        try {
          return await http(base + path, { timeout: 12000 });
        } catch (e) {
          last = e;
        }
      }
      throw last || new Error(t("No Invidious instance configured (Settings)"));
    })();
    this.memo.set(path, { p, exp: Date.now() + 10 * 60 * 1000 });
    p.catch(() => this.memo.delete(path));
    return p;
  }

  _post(base, endpoint, body, origin) {
    return http(`${base}${endpoint}?prettyPrint=false`, {
      method: "POST",
      corsFree: true,
      body,
      headers: { Origin: origin, Referer: origin + "/", "User-Agent": DESKTOP_UA },
      timeout: 15000,
      retries: 1,
    });
  }

  /** Brani ("songs") o video musicali ("videos") da YouTube Music. */
  async searchMusic(query, kind = "songs") {
    if (this.viaInvidious) return parseInvidiousSearch(await this._inv(`/api/v1/search?q=${encodeURIComponent(query)}&type=video`));
    const j = await this._post(YTM, "search", { context: CTX_MUSIC, query, params: PARAMS[kind] }, "https://music.youtube.com");
    return parseMusicSearch(j, kind);
  }

  /** Ricerca generica su YouTube (video). */
  async searchWeb(query) {
    if (this.viaInvidious) return parseInvidiousSearch(await this._inv(`/api/v1/search?q=${encodeURIComponent(query)}&type=video`));
    const j = await this._post(YT, "search", { context: CTX_WEB, query }, "https://www.youtube.com");
    return parseWebSearch(j);
  }

  /** Canali (per i podcast su YouTube). */
  async searchChannels(query) {
    if (this.viaInvidious) return parseInvidiousChannels(await this._inv(`/api/v1/search?q=${encodeURIComponent(query)}&type=channel`));
    const j = await this._post(YT, "search", { context: CTX_WEB, query, params: PARAMS.channels }, "https://www.youtube.com");
    return parseChannelSearch(j);
  }

  /** Ultimi ~15 video di un canale (feed pubblico, leggero e stabile). */
  async channelFeed(channelId) {
    if (this.viaInvidious) {
      const page = parseInvidiousVideos(await this._inv(`/api/v1/channels/${encodeURIComponent(channelId)}/videos`));
      return { title: page.author || "", entries: page.items.map((v) => ({ ...v, short: false })) };
    }
    const xml = await http(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`, {
      corsFree: true,
      as: "text",
      timeout: 15000,
    });
    return parseChannelFeed(xml);
  }

  /** Video di un canale, pagina per pagina (per "Carica altri"). */
  async channelVideos(channelId, continuation = null) {
    if (this.viaInvidious) {
      const qs = continuation ? `?continuation=${encodeURIComponent(continuation)}` : "";
      return parseInvidiousVideos(await this._inv(`/api/v1/channels/${encodeURIComponent(channelId)}/videos${qs}`));
    }
    const body = continuation
      ? { context: CTX_WEB, continuation }
      : { context: CTX_WEB, browseId: channelId, params: CHANNEL_VIDEOS_TAB };
    const j = await this._post(YT, "browse", body, "https://www.youtube.com");
    return parseLockups(j);
  }
}

// --- Lettura delle risposte (funzioni pure, testate in web/tests) --- //

const runsText = (runs) => (runs || []).map((r) => r.text).join("");
const lastThumb = (thumbs) => (thumbs && thumbs.length ? thumbs[thumbs.length - 1].url : null);
const fixUrl = (u) => (u && u.startsWith("//") ? "https:" + u : u);

/**
 * Risultati di YouTube Music → [{videoId, title, artists, album, duration, thumb, musicVideoType}]
 * (duration in secondi).
 */
export function parseMusicSearch(j, kind = "songs") {
  const out = [];
  const tabs = j?.contents?.tabbedSearchResultsRenderer?.tabs || [];
  for (const tab of tabs) {
    const sections = tab.tabRenderer?.content?.sectionListRenderer?.contents || [];
    for (const sec of sections) {
      for (const item of sec.musicShelfRenderer?.contents || []) {
        const it = item.musicResponsiveListItemRenderer;
        if (!it) continue;
        const cols = (it.flexColumns || []).map((c) => c.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []);
        const titleRun = (cols[0] || [])[0];
        const videoId = it.playlistItemData?.videoId || titleRun?.navigationEndpoint?.watchEndpoint?.videoId;
        if (!videoId || !titleRun) continue;
        const mvt = titleRun.navigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType || "";
        // Seconda colonna: "Artista • Album • 3:59" (gruppi separati da " • ").
        const groups = [[]];
        for (const r of cols[1] || []) {
          if (r.text.trim() === "•") groups.push([]);
          else groups[groups.length - 1].push(r);
        }
        let duration = NaN;
        let album = null;
        const artists = [];
        for (const g of groups) {
          const text = runsText(g).trim();
          if (/^\d+:\d{2}(:\d{2})?$/.test(text)) duration = parseDuration(text);
          else if (g.some((r) => pageType(r) === "MUSIC_PAGE_TYPE_ALBUM")) album = text;
          else if (g.some((r) => pageType(r) === "MUSIC_PAGE_TYPE_ARTIST" || pageType(r) === "MUSIC_PAGE_TYPE_USER_CHANNEL") || !artists.length) {
            if (!/visualizzazioni|views|riproduzioni|plays/i.test(text)) artists.push(text);
          }
        }
        out.push({
          videoId,
          title: titleRun.text,
          artists: artists.join(", "),
          album,
          duration,
          thumb: lastThumb(it.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails),
          musicVideoType: mvt.replace("MUSIC_VIDEO_TYPE_", ""),
          type: kind === "songs" ? "song" : "video",
        });
      }
    }
  }
  return out;
}

function pageType(run) {
  return run?.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType;
}

/** Risultati di YouTube → [{videoId, title, channel, duration, thumb}] */
export function parseWebSearch(j) {
  const out = [];
  const secs = j?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  for (const s of secs) {
    for (const it of s.itemSectionRenderer?.contents || []) {
      const v = it.videoRenderer;
      if (!v || !v.videoId) continue;
      out.push({
        videoId: v.videoId,
        title: runsText(v.title?.runs),
        channel: runsText(v.ownerText?.runs),
        duration: parseDuration(v.lengthText?.simpleText || ""),
        thumb: lastThumb(v.thumbnail?.thumbnails),
        type: "web",
      });
    }
  }
  return out;
}

/** Canali → [{channelId, title, thumb, subscribers, handle}] */
export function parseChannelSearch(j) {
  const out = [];
  const secs = j?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  for (const s of secs) {
    for (const it of s.itemSectionRenderer?.contents || []) {
      const c = it.channelRenderer;
      if (!c) continue;
      out.push({
        channelId: c.channelId,
        title: c.title?.simpleText || runsText(c.title?.runs),
        thumb: fixUrl(lastThumb(c.thumbnail?.thumbnails)),
        // Oggi YouTube mette l'@nome in subscriberCountText e gli iscritti in videoCountText.
        handle: c.subscriberCountText?.simpleText || "",
        subscribers: c.videoCountText?.simpleText || "",
      });
    }
  }
  return out;
}

/** Feed Atom di un canale → {title, entries: [{videoId, title, published, thumb, description}]} */
export function parseChannelFeed(xml) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const NS_YT = "http://www.youtube.com/xml/schemas/2015";
  const NS_MEDIA = "http://search.yahoo.com/mrss/";
  const title = doc.querySelector("feed > title")?.textContent || "";
  const entries = [...doc.getElementsByTagName("entry")].map((e) => {
    const link = e.querySelector("link")?.getAttribute("href") || "";
    return {
      videoId: e.getElementsByTagNameNS(NS_YT, "videoId")[0]?.textContent || "",
      title: e.querySelector("title")?.textContent || "",
      published: e.querySelector("published")?.textContent || "",
      thumb: e.getElementsByTagNameNS(NS_MEDIA, "thumbnail")[0]?.getAttribute("url") || null,
      description: e.getElementsByTagNameNS(NS_MEDIA, "description")[0]?.textContent || "",
      short: link.includes("/shorts/"),
    };
  });
  return { title, entries: entries.filter((x) => x.videoId) };
}

// --- Invidious (iPhone e computer senza app Android) --- //
const ytThumb = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** Risultati video di Invidious → stesso formato di parseWebSearch ("- Topic" = traccia audio ufficiale). */
export function parseInvidiousSearch(list) {
  return (Array.isArray(list) ? list : [])
    .filter((x) => x && x.type === "video" && x.videoId)
    .map((x) => ({
      videoId: x.videoId,
      title: x.title || "",
      channel: x.author || "",
      artists: /\s-\sTopic$/.test(x.author || "") ? x.author.replace(/\s-\sTopic$/, "") : "",
      duration: Number(x.lengthSeconds) || NaN,
      thumb: ytThumb(x.videoId),
      type: /\s-\sTopic$/.test(x.author || "") ? "song" : "web",
    }));
}

/** Canali di Invidious → stesso formato di parseChannelSearch. */
export function parseInvidiousChannels(list) {
  return (Array.isArray(list) ? list : [])
    .filter((x) => x && x.type === "channel" && x.authorId)
    .map((x) => {
      const thumbs = x.authorThumbnails || [];
      const t = thumbs.length ? thumbs[thumbs.length - 1].url : null;
      return {
        channelId: x.authorId,
        title: x.author || "",
        thumb: t ? (t.startsWith("//") ? "https:" + t : t) : null,
        handle: x.channelHandle || "",
        subscribers: x.subCount ? tn(Number(x.subCount), "1 subscriber", "{n} subscribers", { n: Number(x.subCount).toLocaleString(locale()) }) : "",
      };
    });
}

/** Video di un canale da Invidious → {items, continuation, author}. */
export function parseInvidiousVideos(o) {
  const videos = Array.isArray(o) ? o : (o && o.videos) || [];
  return {
    author: videos[0] ? videos[0].author : "",
    continuation: (o && !Array.isArray(o) && o.continuation) || null,
    items: videos
      .filter((v) => v && v.videoId)
      .map((v) => ({
        videoId: v.videoId,
        title: v.title || "",
        duration: Number(v.lengthSeconds) || NaN,
        thumb: ytThumb(v.videoId),
        published: v.published ? new Date(v.published * 1000).toISOString() : null,
        meta: [v.viewCountText, v.publishedText].filter(Boolean).join(" • "),
        description: v.description || "",
      })),
  };
}

/** Video di un canale (formato "lockupViewModel") → {items:[{videoId,title,duration,thumb,meta}], continuation} */
export function parseLockups(j) {
  const items = [];
  let continuation = null;
  (function walk(o, depth) {
    if (!o || typeof o !== "object" || depth > 30) return;
    if (Array.isArray(o)) return o.forEach((x) => walk(x, depth + 1));
    if (o.lockupViewModel && o.lockupViewModel.contentId) {
      const l = o.lockupViewModel;
      if (!l.contentType || l.contentType === "LOCKUP_CONTENT_TYPE_VIDEO") {
        const badge = JSON.stringify(l.contentImage || {}).match(/"text":"(\d+:\d{2}(?::\d{2})?)"/);
        const rows = l.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
        items.push({
          videoId: l.contentId,
          title: l.metadata?.lockupMetadataViewModel?.title?.content || "",
          duration: badge ? parseDuration(badge[1]) : NaN,
          thumb: l.contentImage?.thumbnailViewModel?.image?.sources?.[0]?.url || null,
          meta: rows.map((r) => (r.metadataParts || []).map((p) => p.text?.content).filter(Boolean).join(" • ")).join(" • "),
        });
      }
      return;
    }
    if (o.continuationCommand && o.continuationCommand.token) continuation = o.continuationCommand.token;
    for (const k of Object.keys(o)) walk(o[k], depth + 1);
  })(j.contents || j.onResponseReceivedActions || j, 0);
  if (!continuation && j.onResponseReceivedActions) {
    const m = JSON.stringify(j.onResponseReceivedActions).match(/"continuationCommand":\{"token":"([^"]+)"/);
    if (m) continuation = m[1];
  }
  return { items, continuation };
}
