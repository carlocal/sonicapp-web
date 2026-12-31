/**
 * L'interfaccia: struttura (barra laterale, barra in basso, intestazione), cambio pagina,
 * tasto Indietro, menu dei brani e scelta della playlist.
 */
import { $, h, mount } from "../core/dom.js";
import * as native from "../core/native.js";
import { t, tn } from "../core/i18n.js";
import { icon } from "./icons.js";
import { albumFallback, artistFallback, cover, closeSheet, errorState, markActive, openSheet, promptText, toast } from "./components.js";
import { NowPlaying } from "./nowplaying.js";
import { fromLbMetadata } from "../library/tracks.js";
import { loadAlbum } from "./albums.js";

const TABS = [
  { id: "home", href: "/", label: "Home", icon: "home" },
  { id: "search", href: "/search", label: "Search", icon: "search" },
  { id: "library", href: "/library", label: "Library", icon: "library" },
  { id: "podcasts", href: "/podcasts", label: "Podcasts", icon: "podcast" },
];

export class App {
  /**
   * @param {object} deps  router, player, library, mb, lb, wiki, lyrics, yt, pods, resolver, cache
   */
  constructor(deps) {
    Object.assign(this, deps);
    this.renderToken = 0;
    this.toast = toast;
  }

  start() {
    this._buildChrome();
    this.np = new NowPlaying(this);
    this.router.on("route", (r) => this._render(r));
    this.player.on("track", () => this.refreshActive());
    this.player.on("state", () => this.refreshActive());
    this.library.on("change", (topic) => {
      if (["playlists", "liked", "artists", "albums", "podcasts", "all"].includes(topic)) this._renderSideLib();
      // La Home mostra artisti, generi e sezioni scelte: si ridisegna quando cambiano.
      const cur = this.router.current;
      if (cur && cur.route.id === "home" && ["artists", "genres", "home", "all"].includes(topic)) {
        clearTimeout(this._homeTimer);
        this._homeTimer = setTimeout(() => this._render({ ...cur, scrollY: window.scrollY }), 150);
      }
    });
    window.addEventListener("scroll", () => this._onScroll(), { passive: true });
    // iPhone: il primo tocco sblocca l'audio (podcast) per le partenze successive da codice.
    const unlock = () => this.player.audio.unlock();
    document.addEventListener("touchend", unlock, { once: true, capture: true });
    document.addEventListener("click", unlock, { once: true, capture: true });
    // Tasto Indietro di Android: il guscio chiede alla pagina se lo gestisce.
    window.sonicBack = () => this.back();
    native.on("lifecycle", (m) => {
      if (m.state === "background") {
        this.player.save();
        this.library.flush();
      }
    });
    this.player.restore();
    this.router.start();
    $("shell").hidden = false;
    $("tabbar").hidden = false;
    const boot = $("boot");
    boot.classList.add("gone");
    setTimeout(() => boot.remove(), 400);
  }

  /** Indietro: chiude prima menu e schermata di ascolto, poi torna alla pagina precedente. */
  back() {
    if (closeSheet()) return true;
    if (this.np.handleBack()) return true;
    return this.router.back();
  }

  // --- Struttura --- //
  _buildChrome() {
    mount(
      $("tabbar"),
      TABS.map((tab) => h("a.tab", { href: "#" + tab.href, dataset: { tab: tab.id } }, icon(tab.icon), t(tab.label))),
    );
    mount(
      $("side-nav"),
      TABS.map((tab) => h("a", { href: "#" + tab.href, dataset: { tab: tab.id } }, icon(tab.icon), t(tab.label))),
      h("a", { href: "#/settings", dataset: { tab: "settings" } }, icon("sliders"), t("Settings")),
    );
    mount($("btn-back"), icon("back"));
    $("btn-back").onclick = () => this.back();
    mount($("btn-settings"), icon("sliders"));
    $("btn-settings").onclick = () => this.router.go("/settings");
    this._renderSideLib();
  }

