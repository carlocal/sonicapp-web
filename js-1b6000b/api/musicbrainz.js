/**
 * MusicBrainz: il catalogo (artisti, album, edizioni, brani).
 * https://musicbrainz.org/doc/MusicBrainz_API
 *
 * Regole del servizio: al massimo ~1 richiesta al secondo per indirizzo IP, altrimenti risponde
 * 503. Qui c'è una coda con una richiesta al secondo, nuovi tentativi sui 503 e una cache di
 * qualche giorno (le pagine già viste si aprono subito).
 * Nell'app Android le richieste passano dal guscio, che può dichiarare uno User-Agent con il
 * nome dell'app, come chiede MusicBrainz.
 */
import { http } from "../core/net.js";
import { sleep } from "../core/dom.js";
import { DAY } from "../core/kv.js";
import * as native from "../core/native.js";
import { t } from "../core/i18n.js";

const BASE = "https://musicbrainz.org/ws/2/";
const MIN_INTERVAL_MS = 1050;
const USER_AGENT = "Sonika/1.0 ( personal music player )";

/** Una richiesta alla volta, distanziate di `interval` ms. */
export class RateLimiter {
  constructor(interval) {
    this.interval = interval;
    this.nextAt = 0;
    this.chain = Promise.resolve();
  }

  schedule(fn) {
    const run = async () => {
      const wait = this.nextAt - Date.now();
      if (wait > 0) await sleep(wait);
      this.nextAt = Date.now() + this.interval;
      return fn();
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => {});
    return p;
  }
}

export class MusicBrainzClient {
  /** @param {import("../core/kv.js").KvCache} cache */
  constructor(cache) {
    this.cache = cache;
    this.limiter = new RateLimiter(MIN_INTERVAL_MS);
  }

  async _get(path, params, ttl) {
    const qs = new URLSearchParams({ ...params, fmt: "json" }).toString();
    const url = `${BASE}${path}?${qs}`;
    return this.cache.wrap(`mb:${path}?${qs}`, ttl, async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await this.limiter.schedule(() =>
            native.isShell
              ? http(url, { corsFree: true, headers: { "User-Agent": USER_AGENT, Accept: "application/json" } })
              : http(url),
          );
        } catch (e) {
          // 503 = troppe richieste: aspettiamo sempre di più (max 5 tentativi).
          if (attempt >= 4 || (e.status && e.status !== 503 && e.status !== 429)) throw e;
          await sleep(900 * 2 ** attempt);
        }
      }
    });
  }

  // --- Ricerca --- //
  searchArtists(q, limit = 20) {
    return this._get("artist", { query: q, limit, dismax: "true" }, DAY).then((r) => r.artists || []);
  }

  searchReleaseGroups(q, limit = 20) {
    return this._get("release-group", { query: q, limit, dismax: "true" }, DAY).then((r) => r["release-groups"] || []);
  }

  searchRecordings(q, limit = 40) {
    return this._get("recording", { query: q, limit, dismax: "true" }, DAY).then((r) => r.recordings || []);
  }

  /** Ricerca precisa (sintassi Lucene), es. per trovare l'album di un brano preso da YouTube. */
  searchReleaseGroupsAdvanced(query, limit = 5) {
    return this._get("release-group", { query, limit }, DAY).then((r) => r["release-groups"] || []);
  }

  searchArtistsAdvanced(query, limit = 5) {
    return this._get("artist", { query, limit }, DAY).then((r) => r.artists || []);
  }

  /** Elenco ufficiale dei generi di MusicBrainz (circa 2000 nomi, in inglese, minuscoli). */
  allGenres() {
    const url = `${BASE}genre/all?fmt=txt`;
    return this.cache.wrap("mb:genre/all", 30 * DAY, async () => {
      const text = await this.limiter.schedule(() =>
        native.isShell
          ? http(url, { corsFree: true, as: "text", retries: 3, headers: { "User-Agent": USER_AGENT } })
          : http(url, { as: "text", retries: 3 }),
      );
      return text.split("\n").map((s) => s.trim()).filter(Boolean);
    });
  }

  // --- Schede --- //
  artist(mbid) {
    return this._get(`artist/${mbid}`, { inc: "url-rels+genres+tags+aliases" }, 7 * DAY);
  }

  /** Discografia: tutti i gruppi di uscite (album, EP, singoli...) dell'artista. */
  async artistReleaseGroups(mbid) {
    const out = [];
    for (let offset = 0; offset < 300; offset += 100) {
      const r = await this._get("release-group", { artist: mbid, limit: 100, offset }, 3 * DAY);
      out.push(...(r["release-groups"] || []));
      if (out.length >= (r["release-group-count"] || 0)) break;
    }
    return out;
  }

  releaseGroup(mbid) {
    return this._get(`release-group/${mbid}`, { inc: "releases+artist-credits+genres" }, 7 * DAY);
  }

  release(mbid) {
    return this._get(`release/${mbid}`, { inc: "recordings+artist-credits+media+labels+release-groups+genres" }, 7 * DAY);
  }
}

