/**
 * Testi delle canzoni da LRCLIB (https://lrclib.net): gratuito, senza chiave, con molti testi
 * sincronizzati (ogni riga ha il suo istante, per evidenziarla durante l'ascolto).
 */
import { http, canBypassCors } from "../core/net.js";
import * as native from "../core/native.js";
import { DAY } from "../core/kv.js";
import { cleanTitle, similarity } from "../core/text.js";

const BASE = "https://lrclib.net/api/";

export class LyricsClient {
  /** @param {import("../core/kv.js").KvCache} cache */
  constructor(cache) {
    this.cache = cache;
  }

  _fetch(url) {
    // Nell'app il guscio dichiara il nome dell'app, come chiede LRCLIB.
    return native.isShell && canBypassCors()
      ? http(url, { corsFree: true, headers: { "User-Agent": "Sonika/1.0 (personal player)" } })
      : http(url);
  }

  /**
   * Testo di un brano.
   * @param {{title: string, artist: string, album?: string, duration?: number}} t  durata in secondi
   * @returns {Promise<{synced: Array<{t:number,text:string}>|null, plain: string|null, instrumental: boolean}|null>}
   */
  async find(t) {
    const title = cleanTitle(t.title);
    const key = `lrc:${t.artist}|${title}|${Math.round(t.duration || 0)}`.toLowerCase();
    return this.cache.wrap(key, 30 * DAY, async () => {
      let hit = null;
      if (t.duration) {
        const qs = new URLSearchParams({ artist_name: t.artist, track_name: title, duration: String(Math.round(t.duration)) });
        if (t.album) qs.set("album_name", t.album);
        hit = await this._fetch(`${BASE}get?${qs}`).catch(() => null);
      }
      if (!hit) {
        const qs = new URLSearchParams({ track_name: title, artist_name: t.artist });
        const list = await this._fetch(`${BASE}search?${qs}`).catch(() => []);
        hit = pickLyrics(list, t);
      }
      if (!hit) return null;
      return {
        synced: hit.syncedLyrics ? parseLrc(hit.syncedLyrics) : null,
        plain: hit.plainLyrics || null,
        instrumental: !!hit.instrumental,
      };
    });
  }
}

/** Il risultato di ricerca più adatto: titolo e artista simili, durata vicina. */
export function pickLyrics(list, t) {
  let best = null;
  let bestScore = 0;
  for (const x of list || []) {
    let s = similarity(cleanTitle(t.title), x.trackName) * 50 + similarity(t.artist, x.artistName) * 30;
    if (t.duration && x.duration) {
      const d = Math.abs(t.duration - x.duration);
      s += d <= 3 ? 20 : d <= 8 ? 10 : d > 30 ? -30 : 0;
    }
    if (x.syncedLyrics) s += 5;
    if (s > bestScore) {
      bestScore = s;
      best = x;
    }
  }
  return bestScore >= 55 ? best : null;
}

/**
 * Testo sincronizzato LRC → righe {t (secondi), text}, in ordine di tempo.
 * Accetta più istanti sulla stessa riga ("[00:12.00][01:30.50]testo").
 */
export function parseLrc(lrc) {
  const out = [];
  for (const line of String(lrc).split(/\r?\n/)) {
    const stamps = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const text = line.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of stamps) {
      const frac = m[3] ? Number(m[3]) / 10 ** m[3].length : 0;
      out.push({ t: Number(m[1]) * 60 + Number(m[2]) + frac, text });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Indice della riga da evidenziare all'istante `time` (-1 prima della prima riga). */
export function lineAt(lines, time) {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= time) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}
