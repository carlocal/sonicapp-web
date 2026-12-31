/**
 * Un "brano" dell'app, da qualunque fonte arrivi. Forma comune:
 * {
 *   id,              // "mb:<recording>" | "yt:<videoId>" | "sp:<spotifyTrack>" | "ep:<hash>"
 *   kind,            // "music" | "episode"
 *   title, artist,   // testo da mostrare
 *   artists,         // [{name, mbid}]
 *   album, albumMbid, releaseMbid,
 *   duration,        // secondi (può mancare)
 *   cover,           // indirizzo copertina
 *   mbid, videoId,   // identificativi MusicBrainz / YouTube, se noti
 *   audioUrl,        // solo episodi da feed RSS
 *   podcastId, podcastTitle, published, description
 * }
 */
import { creditArtists, creditName } from "../api/musicbrainz.js";
import { caaCover, releaseCover, releaseGroupCover } from "../api/coverart.js";
import { hashString } from "../core/text.js";

const sec = (ms) => (ms ? Math.round(ms / 1000) : null);

/** Brano di un'edizione MusicBrainz (media[].tracks[]). */
export function fromReleaseTrack(t, release) {
  const rec = t.recording || {};
  const credit = t["artist-credit"] || rec["artist-credit"] || release["artist-credit"];
  return {
    id: `mb:${rec.id || t.id}`,
    kind: "music",
    title: t.title || rec.title,
    artist: creditName(credit),
    artists: creditArtists(credit),
    album: release.title,
    albumMbid: release["release-group"]?.id || null,
    releaseMbid: release.id,
    duration: sec(t.length || rec.length),
    cover: releaseCover(release.id, 250),
    mbid: rec.id || null,
  };
}

/** Risultato della ricerca brani di MusicBrainz (dopo dedupeRecordings). */
export function fromRecording(r) {
  const rel = r._release || (r.releases || [])[0] || null;
  return {
    id: `mb:${r.id}`,
    kind: "music",
    title: r.title,
    artist: creditName(r["artist-credit"]),
    artists: creditArtists(r["artist-credit"]),
    album: rel ? rel.title : null,
    albumMbid: rel?.["release-group"]?.id || null,
    releaseMbid: rel ? rel.id : null,
    duration: sec(r.length),
    cover: rel ? releaseCover(rel.id, 250) : null,
    mbid: r.id,
  };
}

/** Brano popolare di un artista (ListenBrainz). */
export function fromLbTop(r) {
  return {
    id: `mb:${r.recording_mbid}`,
    kind: "music",
    title: r.recording_name,
    artist: r.artist_name,
    artists: (r.artists || []).map((a) => ({ name: a.artist_credit_name, mbid: a.artist_mbid })),
    album: r.release_name,
    albumMbid: null,
    releaseMbid: r.release_mbid,
    duration: sec(r.length),
    cover: caaCover(r.caa_release_mbid || r.release_mbid, r.caa_id),
    mbid: r.recording_mbid,
  };
}

/** Brano dalla radio di ListenBrainz + metadati (recordingMetadata). */
export function fromLbMetadata(mbid, meta) {
  const rel = meta.release || {};
  const art = meta.artist || {};
  return {
    id: `mb:${mbid}`,
    kind: "music",
    title: meta.recording?.name || "",
    artist: art.name || (art.artists || []).map((a) => a.name + (a.join_phrase || "")).join(""),
    artists: (art.artists || []).map((a) => ({ name: a.name, mbid: a.artist_mbid })),
    album: rel.name || null,
    albumMbid: rel.release_group_mbid || null,
    releaseMbid: rel.mbid || null,
    duration: sec(meta.recording?.length),
    cover: caaCover(rel.caa_release_mbid || rel.mbid, rel.caa_id),
    mbid,
  };
}

/** Brano trovato su YouTube Music (quando MusicBrainz non risponde). */
export function fromYtSong(s) {
  return {
    id: `yt:${s.videoId}`,
    kind: "music",
    title: s.title,
    artist: s.artists || s.channel || "",
    artists: (s.artists || s.channel || "").split(/,\s*|\s+&\s+/).filter(Boolean).map((name) => ({ name, mbid: null })),
    album: s.album || null,
    albumMbid: null,
    releaseMbid: null,
    duration: isFinite(s.duration) ? s.duration : null,
    cover: s.thumb,
    mbid: null,
    videoId: s.videoId,
  };
}

/**
 * Brano importato da una playlist/album Spotify (api/spotify.js, parseSpotifyEmbed).
 * Niente mbid né copertina: il lettore lo cerca su YouTube per titolo + artista + durata e la
 * copertina arriva dopo.
 */
export function fromSpotify(s) {
  const names = (s.artists || []).filter(Boolean);
  return {
    id: `sp:${s.spotifyId}`,
    kind: "music",
    title: s.title,
    artist: names[0] || "",
    artists: names.map((name) => ({ name, mbid: null })),
    album: s.album || null,
    albumMbid: null,
    releaseMbid: null,
    duration: isFinite(s.duration) && s.duration > 0 ? s.duration : null,
    cover: null,
    mbid: null,
  };
}

/** Episodio da feed RSS. */
export function fromRssEpisode(ep, pod) {
  return {
    id: `ep:${hashString(ep.guid || ep.audioUrl)}`,
    kind: "episode",
    title: ep.title,
    artist: pod.title,
    artists: [{ name: pod.author || pod.title, mbid: null }],
    album: pod.title,
    duration: ep.duration || null,
    cover: pod.art || ep.image,
    audioUrl: ep.audioUrl,
    podcastId: pod.id,
    podcastTitle: pod.title,
    published: ep.published,
    description: ep.description || "",
  };
}

/** Episodio da canale YouTube. */
export function fromYtEpisode(v, pod) {
  return {
    id: `yt:${v.videoId}`,
    kind: "episode",
    title: v.title,
    artist: pod.title,
    artists: [{ name: pod.title, mbid: null }],
    album: pod.title,
    duration: isFinite(v.duration) ? v.duration : null,
    cover: v.thumb || pod.art,
    videoId: v.videoId,
    podcastId: pod.id,
    podcastTitle: pod.title,
    published: v.published || null,
    description: v.description || v.meta || "",
  };
}

/** Copia compatta da salvare (niente campi inutili o enormi). */
export function compact(t) {
  const keep = ["id", "kind", "title", "artist", "artists", "album", "albumMbid", "releaseMbid", "duration", "cover", "mbid", "videoId", "audioUrl", "podcastId", "podcastTitle", "published"];
  const o = {};
  for (const k of keep) if (t[k] != null && t[k] !== "") o[k] = t[k];
  if (t.description) o.description = String(t.description).slice(0, 600);
  return o;
}

export { releaseGroupCover };
