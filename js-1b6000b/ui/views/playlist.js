/** Playlist personali e "Brani che ti piacciono". */
import { h, mount, fmtLong } from "../../core/dom.js";
import { t, tn } from "../../core/i18n.js";
import { icon } from "../icons.js";
import { cover, emptyState, openSheet, promptText, trackList } from "../components.js";

export async function playlistView(app, ctx, root) {
  const id = ctx.params.id;
  const lib = app.library;
  const isLiked = id === "liked";

  const render = () => {
    const pl = isLiked ? { id, name: t("Liked tracks"), tracks: lib.liked } : lib.playlist(id);
    if (!pl) return mount(root, h("div", { style: { paddingTop: "90px" } }, emptyState("note", t("Playlist not found"), t("It may have been deleted."))));
    ctx.setTitle(pl.name);
    const tracks = pl.tracks;
    const context = { type: isLiked ? "liked" : "playlist", title: pl.name, href: `/playlist/${id}`, cover: tracks[0] && tracks[0].cover };
    const total = tracks.reduce((s, t) => s + (t.duration || 0), 0);
    const covers = [...new Set(tracks.map((t) => t.cover).filter(Boolean))].slice(0, 4);
    const art = isLiked
      ? h("div.cover.big.liked-cover", null, icon("heartFill"))
      : covers.length >= 4
        ? h("div.cover.big.mosaic", null, covers.map((c) => cover(c, "", { kind: "playlist" })))
        : cover(covers[0] || null, pl.name, { cls: "big", kind: "playlist", fallback: tracks[0] ? () => app.images.track(tracks[0]) : null });

    const more = () =>
      openSheet({
        head: { title: pl.name, sub: tn(tracks.length, "1 track", "{n} tracks") },
        items: [
          { icon: "plus", label: t("Add to queue"), onclick: () => { app.player.addToQueue(tracks); app.toast(t("Tracks added to queue")); } },
          ...(isLiked
            ? []
            : [
                { icon: "edit", label: t("Rename"), onclick: async () => { const n = await promptText(t("Rename playlist"), pl.name); if (n) lib.renamePlaylist(id, n); } },
                { icon: "trash", label: t("Delete playlist"), danger: true, onclick: () => { lib.deletePlaylist(id); app.toast(t("Playlist deleted")); app.router.back(); } },
              ]),
        ],
      });

    mount(
      root,
      h(
        "div.hero",
        null,
        covers[0] ? h("div.hero-bg", { style: { backgroundImage: `url("${covers[0]}")` } }) : null,
        art,
        h("div.hero-kicker", null, t("Playlist")),
        h("h1.hero-title", null, pl.name),
        h("div.hero-meta", null, tn(tracks.length, "1 track", "{n} tracks"), total ? [h("span.dim", null, "·"), fmtLong(total)] : null),
        h(
          "div.hero-actions",
          null,
          tracks.length ? h("button.play-fab", { "aria-label": t("Play"), onclick: () => app.playTracks(tracks, 0, context, { shuffle: false }) }, icon("play")) : null,
          tracks.length ? h("button.icon-btn", { "aria-label": t("Shuffle"), onclick: () => app.playTracks(tracks, Math.floor(Math.random() * tracks.length), context, { shuffle: true }) }, icon("shuffle")) : null,
          h("div.grow"),
          h("button.icon-btn", { "aria-label": t("More actions"), onclick: more }, icon("more")),
        ),
      ),
      tracks.length
        ? trackList(app, tracks, context, { numbered: false, showCover: true, menu: { playlistId: id } })
        : emptyState(
            isLiked ? "heart" : "note",
            t("No tracks yet"),
            isLiked ? t("Tap ♡ on a track to find it here.") : t("From a track's ⋯ menu, choose \"Add to playlist\"."),
            h("a.btn", { href: "#/search" }, t("Search tracks")),
          ),
    );
    app.refreshActive();
  };

  render();
  const off = lib.on("change", (topic) => {
    if (!ctx.isCurrent()) return off();
    if (topic === "playlists" || topic === "liked" || topic === "all") render();
  });
}