  _renderSideLib() {
    const lib = this.library;
    const items = [
      { href: "/playlist/liked", title: t("Liked tracks"), sub: tn(lib.liked.length, "1 track", "{n} tracks"), liked: true },
      ...lib.playlists.map((p) => ({ href: `/playlist/${p.id}`, title: p.name, sub: `${t("Playlist")} · ${tn(p.tracks.length, "1 track", "{n} tracks")}`, img: p.tracks[0] && p.tracks[0].cover, kind: "playlist" })),
      ...lib.artists.slice(0, 12).map((a) => ({ href: `/artist/${a.mbid}`, title: a.name, sub: t("Artist"), img: a.image, round: true, kind: "artist", fallback: artistFallback(this, a) })),
      ...lib.albums.slice(0, 12).map((a) => ({ href: `/album/${a.mbid}`, title: a.title, sub: a.artist, img: a.cover, fallback: albumFallback(this, a.title, a.artist) })),
    ];
    mount(
      $("side-lib"),
      h(
        "div.list",
        null,
        items.map((it) =>
          h(
            "a.list-item" + (it.round ? ".round" : ""),
            { href: "#" + it.href },
            it.liked ? h("div.cover.liked-cover", null, icon("heartFill")) : cover(it.img, it.title, { round: it.round, kind: it.kind, fallback: it.fallback }),
            h("div.grow", null, h("div.t", null, it.title), h("div.s", null, it.sub)),
          ),
        ),
      ),
    );
  }

  _onScroll() {
    $("topbar").classList.toggle("solid", window.scrollY > 120);
  }

  async _render({ route, params, query, scrollY }) {
    const token = ++this.renderToken;
    closeSheet();
    const tab = route.tab || null;
    document.querySelectorAll("[data-tab]").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
    const root = h("div");
    const view = $("view");
    view.className = "view" + (route.hero ? "" : " no-hero");
    mount(view, root);
    $("topbar-title").textContent = "";
    const isRoot = ["home", "search", "library", "podcasts"].includes(route.id);
    $("btn-back").style.visibility = isRoot ? "hidden" : "visible";
    $("btn-settings").style.visibility = route.id === "home" ? "visible" : "hidden";
    window.scrollTo(0, 0);
    this._onScroll();
    const ctx = {
      params,
      query,
      isCurrent: () => token === this.renderToken,
      setTitle: (t) => {
        if (token === this.renderToken) $("topbar-title").textContent = t;
      },
    };
    try {
      await route.view(this, ctx, root);
    } catch (e) {
      console.error("[app] pagina non caricata", e);
      if (token === this.renderToken) mount(root, h("div", { style: { paddingTop: "80px" } }, errorState(e, () => this._render({ route, params, query, scrollY: 0 }))));
    }
    if (token === this.renderToken && scrollY) requestAnimationFrame(() => window.scrollTo(0, scrollY));
  }

  /** Evidenzia il brano in riproduzione in tutte le righe visibili. */
  refreshActive() {
    document.querySelectorAll(".track[data-tid]").forEach((row) => markActive(this, row));
  }

  // --- Azioni comuni --- //
  playTracks(tracks, index, context, opts) {
    this.player.playList(tracks, index, context, opts);
  }

  /** Riproduce un album intero dalla sua scheda (copertina con ▶). */
  async playAlbum(rgMbid, opts = {}) {
    this.toast(t("Loading album…"));
    try {
      const a = await loadAlbum(this, { rgMbid });
      if (!a.tracks.length) return this.toast(t("No tracks for this album on MusicBrainz"));
      this.playTracks(a.tracks, 0, a.context, opts);
    } catch (e) {
      console.warn("[app] album non caricato", e);
      this.toast(t("MusicBrainz isn't responding, try again shortly"));
    }
  }

  /** Apre la pagina dell'artista di un brano (cercandolo per nome se manca l'id). */
  async openArtist(track, which = 0) {
    const a = (track.artists || [])[which] || { name: track.artist };
    if (a.mbid) return this.router.go(`/artist/${a.mbid}`);
    const name = a.name || track.artist;
    try {
      const found = await this.mb.searchArtistsAdvanced(`artist:"${name.replace(/"/g, "")}"`, 3);
      if (found.length) return this.router.go(`/artist/${found[0].id}`);
    } catch (e) {
      console.warn("[app] ricerca artista non riuscita", e);
    }
    this.router.go(`/search?q=${encodeURIComponent(name)}`);
  }

  /** Apre l'album di un brano. */
  async openAlbum(track) {
    if (track.albumMbid) return this.router.go(`/album/${track.albumMbid}`);
    if (track.releaseMbid) return this.router.go(`/release/${track.releaseMbid}`);
    if (!track.album) return this.toast(t("Album not available"));
    try {
      const q = `releasegroup:"${track.album.replace(/"/g, "")}" AND artist:"${(track.artist || "").replace(/"/g, "")}"`;
      const found = await this.mb.searchReleaseGroupsAdvanced(q, 3);
      if (found.length) return this.router.go(`/album/${found[0].id}`);
    } catch (e) {
      console.warn("[app] ricerca album non riuscita", e);
    }
    this.toast(t("Album not found on MusicBrainz"));
  }