// --- Funzioni pure (testate in web/tests) --- //

const COUNTRY_PREF = ["XW", "XE", "US", "GB", "IT", "DE", "FR", "CA", "AU", "JP"];
const FORMAT_PREF = ["Digital Media", "CD", "Vinyl", '12" Vinyl', "Cassette"];

/**
 * Sceglie l'edizione "canonica" di un album: ufficiale, la prima uscita, preferendo
 * le edizioni mondiali/digitali/CD e quelle con meno dischi (niente deluxe se c'è l'originale).
 * @param {object[]} releases  elenco "releases" di un release-group
 * @returns {object|null}
 */
export function pickBestRelease(releases) {
  if (!releases || !releases.length) return null;
  const score = (r) => {
    let s = 0;
    if (r.status === "Official") s += 100;
    else if (!r.status) s += 40;
    const date = r.date || "";
    if (date) {
      const year = parseInt(date.slice(0, 4), 10);
      s += Math.max(0, 60 - (year - 1900) * 0.4); // prima uscita favorita
      if (date.length >= 7) s += 2;
    } else {
      s -= 20;
    }
    const ci = COUNTRY_PREF.indexOf(r.country || "");
    s += ci >= 0 ? 12 - ci : 0;
    const formats = (r.media || []).map((m) => m.format || "");
    const fi = formats.length ? Math.min(...formats.map((f) => (FORMAT_PREF.indexOf(f) + 1 || 9))) : 9;
    s += 10 - fi;
    const discs = (r.media || []).length || 1;
    s -= (discs - 1) * 6;
    if (/deluxe|expanded|anniversary|remaster|edition/i.test(r.disambiguation || "")) s -= 15;
    return s;
  };
  return [...releases].sort((a, b) => score(b) - score(a))[0];
}

/** "Artista feat. Altro" dalla artist-credit di MusicBrainz. */
export function creditName(credit) {
  if (!credit || !credit.length) return "";
  return credit.map((c) => (c.name || (c.artist && c.artist.name) || "") + (c.joinphrase || "")).join("").trim();
}

/** Artisti [{name, mbid}] dalla artist-credit. */
export function creditArtists(credit) {
  return (credit || []).map((c) => ({ name: c.name || c.artist?.name || "", mbid: c.artist?.id || null }));
}

/** Tipo leggibile di un gruppo di uscite. */
export function releaseGroupKind(rg) {
  const secondary = rg["secondary-types"] || [];
  if (secondary.includes("Compilation")) return "Raccolta";
  if (secondary.includes("Live")) return "Live";
  if (secondary.includes("Soundtrack")) return "Colonna sonora";
  if (secondary.includes("Remix")) return "Remix";
  if (secondary.length) return "Altro";
  switch (rg["primary-type"]) {
    case "Album":
      return "Album";
    case "EP":
      return "EP";
    case "Single":
      return "Singolo";
    case "Broadcast":
      return "Altro";
    default:
      return "Altro";
  }
}

/**
 * Tipo di un gruppo di uscite da mostrare, nella lingua dell'interfaccia. releaseGroupKind resta
 * com'è (chiave italiana usata per raggruppare e confrontare).
 */
export function releaseGroupKindLabel(rg) {
  const kind = releaseGroupKind(rg);
  const label = { Raccolta: t("Compilation"), "Colonna sonora": t("Soundtrack"), Singolo: t("Single"), Altro: t("Other") }[kind];
  return label || kind;
}

/** Anno ("1997") da una data MusicBrainz. */
export function year(date) {
  return date ? String(date).slice(0, 4) : "";
}

/**
 * Brani di MusicBrainz senza doppioni (stessa canzone in raccolte, live, ecc.):
 * per ogni coppia titolo+artista resta quella con la miglior uscita (album ufficiale).
 * @param {object[]} recordings  risultati di searchRecordings
 */
export function dedupeRecordings(recordings) {
  const best = new Map();
  for (const r of recordings || []) {
    const key = (r.title || "").toLowerCase().replace(/\s*\(.*?\)\s*/g, "") + "|" + creditName(r["artist-credit"]).toLowerCase();
    const rel = bestReleaseOfRecording(r);
    const quality = (r.score || 0) + (rel ? rel.q : 0) + (r.length ? 5 : 0) - (r.video ? 30 : 0);
    const prev = best.get(key);
    if (!prev || quality > prev.quality) best.set(key, { rec: r, rel: rel && rel.r, quality });
  }
  return [...best.values()].map((x) => ({ ...x.rec, _release: x.rel }));
}

function bestReleaseOfRecording(rec) {
  let top = null;
  for (const r of rec.releases || []) {
    const rg = r["release-group"] || {};
    let q = 0;
    if (r.status === "Official") q += 10;
    if (rg["primary-type"] === "Album") q += 8;
    if (rg["primary-type"] === "Single" || rg["primary-type"] === "EP") q += 4;
    if ((rg["secondary-types"] || []).length) q -= 12;
    if (!top || q > top.q) top = { r, q };
  }
  return top;
}
