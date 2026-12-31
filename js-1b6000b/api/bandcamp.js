/**
 * Bandcamp come seconda fonte gratuita: quando un brano non c'è su YouTube (es. gli album degli
 * OU, "Pisces Crisis"), lo cerchiamo su Bandcamp e suoniamo l'anteprima completa a 128 kbps che
 * Bandcamp offre per gli album in ascolto libero.
 *
 * - Ricerca: l'API dell'autocompletamento del sito (bcsearch_public_api), JSON.
 * - Brani: la pagina dell'album (o del brano) contiene `data-tralbum` con l'elenco dei brani e
 *   l'indirizzo dell'mp3 ("mp3-128"), valido per qualche ora.
 * Serve una richiesta senza i limiti del browser (app Sonika, server di sviluppo o proxy).
 */
import { http, canBypassCors } from "../core/net.js";
import { cleanTitle, normalize, similarity } from "../core/text.js";

const SEARCH_URL = "https://bandcamp.com/api/bcsearch_public_api/1/autocomplete_elastic";
const PAGE_TTL = 60 * 60 * 1000; // gli indirizzi degli mp3 scadono: pagine tenute un'ora

// Bandcamp risponde con una pagina di controllo se la richiesta non sembra di un browser.
function browserHeaders() {
  const ua = String(navigator.userAgent || "").replace(/\s*\b(?:Sonika|SonicApp)\/[\d.]+|\s*\bSonikaIOS\b/g, "");
  return { "User-Agent": ua || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", Accept: "application/json, text/html;q=0.9" };
}

/** Toglie le entità HTML dal valore di un attributo. */
function unescapeAttr(s) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * Legge `data-tralbum` da una pagina di album o brano di Bandcamp.
 * @returns {{title: string, artist: string, url: string, cover: string|null, tracks: {num: number, title: string, duration: number, stream: string|null}[]}}
 */
export function parseTralbum(html, pageUrl = "") {
  const m = String(html).match(/data-tralbum="([^"]+)"/);
  if (!m) throw new Error("Bandcamp: page without track list");
  const d = JSON.parse(unescapeAttr(m[1]));
  const cover = d.art_id ? `https://f4.bcbits.com/img/a${d.art_id}_10.jpg` : null;
  return {
    title: (d.current && d.current.title) || "",
    artist: d.artist || "",
    url: d.url || pageUrl,
    cover,
    tracks: (d.trackinfo || []).map((t, i) => ({
      num: t.track_num || i + 1,
      title: t.title || "",
      duration: Math.round(t.duration || 0),
      stream: (t.file && (t.file["mp3-128"] || Object.values(t.file)[0])) || null,
    })),
  };
}

/** Risultati della ricerca: [{type: "a"|"t"|"b", name, band, url}] */
export function parseSearch(json) {
  const list = (json && json.auto && json.auto.results) || [];
  return list
    .filter((r) => r.item_url_path || r.item_url_root)
    .map((r) => ({ type: r.type, name: r.name || "", band: r.band_name || "", url: r.item_url_path || r.item_url_root }));
}

/** Il brano dell'album più simile al titolo cercato (e alla durata, se nota). */
export function matchTrack(tracks, title, duration = 0) {
  const want = cleanTitle(title);
  let best = null;
  for (const t of tracks) {
    if (!t.stream) continue;
    let s = Math.max(similarity(want, cleanTitle(t.title)), similarity(cleanTitle(t.title), want));
    if (normalize(want) === normalize(cleanTitle(t.title))) s = 1;
    if (duration && t.duration && Math.abs(duration - t.duration) > 25) s -= 0.2;
    if (s >= 0.75 && (!best || s > best.s)) best = { s, t };
  }
  return best ? best.t : null;
}

export class BandcampClient {
  constructor() {
    this.pages = new Map(); // url → {at, data}
  }

  available() {
    return canBypassCors();
  }

  async search(text, filter = "") {
    const json = await http(SEARCH_URL, { method: "POST", corsFree: true, timeout: 10000, headers: browserHeaders(), body: { search_text: text, search_filter: filter, full_page: false, fan_id: null } });
    return parseSearch(json);
  }

  async page(url) {
    const hit = this.pages.get(url);
    if (hit && Date.now() - hit.at < PAGE_TTL) return hit.data;
    const html = await http(url, { corsFree: true, as: "text", timeout: 12000, headers: browserHeaders() });
    const data = parseTralbum(html, url);
    this.pages.set(url, { at: Date.now(), data });
    return data;
  }

  /**
   * Cerca un brano: prima l'album (se lo conosciamo), poi il brano da solo.
   * @param {{title: string, artist: string, album?: string, duration?: number}} track
   * @returns {Promise<{stream: string, title: string, artist: string, album: string, cover: string|null, page: string}|null>}
   */
  async find(track) {
    if (!this.available() || !track || !track.title) return null;
    const artistOk = (band) => !track.artist || similarity(track.artist, band) >= 0.6 || similarity(band, track.artist) >= 0.6;
    const out = (album, t) => ({ stream: t.stream, title: t.title, artist: album.artist, album: album.title, cover: album.cover, page: album.url });

    if (track.album) {
      const albums = (await this.search(`${track.artist || ""} ${track.album}`.trim(), "a")).filter((r) => r.type === "a" && artistOk(r.band) && similarity(track.album, r.name) >= 0.6);
      for (const a of albums.slice(0, 3)) {
        try {
          const album = await this.page(a.url);
          const t = matchTrack(album.tracks, track.title, track.duration);
          if (t) return out(album, t);
        } catch (e) {
          console.warn("[bandcamp] album non leggibile", a.url, e);
        }
      }
    }
    const songs = (await this.search(`${track.artist || ""} ${cleanTitle(track.title)}`.trim(), "t")).filter((r) => r.type === "t" && artistOk(r.band));
    for (const s of songs.slice(0, 4)) {
      if (similarity(cleanTitle(track.title), s.name) < 0.75) continue;
      try {
        const page = await this.page(s.url);
        const t = matchTrack(page.tracks, track.title, track.duration);
        if (t) return out(page, t);
      } catch (e) {
        console.warn("[bandcamp] brano non leggibile", s.url, e);
      }
    }
    return null;
  }
}
