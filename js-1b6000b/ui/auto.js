/**
 * Android Auto (solo nell'app Android): l'auto mostra le cartelle Coda, Brani che ti piacciono,
 * Playlist e Artisti. L'elenco lo prepara la pagina e lo manda all'app ("auto-tree"); quando in
 * auto si sceglie qualcosa, l'app lo rimanda qui ("media-cmd" con cmd "playId" o "search").
 *
 * Id usati dall'app: queue/<posizione>, liked/<i>, playlist/<id>/<i>, artist/<mbid>.
 */
import * as native from "../core/native.js";
import { t } from "../core/i18n.js";
import { fromYtSong } from "../library/tracks.js";

const MAX = 100;

const item = (x) => ({ id: x.id, title: x.title || "", artist: x.artist || "", cover: x.cover || null });

/** Elenco per Android Auto (dati compatti). */
export function autoTree(app) {
  const lib = app.library;
  const p = app.player;
  return {
    queue: p.order.slice(0, MAX).map((i) => p.queue[i]).filter(Boolean).map(item),
    liked: lib.liked.slice(0, MAX).map(item),
    playlists: lib.playlists.slice(0, 30).map((pl) => ({ id: pl.id, name: pl.name, tracks: pl.tracks.slice(0, MAX).map(item) })),
    artists: lib.artists.slice(0, MAX).map((a) => ({ id: a.mbid, name: a.name, cover: a.image || null })),
  };
}

/** Avvia quello che è stato scelto in auto. */
export function playAutoId(app, id) {
  const lib = app.library;
  const p = app.player;
  const [kind, a, b] = String(id || "").split("/");
  if (kind === "queue") {
    const i = Number(a);
    if (i >= 0 && i < p.order.length) {
      p.pos = i;
      p._start(0);
      p.emit("queue");
    }
  } else if (kind === "liked") {
    if (lib.liked.length) app.playTracks(lib.liked, Number(a) || 0, { type: "liked", title: t("Liked tracks"), href: "/playlist/liked" });
  } else if (kind === "playlist") {
    const pl = lib.playlist(a);
    if (pl && pl.tracks.length) app.playTracks(pl.tracks, Number(b) || 0, { type: "playlist", title: pl.name, href: `/playlist/${pl.id}` });
  } else if (kind === "artist") {
    const ar = lib.artists.find((x) => x.mbid === a);
    if (ar) app.startRadio({ mbid: ar.mbid, name: ar.name });
  }
}

/** "Ok Google, metti … su Sonika": cerca su YouTube Music e suona i risultati. */
async function playSearch(app, query) {
  if (!query) return app.player.play();
  try {
    const songs = await app.yt.searchMusic(query, "songs");
    if (songs.length) app.playTracks(songs.slice(0, 20).map(fromYtSong), 0, { type: "search", title: query, href: `/search?q=${encodeURIComponent(query)}` });
    else app.toast(t("No tracks found"));
  } catch (e) {
    console.warn("[auto] ricerca non riuscita", e);
  }
}

export function wireAndroidAuto(app) {
  if (native.platform !== "android") return;
  let timer = 0;
  const send = () => {
    clearTimeout(timer);
    timer = setTimeout(() => native.send("auto-tree", { tree: autoTree(app) }), 1500);
  };
  native.ready().then((ok) => ok && send());
  app.library.on("change", send);
  app.player.on("queue", send);
  native.on("media-cmd", (m) => {
    if (m.cmd === "playId") playAutoId(app, m.id);
    else if (m.cmd === "search") playSearch(app, m.query);
  });
}
