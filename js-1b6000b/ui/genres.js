/**
 * Generi musicali: nomi dell'elenco ufficiale di MusicBrainz (in inglese) con un'etichetta in
 * italiano per i più comuni, riquadri colorati e contenuti di un genere (radio, album, artisti)
 * dai tag di MusicBrainz tramite ListenBrainz.
 */
import { h } from "../core/dom.js";
import { lang } from "../core/i18n.js";
import { normalize, retroPair } from "../core/text.js";
import { caaCover } from "../api/coverart.js";
import { fromLbMetadata } from "../library/tracks.js";
import { genreArt } from "./genre-art.js";

/** Generi proposti per primi nella scelta (tutti presenti nell'elenco di MusicBrainz). */
export const CORE_GENRES = [
  "jazz", "blues", "rock", "pop", "classical", "soul", "funk", "r&b", "hip hop", "electronic", "folk", "country",
  "reggae", "metal", "punk", "disco", "gospel", "latin", "ambient", "house", "techno", "opera", "baroque",
  "canzone d'autore", "canzone napoletana", "singer-songwriter", "bossa nova", "swing", "bebop", "cool jazz",
  "jazz fusion", "acid jazz", "big band", "delta blues", "chicago blues", "blues rock", "hard rock",
  "progressive rock", "psychedelic rock", "alternative rock", "indie rock", "folk rock", "grunge", "britpop",
  "new wave", "synth-pop", "trip hop", "drum and bass", "lo-fi", "chillout", "new age", "motown", "ska", "dub",
  "salsa", "flamenco", "afrobeat", "modern classical", "romantic classical", "minimalism", "post-rock",
];

const LABELS = {
  classical: "Classica", electronic: "Elettronica", "hip hop": "Hip hop", "r&b": "R&B", "canzone d'autore": "Canzone d'autore",
  "canzone napoletana": "Canzone napoletana", "singer-songwriter": "Cantautori", "jazz fusion": "Jazz fusion",
  "progressive rock": "Rock progressivo", "psychedelic rock": "Rock psichedelico", "alternative rock": "Rock alternativo",
  "hard rock": "Hard rock", "indie rock": "Indie rock", "folk rock": "Folk rock", "blues rock": "Blues rock",
  "delta blues": "Delta blues", "chicago blues": "Chicago blues", "modern classical": "Classica contemporanea",
  "romantic classical": "Classica romantica", baroque: "Barocca", opera: "Lirica", minimalism: "Minimalismo",
  "drum and bass": "Drum and bass", "new age": "New age", "new wave": "New wave", "big band": "Big band",
  "cool jazz": "Cool jazz", "acid jazz": "Acid jazz", "smooth jazz": "Smooth jazz", "bossa nova": "Bossa nova",
  latin: "Latina", gospel: "Gospel", ambient: "Ambient",
};

/** Parole che in inglese restano minuscole dentro un nome ("Drum and Bass"). */
const SMALL_WORDS = new Set(["and", "of", "the", "n", "or", "de"]);
/** Sigle da scrivere tutte maiuscole. */
const ACRONYMS = new Set(["edm", "idm", "ebm", "uk", "us", "dj", "mpb", "aor", "nwobhm"]);

