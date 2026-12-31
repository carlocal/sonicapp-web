/**
 * La libreria personale: artisti seguiti, album salvati, brani che piacciono, playlist, podcast
 * attivati, avanzamento degli episodi, cronologia, ricerche recenti e impostazioni.
 * Tutto resta sul telefono (localStorage); da Impostazioni si può esportare e reimportare.
 */
import { Emitter } from "../core/emitter.js";
import { compact } from "./tracks.js";
import { t as tr } from "../core/i18n.js";

const KEY = "sonic:library:v1";
const MAX_HISTORY = 150;
const MAX_SEARCHES = 12;

const DEFAULT_SETTINGS = {
  dataSaver: true,      // in modalità audio il video si carica alla qualità più bassa
  autoRadio: true,      // a fine coda continua con brani simili
  podcastRate: 1,
  country: "IT",
  // Generi in Home (nomi dell'elenco ufficiale dei generi di MusicBrainz): all'inizio nessuno.
  genres: [],
  // Sezioni facoltative della Home (all'inizio la Home mostra solo gli artisti aggiunti).
  homeSections: { recent: false, playlists: false, releases: false, podcasts: false },
  profileName: "",
  // Aspetto: vista degli artisti preferiti (grid | cards | list | compact), misura dei loghi
  // (s | m | l) e dimensione del testo (s | m | l | xl). Vedi ui/display.js.
  artistsView: "grid",
  logoSize: "m",
  textSize: "m",
  // Ricerca su YouTube senza app Android (iPhone, PC): istanze Invidious e proxy personale.
  invidious: ["https://yt.chocolatemoo53.com"],
  proxyUrl: "",
};

// Preferenze che restano di ogni dispositivo (non passano dall'account): telefono e computer
// possono avere testo, viste e rete diversi.
const DEVICE_SETTINGS = ["textSize", "logoSize", "artistsView", "dataSaver", "invidious", "proxyUrl"];

/**
 * Unisce due librerie (la prima volta che un dispositivo con dati suoi entra nell'account):
 * niente si perde. Artisti, album, podcast, brani che piacciono, playlist e cronologia
 * vengono messi insieme; per le impostazioni vale la copia più recente.
 */
export function mergeLibraries(a, b) {
  const A = { ...empty(), ...(a || {}) };
  const B = { ...empty(), ...(b || {}) };
  const newer = (B.stamp || 0) > (A.stamp || 0) ? B : A;
  const byId = (x, y, key) => {
    const m = new Map();
    for (const it of [...(x || []), ...(y || [])]) if (it && !m.has(it[key])) m.set(it[key], it);
    return [...m.values()];
  };
  const playlists = new Map();
  for (const p of [...A.playlists, ...B.playlists]) {
    const prev = playlists.get(p.id);
    if (!prev) playlists.set(p.id, { ...p, tracks: [...(p.tracks || [])] });
    else prev.tracks = byId(prev.tracks, p.tracks, "id");
  }
  const episodes = { ...A.episodes };
  for (const [id, e] of Object.entries(B.episodes || {})) {
    const prev = episodes[id];
    episodes[id] = !prev ? e : { ...prev, ...e, pos: Math.max(prev.pos || 0, e.pos || 0), done: !!(prev.done || e.done) };
  }
  return {
    ...newer,
    artists: { ...B.artists, ...A.artists },
    albums: { ...B.albums, ...A.albums },
    podcasts: { ...B.podcasts, ...A.podcasts },
    liked: byId(A.liked, B.liked, "id"),
    playlists: [...playlists.values()],
    episodes,
    history: [...A.history, ...B.history].sort((x, y) => (y.at || 0) - (x.at || 0)).slice(0, 300),
    searches: [...new Set([...(A.searches || []), ...(B.searches || [])])].slice(0, MAX_SEARCHES),
    settings: { ...DEFAULT_SETTINGS, ...(newer.settings || {}), genres: [...new Set([...(A.settings?.genres || []), ...(B.settings?.genres || [])])] },
    stamp: Math.max(A.stamp || 0, B.stamp || 0),
  };
}

// Generi predefiniti della prima versione: se la libreria li ha ancora tutti, la Home riparte vuota.
const OLD_DEFAULT_GENRES = "jazz|blues|rock|soul|funk|classical|pop|folk|electronic|hip hop|reggae|canzone d'autore";

