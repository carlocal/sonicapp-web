/**
 * Import di playlist e album PUBBLICI di Spotify, senza account sviluppatore.
 *
 * La pagina "embed" (https://open.spotify.com/embed/playlist/<id>, idem /embed/album/<id>) contiene
 * un <script id="__NEXT_DATA__"> con i dati in JSON: props.pageProps.state.data.entity, con nome,
 * autore (subtitle), copertina e trackList [{uri, title, subtitle (artisti), duration (ms)}].
 * Elenca al massimo i primi 100 brani. Liste private o inesistenti: entity manca.
 *
 * Spotify non permette queste richieste dal browser: passano dall'app (Android/iPhone), dal server
 * di sviluppo o da un proxy personale, vedi core/net.js (canBypassCors()).
 */
import { http, HttpError } from "../core/net.js";
import { t } from "../core/i18n.js";

/** Brani mostrati al massimo dalla pagina embed: con tanti brani la lista è probabilmente tagliata. */
export const SPOTIFY_EMBED_LIMIT = 100;

const ID = "([A-Za-z0-9]{10,40})(?![A-Za-z0-9])";
const URL_RE = new RegExp(`(?:open|play)\\.spotify\\.com/(?:intl-[A-Za-z-]+/)?(?:embed/)?(?:user/[^/\\s]+/)?(playlist|album)/${ID}`, "i");
const URI_RE = new RegExp(`spotify:(?:user:[^:\\s]+:)?(playlist|album):${ID}`, "i");

// Artisti con la virgola nel nome: Spotify unisce gli artisti con ", " e li spezzerebbe.
const COMMA_ARTISTS = ["Tyler, The Creator", "Earth, Wind & Fire", "Crosby, Stills, Nash & Young", "Crosby, Stills & Nash", "Emerson, Lake & Palmer", "Blood, Sweat & Tears", "Peter, Paul and Mary"];

/**
 * Riconosce un link (o URI) di playlist/album Spotify, anche dentro un testo più lungo.
 * @param {string} text  es. "https://open.spotify.com/intl-it/playlist/37i9dQZF1DXcBWIGoYBM5M?si=…"
 * @returns {{type: "playlist"|"album", id: string} | null}
 */
export function parseSpotifyLink(text) {
  const s = String(text || "");
  const m = s.match(URL_RE) || s.match(URI_RE);
  return m ? { type: m[1].toLowerCase(), id: m[2] } : null;
}

/** "A, B, C" → ["A", "B", "C"], senza spezzare i nomi noti che contengono una virgola. */
export function splitSpotifyArtists(subtitle) {
  let s = String(subtitle || "");
  const kept = [];
  for (const name of COMMA_ARTISTS) {
    if (s.includes(name)) s = s.split(name).join(`\u0000${kept.push(name) - 1}\u0000`);
  }
  return s
    .split(/,\s*/)
    .map((x) => x.replace(/\u0000(\d+)\u0000/g, (_, i) => kept[+i]).trim())
    .filter(Boolean);
}

/** Copertina della lista: coverArt.sources, images o visualIdentity.image (la più vicina a 300 px). */
function pickCover(e) {
  const lists = [e.coverArt?.sources, e.images, e.visualIdentity?.image];
  for (const list of lists) {
    if (!Array.isArray(list) || !list.length) continue;
    const size = (x) => x.maxWidth || x.width || 0;
    const best = [...list].filter((x) => x && x.url).sort((a, b) => Math.abs(size(a) - 300) - Math.abs(size(b) - 300))[0];
    if (best) return best.url;
  }
  return null;
}

/**
 * Legge la pagina embed di Spotify.
 * @param {string} html
 * @returns {{type: string|null, name: string, owner: string|null, cover: string|null, truncated: boolean,
 *            tracks: {spotifyId: string, title: string, artists: string[], duration: number|null, album: string|null}[]}}
 * @throws {Error} pagina non riconosciuta, lista privata/inesistente o senza brani
 */
export function parseSpotifyEmbed(html) {
  const m = String(html || "").match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/);
  let data = null;
  try {
    data = m ? JSON.parse(m[1]) : null;
  } catch {
    data = null;
  }
  if (!data) throw new Error(t("Couldn't read the Spotify page (it may have changed)"));
  const e = data.props?.pageProps?.state?.data?.entity;
  if (!e || typeof e !== "object") throw new Error(t("Spotify list not found: it may be private or the link may be wrong"));
  const type = e.type || null;
  const name = String(e.name || e.title || "").trim();
  const raw = Array.isArray(e.trackList) ? e.trackList : [];
  const tracks = [];
  for (const it of raw) {
    const id = /^spotify:track:([A-Za-z0-9]+)$/.exec(it?.uri || "");
    if (!id || !it.title) continue; // episodi, file locali, voci vuote
    tracks.push({
      spotifyId: id[1],
      title: String(it.title),
      artists: splitSpotifyArtists(it.subtitle),
      duration: it.duration > 0 ? Math.round(it.duration / 1000) : null,
      album: type === "album" ? name || null : null,
    });
  }
  if (!tracks.length) throw new Error(t("No tracks found in this Spotify list"));
  return {
    type,
    name,
    owner: e.subtitle || e.authors?.[0]?.name || null,
    cover: pickCover(e),
    truncated: raw.length >= SPOTIFY_EMBED_LIMIT,
    tracks,
  };
}

/**
 * Scarica e legge una playlist/album pubblico (serve canBypassCors()).
 * @param {{type: "playlist"|"album", id: string}} ref  da parseSpotifyLink
 */
export async function fetchSpotifyList({ type, id }) {
  if (!/^(playlist|album)$/.test(type) || !/^[A-Za-z0-9]{10,40}$/.test(id)) throw new Error(t("This is not a Spotify playlist or album link"));
  let html;
  try {
    html = await http(`https://open.spotify.com/embed/${type}/${id}`, { corsFree: true, as: "text", timeout: 20000, retries: 1 });
  } catch (e) {
    if (e instanceof HttpError && (e.status === 400 || e.status === 404)) throw new Error(t("Spotify list not found: it may be private or the link may be wrong"));
    throw e;
  }
  return parseSpotifyEmbed(html);
}