  /**
   * Menu di un brano.
   * @param {object} track
   * @param {{playlistId?: string, index?: number}} [o]
   */
  trackMenu(track, o = {}) {
    const lib = this.library;
    const liked = lib.isLiked(track);
    const items = [
      { icon: liked ? "heartFill" : "heart", label: liked ? t("Remove from liked songs") : t("Like"), onclick: () => this.toast(lib.toggleLike(track) ? t("Added to liked songs") : t("Removed from liked songs")) },
      { icon: "addList", label: t("Add to playlist"), onclick: () => this.pickPlaylist([track]) },
      { icon: "queue", label: t("Play next"), onclick: () => { this.player.addNext(track); this.toast(t("Will play after this track")); } },
      { icon: "plus", label: t("Add to queue"), onclick: () => { this.player.addToQueue(track); this.toast(t("Added to queue")); } },
    ];
    if (track.kind === "music") {
      items.push({ icon: "user", label: t("Go to artist"), onclick: () => this.openArtist(track) });
      if (track.album || track.albumMbid || track.releaseMbid) items.push({ icon: "disc", label: t("Go to album"), onclick: () => this.openAlbum(track) });
      const seed = (track.artists || []).find((a) => a.mbid);
      if (seed) items.push({ icon: "radio", label: t("Track radio"), onclick: () => this.startRadio(seed, track) });
    } else if (track.podcastId) {
      items.push({ icon: "podcast", label: t("Go to podcast"), onclick: () => this.router.go(`/podcast/${encodeURIComponent(track.podcastId)}`) });
      const done = (lib.episodeProgress(track.id) || {}).done;
      items.push({ icon: "check", label: done ? t("Mark as unplayed") : t("Mark as played"), onclick: () => lib.markEpisode(track.id, !done) });
    }
    if (o.playlistId && o.playlistId !== "liked" && o.index != null) {
      items.push({ icon: "trash", label: t("Remove from this playlist"), danger: true, onclick: () => lib.removeFromPlaylist(o.playlistId, o.index) });
    }
    openSheet({ head: { cover: track.cover, title: track.title, sub: track.artist }, items });
  }

  /** Sceglie una playlist (o ne crea una) e ci aggiunge i brani. */
  pickPlaylist(tracks) {
    const lib = this.library;
    const add = (p) => {
      const n = lib.addToPlaylist(p.id, tracks);
      this.toast(n ? t("Added to \"{name}\"", { name: p.name }) : t("Already in \"{name}\"", { name: p.name }));
    };
    openSheet({
      head: { title: t("Add to playlist"), sub: tracks.length > 1 ? tn(tracks.length, "1 track", "{n} tracks") : tracks[0].title },
      items: [
        {
          icon: "plus",
          label: t("New playlist"),
          onclick: async () => {
            const name = await promptText(t("New playlist"), "", t("Create"));
            if (name) add(lib.createPlaylist(name));
          },
        },
        ...lib.playlists.map((p) => ({ icon: "note", label: p.name, onclick: () => add(p) })),
      ],
    });
  }

  /** Radio: brani di artisti simili a quello indicato. */
  async startRadio(artist, firstTrack = null) {
    this.toast(t("Preparing radio…"));
    try {
      const recs = await this.lb.artistRadio(artist.mbid, { similar: 15, perArtist: 3 });
      const mbids = recs.map((r) => r.recording_mbid).slice(0, 45);
      const meta = await this.lb.recordingMetadata(mbids);
      let tracks = mbids.filter((m) => meta[m]).map((m) => fromLbMetadata(m, meta[m]));
      tracks = tracks.sort(() => Math.random() - 0.5);
      if (firstTrack) tracks.unshift(firstTrack);
      if (!tracks.length) return this.toast(t("Radio not available for this artist"));
      this.playTracks(tracks, 0, { type: "radio", title: `${t("Radio")} · ${artist.name || ""}`, href: `/artist/${artist.mbid}` });
    } catch (e) {
      console.warn("[app] radio non disponibile", e);
      this.toast(t("Radio unavailable right now"));
    }
  }
}
