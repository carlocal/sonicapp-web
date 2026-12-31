/**
 * Dal brano di MusicBrainz (titolo, artista, durata) al video di YouTube da ascoltare.
 *
 * Modalità audio: prima i "brani" di YouTube Music (le tracce audio ufficiali degli album,
 * niente intro dei videoclip), poi i video musicali, poi la ricerca normale di YouTube.
 * Modalità video: prima i videoclip ufficiali.
 * Ogni candidato ha un punteggio (titolo, artista, durata, parole come "live" o "cover"):
 * si tengono i migliori, così se un video non si può incorporare si passa al successivo.
 */
import { DAY } from "../core/kv.js";
import { cleanTitle, normalize, similarity } from "../core/text.js";

const MIN_SCORE = 42;
const GOOD_SCORE = 70;
const KEEP = 4;
// Parole che indicano un'altra versione del brano (se non sono anche nel titolo cercato).
const OTHER_VERSION = [
  "live", "cover", "karaoke", "instrumental", "strumentale", "remix", "acoustic", "acustica", "8d", "slowed",
  "reverb", "sped up", "nightcore", "reaction", "tutorial", "lesson", "piano version", "guitar cover",
  "drum cover", "bass boosted", "mashup", "extended", "1 hour", "10 hours", "loop", "lyric video", "tribute",
];

export class TrackResolver {
  /**
   * @param {{yt: import("../api/youtube.js").YouTubeClient, cache: import("../core/kv.js").KvCache}} deps
   */
  constructor({ yt, cache }) {
    this.yt = yt;
    this.cache = cache;
  }

  /**
   * Candidati (video di YouTube) per un brano, dal migliore.
   * @param {object} track  { title, artist, artists, album, duration (s), mbid?, videoId? }
   * @param {{video?: boolean}} [o]
   * @returns {Promise<Array<{videoId: string, score: number, title: string}>>}
   */
  async resolve(track, { video = false } = {}) {
    if (track.videoId && !video) return [{ videoId: track.videoId, score: 100, title: track.title }];
    const id = track.mbid || normalize(`${track.artist}|${track.title}|${Math.round(track.duration || 0)}`);
    const key = `res:${video ? "v" : "a"}:${id}`;
    return this.cache.wrap(key, 30 * DAY, () => this._search(track, video));
  }

  async _search(track, video) {
    const query = `${primaryArtist(track)} ${cleanTitle(track.title)}`.trim();
    const steps = video
      ? [() => this.yt.searchMusic(query, "videos"), () => this.yt.searchWeb(query + " official video")]
      : [() => this.yt.searchMusic(query, "songs"), () => this.yt.searchMusic(query, "videos"), () => this.yt.searchWeb(query)];
    const all = new Map();
    for (const step of steps) {
      let list = [];
      try {
        list = await step();
      } catch (e) {
        console.warn("[resolver] ricerca non riuscita", e);
        continue;
      }
      for (const c of list.slice(0, 10)) {
        const score = scoreCandidate(track, c, { video });
        const prev = all.get(c.videoId);
        if (!prev || prev.score < score) all.set(c.videoId, { videoId: c.videoId, score, title: c.title });
      }
      const best = Math.max(0, ...[...all.values()].map((x) => x.score));
      if (best >= GOOD_SCORE) break;
    }
    return [...all.values()].filter((x) => x.score >= MIN_SCORE).sort((a, b) => b.score - a.score).slice(0, KEEP);
  }
}

function primaryArtist(track) {
  return (track.artists && track.artists[0] && track.artists[0].name) || track.artist || "";
}

const hasPhrase = (text, w) => (" " + text + " ").includes(" " + w + " ");

/**
 * Punteggio di un candidato YouTube per un brano (più alto = più adatto).
 * @param {object} track  { title, artist, artists?, album?, duration? (s) }
 * @param {object} c      { title, artists?, channel?, duration? (s), type, musicVideoType? }
 */
export function scoreCandidate(track, c, { video = false } = {}) {
  const want = cleanTitle(track.title);
  const titleSim = Math.max(similarity(want, c.title), similarity(want, cleanTitle(c.title)));
  const primary = primaryArtist(track);
  const artistText = `${c.artists || ""} ${c.channel || ""}`.replace(/\s*-\s*topic$/i, "");
  let artistSim = similarity(primary, artistText);
  // Nei risultati di YouTube l'artista spesso è nel titolo ("Artista - Titolo").
  if (artistSim < 0.6) artistSim = Math.max(artistSim, similarity(primary, c.title) * 0.9);
  let s = titleSim * 50 + artistSim * 30;

  if (track.duration && c.duration && isFinite(c.duration)) {
    const d = Math.abs(track.duration - c.duration);
    s += d <= 2 ? 22 : d <= 5 ? 16 : d <= 10 ? 8 : d <= 20 ? 0 : d <= 60 ? -15 : -40;
  }
  if (!video && c.type === "song") s += 8;
  if (video && c.musicVideoType === "OMV") s += 10;
  if (video && c.type === "song") s -= 20;

  const candidate = normalize(c.title);
  const wanted = normalize(`${track.title} ${track.album || ""}`);
  for (const w of OTHER_VERSION) {
    if (hasPhrase(candidate, w) && !hasPhrase(wanted, w)) s -= w === "lyric video" ? 4 : 25;
  }
  return Math.round(s);
}