function empty() {
  return {
    version: 1,
    artists: {},
    albums: {},
    liked: [],
    playlists: [],
    podcasts: {},
    episodes: {},
    history: [],
    searches: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

export class Library extends Emitter {
  constructor(storage = window.localStorage) {
    super();
    this.storage = storage;
    this.d = this._load();
    this._saveTimer = 0;
  }

  _load() {
    try {
      const raw = this.storage.getItem(KEY);
      if (!raw) return empty();
      const d = { ...empty(), ...JSON.parse(raw) };
      d.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
      d.settings.homeSections = { ...DEFAULT_SETTINGS.homeSections, ...(d.settings.homeSections || {}) };
      if ((d.settings.genres || []).join("|") === OLD_DEFAULT_GENRES) d.settings.genres = [];
      return d;
    } catch (e) {
      console.error("[library] dati non leggibili, riparto da zero", e);
      return empty();
    }
  }

  _changed(topic) {
    // Ora dell'ultima modifica: la sincronizzazione con l'account sa così qual è la copia più nuova.
    this.d.stamp = Date.now();
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.flush(), 300);
    this.emit("change", topic);
  }

  /** Ora dell'ultima modifica (0 se mai modificata). */
  get stamp() {
    return this.d.stamp || 0;
  }

  /** Dati da sincronizzare (tutta la libreria, senza le preferenze di questo dispositivo). */
  syncData() {
    const settings = { ...this.d.settings };
    for (const k of DEVICE_SETTINGS) delete settings[k];
    return { ...this.d, settings };
  }

  /**
   * Sostituisce la libreria con quella arrivata dall'account (le preferenze del dispositivo
   * restano). Non cambia l'ora di modifica: è già quella della copia remota.
   */
  replaceFromSync(data) {
    if (!data || typeof data !== "object" || !Array.isArray(data.playlists)) return;
    const mine = {};
    for (const k of DEVICE_SETTINGS) if (k in this.d.settings) mine[k] = this.d.settings[k];
    this.d = { ...empty(), ...data, settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}), ...mine } };
    this.flush();
    this.emit("change", "all");
  }

  /** Scrive subito su disco (anche prima della chiusura dell'app). */
  flush() {
    clearTimeout(this._saveTimer);
    try {
      this.storage.setItem(KEY, JSON.stringify(this.d));
    } catch (e) {
      console.error("[library] salvataggio non riuscito", e);
    }
  }

  // --- Brani che piacciono --- //
  isLiked(track) {
    return !!track && this.d.liked.some((t) => t.id === track.id);
  }

  toggleLike(track) {
    const i = this.d.liked.findIndex((t) => t.id === track.id);
    if (i >= 0) this.d.liked.splice(i, 1);
    else this.d.liked.unshift({ ...compact(track), added: Date.now() });
    this._changed("liked");
    return i < 0;
  }

  get liked() {
    return this.d.liked;
  }

  // --- Artisti --- //
  isFollowing(mbid) {
    return !!this.d.artists[mbid];
  }

  toggleFollow(artist) {
    if (this.d.artists[artist.mbid]) delete this.d.artists[artist.mbid];
    else this.d.artists[artist.mbid] = { mbid: artist.mbid, name: artist.name, image: artist.image || null, added: Date.now() };
    this._changed("artists");
    return !!this.d.artists[artist.mbid];
  }

  /** Aggiorna la foto di un artista seguito (arriva dopo, da Wikidata). */
  updateArtist(mbid, patch) {
    if (!this.d.artists[mbid]) return;
    Object.assign(this.d.artists[mbid], patch);
    this._changed("artists");
  }

  get artists() {
    return Object.values(this.d.artists).sort((a, b) => b.added - a.added);
  }

  // --- Album --- //
  isAlbumSaved(mbid) {
    return !!this.d.albums[mbid];
  }

  toggleAlbum(album) {
    if (this.d.albums[album.mbid]) delete this.d.albums[album.mbid];
    else this.d.albums[album.mbid] = { ...album, added: Date.now() };
    this._changed("albums");
    return !!this.d.albums[album.mbid];
  }

  get albums() {
    return Object.values(this.d.albums).sort((a, b) => b.added - a.added);
  }

  // --- Playlist --- //
  get playlists() {
    return this.d.playlists;
  }

  playlist(id) {
    return this.d.playlists.find((p) => p.id === id) || null;
  }

  createPlaylist(name) {
    const p = { id: "pl" + Date.now().toString(36), name: name || tr("New playlist"), created: Date.now(), updated: Date.now(), tracks: [] };
    this.d.playlists.unshift(p);
    this._changed("playlists");
    return p;
  }

  renamePlaylist(id, name) {
    const p = this.playlist(id);
    if (!p) return;
    p.name = name;
    p.updated = Date.now();
    this._changed("playlists");
  }

  deletePlaylist(id) {
    this.d.playlists = this.d.playlists.filter((p) => p.id !== id);
    this._changed("playlists");
  }

  /** Aggiunge brani in fondo (salta quelli già presenti). Restituisce quanti ne ha aggiunti. */
  addToPlaylist(id, tracks) {
    const p = this.playlist(id);
    if (!p) return 0;
    const have = new Set(p.tracks.map((t) => t.id));
    let n = 0;
    for (const t of tracks) {
      if (have.has(t.id)) continue;
      p.tracks.push(compact(t));
      have.add(t.id);
      n++;
    }
    p.updated = Date.now();
    this._changed("playlists");
    return n;
  }

  removeFromPlaylist(id, index) {
    const p = this.playlist(id);
    if (!p) return;
    p.tracks.splice(index, 1);
    p.updated = Date.now();
    this._changed("playlists");
  }

  moveInPlaylist(id, from, to) {
    const p = this.playlist(id);
    if (!p || to < 0 || to >= p.tracks.length) return;
    const [t] = p.tracks.splice(from, 1);
    p.tracks.splice(to, 0, t);
    p.updated = Date.now();
    this._changed("playlists");
  }

  // --- Podcast --- //
  isSubscribed(id) {
    return !!this.d.podcasts[id];
  }

  toggleSubscribe(pod) {
    if (this.d.podcasts[pod.id]) delete this.d.podcasts[pod.id];
    else {
      const { id, kind, title, author, art, feedUrl, channelId } = pod;
      this.d.podcasts[pod.id] = { id, kind, title, author, art, feedUrl, channelId, added: Date.now() };
    }
    this._changed("podcasts");
    return !!this.d.podcasts[pod.id];
  }

  get podcasts() {
    return Object.values(this.d.podcasts).sort((a, b) => b.added - a.added);
  }

  podcast(id) {
    return this.d.podcasts[id] || null;
  }

  episodeProgress(id) {
    return this.d.episodes[id] || null;
  }

  setEpisodeProgress(id, pos, dur) {
    const done = dur > 0 && pos >= dur - 30;
    this.d.episodes[id] = { pos: done ? 0 : Math.floor(pos), dur: Math.floor(dur || 0), done, at: Date.now() };
    this._changed("episodes");
  }

  markEpisode(id, done) {
    const e = this.d.episodes[id] || { pos: 0, dur: 0 };
    this.d.episodes[id] = { ...e, done, pos: 0, at: Date.now() };
    this._changed("episodes");
  }

  // --- Cronologia e ricerche --- //
  addHistory(track, context) {
    this.d.history = this.d.history.filter((h) => h.track.id !== track.id);
    this.d.history.unshift({ track: compact(track), context: context || null, at: Date.now() });
    this.d.history.length = Math.min(this.d.history.length, MAX_HISTORY);
    this._changed("history");
  }

  get history() {
    return this.d.history;
  }

  clearHistory() {
    this.d.history = [];
    this._changed("history");
  }

  /** Contesti ascoltati di recente (album, playlist, artisti), senza doppioni. */
  recentContexts(n = 8) {
    const out = [];
    const seen = new Set();
    for (const h of this.d.history) {
      const c = h.context;
      if (!c || !c.href || seen.has(c.href)) continue;
      seen.add(c.href);
      out.push({ ...c, cover: c.cover || h.track.cover });
      if (out.length >= n) break;
    }
    return out;
  }

  addSearch(q) {
    q = q.trim();
    if (!q) return;
    this.d.searches = [q, ...this.d.searches.filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(0, MAX_SEARCHES);
    this._changed("searches");
  }

  removeSearch(q) {
    this.d.searches = this.d.searches.filter((s) => s !== q);
    this._changed("searches");
  }

  get searches() {
    return this.d.searches;
  }

  // --- Generi in Home --- //
  get genres() {
    return this.d.settings.genres || [];
  }

  isGenreOn(name) {
    return this.genres.includes(name);
  }

  /** Aggiunge o toglie un genere dalla Home. Restituisce true se ora c'è. */
  toggleGenre(name) {
    const list = this.genres.filter((g) => g !== name);
    const on = list.length === this.genres.length;
    if (on) list.push(name);
    this.d.settings.genres = list;
    this._changed("genres");
    return on;
  }

  /** Sezione facoltativa della Home accesa/spenta. */
  setHomeSection(key, on) {
    this.d.settings.homeSections = { ...this.d.settings.homeSections, [key]: on };
    this._changed("home");
  }

  // --- Impostazioni --- //
  get settings() {
    return this.d.settings;
  }

  setSetting(k, v) {
    this.d.settings[k] = v;
    this._changed("settings");
  }

  // --- Copia di sicurezza --- //
  exportJson() {
    return JSON.stringify({ app: "sonika", exported: new Date().toISOString(), library: this.d }, null, 1);
  }

  /** Sostituisce la libreria con una copia esportata. */
  importJson(text) {
    const parsed = JSON.parse(text);
    const lib = parsed.library || parsed;
    if (!lib || typeof lib !== "object" || !Array.isArray(lib.playlists)) {
      throw new Error(tr("This file is not a Sonika library backup"));
    }
    this.d = { ...empty(), ...lib, settings: { ...DEFAULT_SETTINGS, ...(lib.settings || {}) } };
    this.flush();
    this.emit("change", "all");
  }
}