/** Iniziali maiuscole all'inglese: "hip hop" → "Hip Hop", "synth-pop" → "Synth-Pop", "r&b" → "R&B". */
function titleCase(s) {
  const cap = (w) => (w.includes("&") || ACRONYMS.has(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1));
  return s
    .split(" ")
    .map((word, i) => {
      if (i > 0 && SMALL_WORDS.has(word)) return word;
      // "d'autore" → "d'Autore"
      const ap = word.match(/^([a-z]')(.+)$/);
      if (ap) return (i ? ap[1] : cap(ap[1])) + cap(ap[2]);
      return word.split("-").map(cap).join("-");
    })
    .join(" ");
}

/**
 * Nome da mostrare. In italiano: etichetta italiana per i generi comuni, altrimenti il nome
 * MusicBrainz con l'iniziale maiuscola. In inglese: il nome MusicBrainz con le iniziali maiuscole.
 */
export function genreLabel(name) {
  const s = String(name || "");
  if (lang() !== "it") return titleCase(s);
  if (LABELS[name]) return LABELS[name];
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Sfondo di un genere: blocco di colore anni '70 con un "sole" dietro l'illustrazione e una fascia diagonale. */
export function genreGradient(name) {
  const [bg, fg] = retroPair(name);
  return `radial-gradient(circle at 80% 58%, ${fg} 0 24%, transparent 25%), linear-gradient(115deg, transparent 52%, rgba(241,230,207,.10) 52% 60%, transparent 60%), ${bg}`;
}

/** Riquadro di un genere con la sua illustrazione (porta alla pagina del genere). */
export function genreTile(name) {
  return h(
    "a.tile.genre-tile",
    { href: `#/genre/${encodeURIComponent(name)}`, style: { background: genreGradient(name) } },
    h("span", null, genreLabel(name)),
    genreArt(name),
  );
}

/**
 * Brani, album e artisti di un genere dai dati della radio di ListenBrainz (funzione pura).
 * @param {Array<{recording_mbid: string}>} radio
 * @param {Object<string, object>} meta  metadati dei brani (ListenBrainz recordingMetadata)
 */
export function aggregateGenre(radio, meta) {
  const tracks = [];
  const albums = new Map();
  const albumKeys = new Set();
  const artists = new Map();
  for (const r of radio || []) {
    const m = meta[r.recording_mbid];
    if (!m || !m.recording) continue;
    const t = fromLbMetadata(r.recording_mbid, m);
    tracks.push(t);
    const rel = m.release || {};
    const key = normalize(rel.name) + "|" + normalize(rel.album_artist_name || t.artist);
    if (rel.release_group_mbid && !albums.has(rel.release_group_mbid) && !albumKeys.has(key)) {
      albumKeys.add(key);
      albums.set(rel.release_group_mbid, {
        mbid: rel.release_group_mbid,
        title: rel.name,
        artist: rel.album_artist_name || t.artist,
        year: rel.year || null,
        cover: rel.caa_id ? caaCover(rel.caa_release_mbid || rel.mbid, rel.caa_id) : null,
      });
    }
    for (const a of (m.artist && m.artist.artists) || []) {
      if (!a.artist_mbid) continue;
      const prev = artists.get(a.artist_mbid);
      if (!prev) artists.set(a.artist_mbid, { mbid: a.artist_mbid, name: a.name, cover: rel.caa_id ? t.cover : null, n: 1 });
      else {
        prev.n += 1;
        if (!prev.cover && rel.caa_id) prev.cover = t.cover;
        // Nei duetti il nome può essere abbreviato ("Ella & Louis"): teniamo quello completo.
        if (a.name && a.name.length > prev.name.length) prev.name = a.name;
      }
    }
  }
  // Prima gli album con copertina, poi gli artisti che compaiono più volte nel genere.
  const albumList = [...albums.values()].sort((a, b) => (b.cover ? 1 : 0) - (a.cover ? 1 : 0));
  const artistList = [...artists.values()].sort((a, b) => b.n - a.n);
  return { tracks, albums: albumList, artists: artistList };
}

/** Contenuti di un genere (cache di un giorno; `fresh` per una nuova selezione). */
export async function loadGenre(app, name, { fresh = false } = {}) {
  const radio = await app.lb.tagRadio(name, { fresh });
  if (!radio || !radio.length) return { tracks: [], albums: [], artists: [] };
  const ids = radio.map((r) => r.recording_mbid).slice(0, 100);
  const meta = await app.lb.recordingMetadata(ids);
  return aggregateGenre(radio, meta);
}
