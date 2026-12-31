/**
 * Home personalizzabile: all'inizio vuota. Mostra gli artisti che aggiungi, i generi se li
 * scegli e, solo se le accendi in "Personalizza", altre sezioni (ascolti recenti, playlist,
 * nuove uscite dei tuoi artisti, podcast). Niente classifiche né suggerimenti.
 */
import { h, mount } from "../../core/dom.js";
import { greeting, normalize } from "../../core/text.js";
import { caaCover } from "../../api/coverart.js";
import { t } from "../../core/i18n.js";
import { icon } from "../icons.js";
import { albumFallback, card, cover, scroller, section, skeletonCards, trackCover } from "../components.js";
import { ARTIST_VIEWS, artistCollection, openArtistViewSheet } from "../display.js";
import { genreTile } from "../genres.js";

export async function homeView(app, ctx, root) {
  const lib = app.library;
  const on = lib.settings.homeSections || {};
  root.append(
    h(
      "div.page-head.home-head",
      null,
      h("div", null, h("div.kicker", null, "Sonika"), h("h1.page-title", null, greeting())),
      h("a.btn.sm", { href: "#/home/edit" }, icon("edit"), t("Customize")),
    ),
  );

  const artists = lib.artists;
  const genres = lib.genres;
  const extras = ["recent", "playlists", "releases", "podcasts"].some((k) => on[k]);
  if (!artists.length && !genres.length && !extras) {
    root.append(
      h(
        "div.empty-console",
        null,
        h("div.orbit-mark", null, h("img", { src: "img/logo.svg", alt: "" })),
        h("div.t", null, t("Your Home is empty")),
        h("p", null, t("Add the artists you listen to: they'll show up here. If you like, add your music genres too.")),
        h("div.row", null, h("a.btn.primary", { href: "#/home/edit" }, icon("plus"), t("Add artists")), h("a.btn", { href: "#/genres" }, icon("note"), t("Add genres"))),
      ),
    );
    return;
  }

  // Artisti aggiunti, in verticale nella vista scelta (+ riquadro per aggiungerne altri)
  const artistsBox = h("div");
  const viewIcon = () => (ARTIST_VIEWS.find((v) => v.id === lib.settings.artistsView) || ARTIST_VIEWS[0]).icon;
  const sec = section(t("Your artists"), artistsBox, { onclick: () => openArtistViewSheet(app, drawArtists), icon: viewIcon(), label: t("View") });
  function drawArtists() {
    mount(artistsBox, artistCollection(app, artists, { addHref: "#/home/edit" }));
    const old = sec.querySelector(".section-head .link svg");
    if (old) old.replaceWith(icon(viewIcon()));
  }
  drawArtists();
  root.append(sec);

  if (genres.length) {
    root.append(section(t("Your genres"), h("div.tiles", null, genres.map((g) => genreTile(g))), { href: "/genres", label: t("Edit") }));
  }

  if (on.playlists) {
    const items = [
      h("a.quick", { href: "#/playlist/liked" }, h("div.cover.liked-cover", null, icon("heartFill")), h("span", null, t("Liked tracks"))),
      ...lib.playlists.map((p) => h("a.quick", { href: `#/playlist/${p.id}` }, p.tracks[0] ? trackCover(app, p.tracks[0]) : cover(null, p.name, { kind: "playlist" }), h("span", null, p.name))),
    ];
    root.append(section(t("Your playlists"), h("div.quick-grid", null, items)));
  }

  if (on.recent) {
    const recent = lib.recentContexts(12);
    if (recent.length) {
      root.append(section(t("Recently played"), scroller(recent.map((c) => card({ href: c.href, img: c.cover, title: c.title, sub: labelOf(c.type), round: c.type === "artist", kind: c.type === "artist" ? "artist" : c.type === "genre" ? "genre" : "album" })))));
    }
  }

  if (on.podcasts && lib.podcasts.length) {
    root.append(section(t("Your podcasts"), scroller(lib.podcasts.map((p) => card({ href: `/podcast/${encodeURIComponent(p.id)}`, img: p.art, title: p.title, sub: p.kind === "yt" ? t("YouTube channel") : p.author || t("Podcast"), kind: "podcast" }))), { href: "/podcasts", label: t("See all") }));
  }

  if (on.releases && artists.length) {
    const followed = new Set(artists.map((a) => a.mbid));
    const body = h("div", null, skeletonCards(5));
    const sec = section(t("New releases from your artists"), body);
    root.append(sec);
    try {
      const list = uniqueAlbums((await app.lb.freshReleases(30)).filter((r) => r.artist_mbids.some((m) => followed.has(m))), "release_name", "artist_credit_name");
      if (!ctx.isCurrent()) return;
      if (!list.length) return mount(body, h("p.dim", null, t("No releases in the last 30 days.")));
      mount(body, scroller(list.slice(0, 20).map((r) => albumCard(app, r.release_group_mbid, r.release_name, r.artist_credit_name, caaCover(r.caa_release_mbid, r.caa_id)))));
    } catch (e) {
      console.warn("[home] nuove uscite non disponibili", e);
      sec.remove();
    }
  }
}

/** Album senza doppioni (stesso titolo e artista con id diversi). */
export function uniqueAlbums(list, title, artist) {
  const seen = new Set();
  return list.filter((r) => {
    const k = normalize(r[title]) + "|" + normalize(r[artist]);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function albumCard(app, rgMbid, title, artist, img) {
  return card({ href: `/album/${rgMbid}`, img, title, sub: artist, onPlay: () => app.playAlbum(rgMbid), fallback: albumFallback(app, title, artist) });
}

export function labelOf(type) {
  return { album: t("Album"), playlist: t("Playlist"), artist: t("Artist"), radio: t("Radio"), genre: t("Genre"), podcast: t("Podcast"), liked: t("Playlist") }[type] || "";
}
