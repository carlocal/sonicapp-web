/** Pagina album: copertina, brani (per disco), edizione, altre edizioni. */
import { h, mount, fmtLong, fmtDate } from "../../core/dom.js";
import { t, tn } from "../../core/i18n.js";
import { creditArtists, creditName, releaseGroupKindLabel, year } from "../../api/musicbrainz.js";
import { releaseGroupCover } from "../../api/coverart.js";
import { loadAlbum } from "../albums.js";
import { icon } from "../icons.js";
import { cover, openSheet, skeletonRows, trackRow } from "../components.js";
import { openExternal } from "./artist.js";

export async function albumView(app, ctx, root) {
  mount(root, h("div.hero", null, h("div.cover.big.sk")), skeletonRows(8));
  const a = await loadAlbum(app, { rgMbid: ctx.params.id || null, releaseMbid: ctx.params.release || null });
  if (!ctx.isCurrent()) return;
  const { rg, release, tracks, context } = a;
  const lib = app.library;
  ctx.setTitle(release.title);
  const total = tracks.reduce((s, t) => s + (t.duration || 0), 0);
  const artists = creditArtists(release["artist-credit"]);
  const date = (rg && rg["first-release-date"]) || release.date || "";
  const albumInfo = { mbid: rg ? rg.id : release.id, title: release.title, artist: creditName(release["artist-credit"]), cover: rg ? releaseGroupCover(rg.id) : a.context.cover, year: year(date) };

  const saveBtn = h("button.icon-btn", { "aria-label": t("Save to library") });
  const renderSave = () => {
    const on = lib.isAlbumSaved(albumInfo.mbid);
    mount(saveBtn, icon(on ? "heartFill" : "heart"));
    saveBtn.classList.toggle("on", on);
  };
  saveBtn.onclick = () => {
    app.toast(lib.toggleAlbum(albumInfo) ? t("Album saved to library") : t("Album removed from library"));
    renderSave();
  };
  renderSave();

  const more = () =>
    openSheet({
      head: { cover: albumInfo.cover, title: release.title, sub: albumInfo.artist },
      items: [
        { icon: "addList", label: t("Add to playlist"), onclick: () => app.pickPlaylist(tracks) },
        { icon: "plus", label: t("Add to queue"), onclick: () => { app.player.addToQueue(tracks); app.toast(t("Album added to queue")); } },
        ...(artists[0] && artists[0].mbid ? [{ icon: "user", label: t("Go to artist"), onclick: () => app.router.go(`/artist/${artists[0].mbid}`) }] : []),
        ...(rg && (rg.releases || []).length > 1 ? [{ icon: "disc", label: t("Other editions"), onclick: () => editions(app, rg, release) }] : []),
        { icon: "external", label: t("Open in MusicBrainz"), onclick: () => openExternal(`https://musicbrainz.org/release/${release.id}`) },
      ],
    });

  const multiDisc = (release.media || []).length > 1;
  const list = h("div.tracklist");
  let disc = null;
  tracks.forEach((tr, i) => {
    if (multiDisc && tr.disc !== disc) {
      disc = tr.disc;
      const m = release.media[disc - 1] || {};
      list.appendChild(h("div.disc-head", null, icon("disc"), t("Disc {n}", { n: disc }) + (m.title ? " · " + m.title : "")));
    }
    const sameArtist = tr.artist === albumInfo.artist;
    list.appendChild(
      trackRow(app, tr, {
        index: release.media && multiDisc ? positionInDisc(tracks, i) : i + 1,
        sub: sameArtist ? albumInfo.artist : tr.artist,
        onPlay: () => app.playTracks(tracks, i, context),
      }),
    );
  });

  const labels = [...new Set((release["label-info"] || []).map((l) => l.label && l.label.name).filter(Boolean))];
  mount(
    root,
    h(
      "div.hero",
      null,
      h("div.hero-bg", { style: { backgroundImage: `url("${a.cover}")` } }),
      cover(a.cover, release.title, { cls: "big", fallback: () => app.images.album(release.title, albumInfo.artist) }),
      h("div.hero-kicker", null, rg ? releaseGroupKindLabel(rg) : t("Album")),
      h("h1.hero-title", null, release.title),
      h(
        "div.hero-meta",
        null,
        artists.map((ar, i) => [i ? ", " : "", ar.mbid ? h("a", { href: `#/artist/${ar.mbid}` }, ar.name) : ar.name]),
        date ? [h("span.dim", null, "·"), year(date)] : null,
        [h("span.dim", null, "·"), tn(tracks.length, "1 track", "{n} tracks")],
        total ? [h("span.dim", null, "·"), fmtLong(total)] : null,
      ),
      h(
        "div.hero-actions",
        null,
        h("button.play-fab", { "aria-label": t("Play"), onclick: () => app.playTracks(tracks, 0, context, { shuffle: false }) }, icon("play")),
        h("button.icon-btn", { "aria-label": t("Shuffle"), onclick: () => app.playTracks(tracks, Math.floor(Math.random() * tracks.length), context, { shuffle: true }) }, icon("shuffle")),
        saveBtn,
        h("div.grow"),
        h("button.icon-btn", { "aria-label": t("More actions"), onclick: more }, icon("more")),
      ),
    ),
    tracks.length ? list : h("div.empty", null, t("MusicBrainz doesn't list the tracks of this edition.")),
    h(
      "div.album-foot",
      null,
      release.date ? h("div", null, fmtDate(release.date) || release.date) : null,
      labels.length ? h("div", null, "℗ " + labels.join(", ")) : null,
      h("div", null, [t("Edition"), release.country, (release.media || []).map((m) => m.format).filter(Boolean)[0], release.disambiguation].filter(Boolean).join(" · ")),
      h("div", null, t("Data: MusicBrainz · Cover: Cover Art Archive")),
    ),
  );
  app.refreshActive();
}

function positionInDisc(tracks, i) {
  let n = 0;
  for (let k = i; k >= 0 && tracks[k].disc === tracks[i].disc; k--) n++;
  return n;
}

function editions(app, rg, current) {
  const list = [...(rg.releases || [])].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  openSheet({
    head: { title: t("Editions"), sub: rg.title },
    items: list.slice(0, 40).map((r) => ({
      icon: r.id === current.id ? "check" : "disc",
      label: [r.title, r.date && year(r.date), r.country, r.disambiguation].filter(Boolean).join(" · "),
      onclick: () => app.router.go(`/release/${r.id}`),
    })),
  });
}
