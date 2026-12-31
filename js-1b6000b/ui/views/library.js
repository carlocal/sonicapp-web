/** Libreria: playlist, artisti seguiti, album salvati, cronologia. */
import { h, mount } from "../../core/dom.js";
import { t, tn } from "../../core/i18n.js";
import { icon } from "../icons.js";
import { albumFallback, cover, emptyState, promptText, trackList } from "../components.js";
import { ARTIST_VIEWS, artistCollection, openArtistViewSheet } from "../display.js";
import { profileLink, shareLink } from "../../core/share.js";
import { canBypassCors } from "../../core/net.js";
import { fetchSpotifyList, parseSpotifyLink } from "../../api/spotify.js";
import { fromSpotify } from "../../library/tracks.js";

/** Condivide artisti seguiti e/o podcast attivati con un link. */
export async function shareProfile(app, opts) {
  const lib = app.library;
  const url = await profileLink(lib, opts);
  const name = lib.settings.profileName;
  const what = opts.artists && opts.podcasts ? t("artists and podcasts") : opts.artists ? t("artists") : t("podcasts");
  const title = name ? t("Sonika · {name}'s {what}", { name, what }) : `Sonika · ${what}`;
  await shareLink({ title, text: t("My {what} on Sonika: open them and add them with one tap.", { what }), url }, app.toast);
}

/** Importa una playlist o un album pubblico di Spotify come nuova playlist, poi la apre. */
async function importFromSpotify(app, ctx) {
  if (!canBypassCors()) {
    app.toast(t("Importing from Spotify works in the Sonika app for Android or iPhone (or with a personal proxy, see Settings)"));
    return;
  }
  const ask = promptText(t("Paste a Spotify playlist or album link"), "", t("Import"));
  // promptText è pensato per i nomi (max 80 caratteri): qui serve spazio per link lunghi.
  const input = document.querySelector("#sheet input");
  if (input) Object.assign(input, { maxLength: 500, placeholder: "https://open.spotify.com/playlist/…", inputMode: "url", autocomplete: "off" });
  const text = await ask;
  if (!text) return;
  const ref = parseSpotifyLink(text);
  if (!ref) {
    app.toast(t("This is not a Spotify playlist or album link"));
    return;
  }
  app.toast(t("Importing…"));
  try {
    const list = await fetchSpotifyList(ref);
    const lib = app.library;
    const base = list.name || t("Spotify playlist");
    const name = ref.type === "album" && list.owner ? `${base} · ${list.owner}` : base;
    const p = lib.createPlaylist(name);
    const n = lib.addToPlaylist(p.id, list.tracks.map(fromSpotify));
    app.toast(
      list.truncated
        ? tn(n, "1 track imported (Spotify only shows the first {max})", "{n} tracks imported (Spotify only shows the first {max})", { max: list.tracks.length })
        : tn(n, "1 track imported", "{n} tracks imported"),
    );
    if (ctx.isCurrent()) app.router.go(`/playlist/${p.id}`);
  } catch (e) {
    app.toast((e && e.message) || t("Import from Spotify failed"));
  }
}

const TABS = [
  ["playlists", "Playlists"],
  ["artists", "Artists"],
  ["albums", "Albums"],
  ["history", "History"],
];

export async function libraryView(app, ctx, root) {
  const lib = app.library;
  let tab = ctx.query.t || "playlists";
  const chips = h("div.chips");
  const body = h("div", { style: { marginTop: "10px" } });
  root.append(h("div.page-head", null, h("h1.page-title", null, t("Your library"))), chips, body);

  const item = (href, img, title, sub, { round = false, liked = false, kind = round ? "artist" : "album", fallback = null } = {}) =>
    h(
      "a.list-item" + (round ? ".round" : ""),
      { href: "#" + href },
      liked ? h("div.cover.liked-cover", null, icon("heartFill")) : cover(img, title, { round, kind, fallback }),
      h("div.grow", null, h("div.t", null, title), h("div.s", null, sub)),
      icon("right"),
    );

  const render = () => {
    mount(chips, TABS.map(([id, label]) => h("button.chip" + (id === tab ? ".on" : ""), { onclick: () => { tab = id; history.replaceState(history.state, "", `#/library?t=${id}`); render(); } }, t(label))));
    if (tab === "playlists") {
      mount(
        body,
        h(
          "div.list",
          null,
          h(
            "button.list-item",
            {
              onclick: async () => {
                const name = await promptText(t("New playlist"), "", t("Create"));
                if (name) app.router.go(`/playlist/${lib.createPlaylist(name).id}`);
              },
            },
            h("div.cover", { style: { display: "flex", alignItems: "center", justifyContent: "center", background: "var(--surface-2)" } }, icon("plus")),
            h("div.grow", { style: { textAlign: "left" } }, h("div.t", null, t("Create playlist"))),
          ),
          h(
            "button.list-item",
            { onclick: () => importFromSpotify(app, ctx) },
            h("div.cover", { style: { display: "flex", alignItems: "center", justifyContent: "center", background: "var(--surface-2)" } }, icon("download")),
            h("div.grow", { style: { textAlign: "left" } }, h("div.t", null, t("Import from Spotify")), h("div.s", null, t("Public playlist or album link"))),
          ),
          item("/playlist/liked", null, t("Liked tracks"), `${t("Playlist")} · ${tn(lib.liked.length, "1 track", "{n} tracks")}`, { liked: true }),
          lib.playlists.map((p) => item(`/playlist/${p.id}`, p.tracks[0] && p.tracks[0].cover, p.name, `${t("Playlist")} · ${tn(p.tracks.length, "1 track", "{n} tracks")}`, { kind: "playlist", fallback: p.tracks[0] ? () => app.images.track(p.tracks[0]) : null })),
        ),
      );
    } else if (tab === "artists") {
      const list = lib.artists;
      mount(
        body,
        list.length
          ? [
              h(
                "div.btn-row",
                { style: { marginBottom: "12px" } },
                h("button.btn", { onclick: () => shareProfile(app, { artists: true, podcasts: false }) }, icon("share"), t("Share my artists")),
                h("button.btn", { onclick: () => openArtistViewSheet(app, render) }, icon((ARTIST_VIEWS.find((v) => v.id === lib.settings.artistsView) || ARTIST_VIEWS[0]).icon), t("View")),
              ),
              artistCollection(app, list),
            ]
          : emptyState("user", t("No followed artists"), t("Open an artist's page and tap \"Follow\".")),
      );
    } else if (tab === "albums") {
      const list = lib.albums;
      mount(body, list.length ? h("div.list", null, list.map((a) => item(`/album/${a.mbid}`, a.cover, a.title, [a.artist, a.year].filter(Boolean).join(" · "), { fallback: albumFallback(app, a.title, a.artist) }))) : emptyState("disc", t("No saved albums"), t("Tap ♡ on an album page to save it here.")));
    } else {
      const tracks = lib.history.map((x) => x.track);
      mount(
        body,
        tracks.length
          ? [
              trackList(app, tracks, { type: "history", title: t("History"), href: "/library?t=history" }, { numbered: false, showCover: true }),
              h("button.btn.ghost", { style: { marginTop: "12px" }, onclick: () => { lib.clearHistory(); render(); } }, icon("trash"), t("Clear history")),
            ]
          : emptyState("clock", t("No recent listening"), t("Tracks you play will appear here.")),
      );
      app.refreshActive();
    }
  };
  render();
  const off = lib.on("change", (topic) => {
    if (!ctx.isCurrent()) return off();
    if (["playlists", "liked", "artists", "albums", "all"].includes(topic) || (topic === "history" && tab === "history")) render();
  });
}
