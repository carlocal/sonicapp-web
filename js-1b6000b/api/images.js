/**
 * Immagini vere per tutto (niente iniziali): trova la foto di un artista o la copertina di un
 * album/brano quando la fonte principale non ce l'ha. Risultati in cache per giorni.
 *
 * Artista: foto Wikidata/Commons → immagine del canale YouTube → copertina di un suo album.
 * Album e brano: copertina Cover Art Archive (già nell'indirizzo) → copertina da YouTube Music
 *                (o miniatura del video quando YouTube Music non è raggiungibile).
 */
import { DAY } from "../core/kv.js";
import { http } from "../core/net.js";
import { similarity } from "../core/text.js";
import { largerCover } from "./coverart.js";

export class ImageResolver {
  /**
   * @param {{mb: object, wiki: object, yt: object, cache: import("../core/kv.js").KvCache}} deps
   */
  constructor({ mb, wiki, yt, cache }) {
    this.mb = mb;
    this.wiki = wiki;
    this.yt = yt;
    this.cache = cache;
  }

  /** Foto di un artista (o null se proprio non c'è nulla). */
  artist(mbid, name) {
    if (!mbid) return this._artistFromYouTube(name);
    return this.cache.wrap(`img:artist:${mbid}`, 14 * DAY, async () => {
      try {
        const info = await this.wiki.artistInfo(await this.mb.artist(mbid));
        if (info.image) return info.image;
      } catch (e) {
        console.warn("[img] wikidata", name, e);
      }
      const yt = await this._artistFromYouTube(name);
      if (yt) return yt;
      return this._artistAlbumCover(mbid);
    });
  }

  /** Immagine del canale YouTube dell'artista (ufficiale o "Artista - Topic"). */
  async _artistFromYouTube(name) {
    if (!name) return null;
    try {
      const list = await this.yt.searchChannels(name);
      const best = list
        .map((c) => ({ c, s: similarity(name, String(c.title).replace(/\s*-\s*topic$/i, "").replace(/vevo$/i, "")) }))
        .sort((a, b) => b.s - a.s)[0];
      return best && best.s >= 0.8 && best.c.thumb ? largerCover(best.c.thumb.replace(/=s\d+/, "=s400"), 400) : null;
    } catch (e) {
      console.warn("[img] canale YouTube", name, e);
      return null;
    }
  }

  /** Copertina del primo album dell'artista che ne ha una (Cover Art Archive). */
  async _artistAlbumCover(mbid) {
    try {
      const rgs = (await this.mb.artistReleaseGroups(mbid))
        .filter((r) => r["primary-type"] === "Album" && !(r["secondary-types"] || []).length)
        .sort((a, b) => (a["first-release-date"] || "9").localeCompare(b["first-release-date"] || "9"))
        .slice(0, 4);
      for (const rg of rgs) {
        const art = await http(`https://coverartarchive.org/release-group/${rg.id}`, { timeout: 10000 }).catch(() => null);
        const front = art && (art.images || []).find((i) => i.front);
        if (front) return (front.thumbnails && (front.thumbnails["500"] || front.thumbnails.large)) || front.image;
      }
    } catch (e) {
      console.warn("[img] copertina album dell'artista", e);
    }
    return null;
  }

  /** Copertina di un album da YouTube Music (quando Cover Art Archive non ce l'ha). */
  album(title, artist) {
    if (!title) return Promise.resolve(null);
    return this.cache.wrap(`img:album:${artist}|${title}`.toLowerCase(), 14 * DAY, () => this._fromYouTube(`${artist || ""} ${title}`, title));
  }

  /** Copertina di un brano: dal video già noto, altrimenti da YouTube Music. */
  track(t) {
    if (!t) return Promise.resolve(null);
    if (t.videoId) return Promise.resolve(`https://i.ytimg.com/vi/${t.videoId}/hqdefault.jpg`);
    if (t.album) return this.album(t.album, t.artist);
    return this.cache.wrap(`img:track:${t.id}`, 14 * DAY, () => this._fromYouTube(`${t.artist || ""} ${t.title}`, t.title));
  }

  async _fromYouTube(query, want) {
    try {
      const list = await this.yt.searchMusic(query.trim(), "songs");
      const hit = list.find((x) => x.thumb && (similarity(want, x.album || "") >= 0.6 || similarity(want, x.title) >= 0.6)) || list.find((x) => x.thumb);
      if (!hit) return null;
      return /ytimg\.com/.test(hit.thumb) ? hit.thumb : largerCover(hit.thumb, 400);
    } catch (e) {
      console.warn("[img] YouTube Music", query, e);
      return null;
    }
  }
}
