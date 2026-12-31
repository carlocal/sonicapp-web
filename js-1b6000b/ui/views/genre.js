/** Pagina di un genere: radio del genere, album e artisti (dai tag di MusicBrainz). */
import { h, mount } from "../../core/dom.js";
import { t } from "../../core/i18n.js";
import { shuffleInPlace } from "../../player/player.js";
import { icon } from "../icons.js";
import { artistFallback, card, emptyState, errorState, scroller, section, skeletonCards, skeletonRows, trackList } from "../components.js";
import { genreGradient, genreLabel, loadGenre } from "../genres.js";
import { genreArt } from "../genre-art.js";
import { albumCard } from "./home.js";

export async function genreView(app, ctx, root) {
  const name = ctx.params.name;
  const label = genreLabel(name);
  const lib = app.library;
  ctx.setTitle(label);
  let data = null;
  const context = { type: "genre", title: t("{name} Radio", { name: label }), href: `/genre/${encodeURIComponent(name)}` };

  const playRadio = () => {
    if (!data || !data.tracks.length) return app.toast(t("Tracks not ready yet"));
    app.playTracks(shuffleInPlace(data.tracks.slice()), 0, context);
  };

  const homeBtn = h("button.btn");
  const renderHome = () => {
    const on = lib.isGenreOn(name);
    homeBtn.classList.toggle("on", on);
    mount(homeBtn, icon(on ? "check" : "plus"), on ? t("On Home") : t("Add to Home"));
  };
  homeBtn.onclick = () => {
    app.toast(lib.toggleGenre(name) ? t("{name} added to Home", { name: label }) : t("{name} removed from Home", { name: label }));
    renderHome();
  };
  renderHome();

  const body = h("div", null, section(t("Albums"), skeletonCards(5)), section(t("Tracks"), skeletonRows(5)));
  const fill = async (fresh) => {
    mount(body, section(t("Albums"), skeletonCards(5)), section(t("Tracks"), skeletonRows(5)));
    try {
      data = await loadGenre(app, name, { fresh });
    } catch (e) {
      if (ctx.isCurrent()) mount(body, errorState(e, () => fill(true)));
      return;
    }
    if (!ctx.isCurrent()) return;
    if (!data.tracks.length) {
      return mount(body, emptyState("note", t("No tracks for this genre"), t("MusicBrainz still has few tracks with this tag.")));
    }
    const tracks = data.tracks.slice(0, 30);
    mount(
      body,
      data.albums.length ? section(t("Albums"), scroller(data.albums.slice(0, 24).map((a) => albumCard(app, a.mbid, a.title, a.artist, a.cover)))) : null,
      data.artists.length ? section(t("Artists"), scroller(data.artists.slice(0, 20).map((a) => card({ href: `/artist/${a.mbid}`, img: null, title: a.name, sub: t("Artist"), round: true, fallback: () => artistFallback(app, a)().then((img) => img || a.cover) })))) : null,
      section(t("Tracks"), trackList(app, tracks, context, { numbered: false, showCover: true, sub: (t) => [t.artist, t.album ? " · " + t.album : ""] })),
      h("p.dim", { style: { fontSize: "calc(12px * var(--fs))", margin: "18px 0 0" } }, t("Random selection of tracks tagged \"{name}\" on MusicBrainz. Tap ↻ for a new selection.", { name })),
    );
    app.refreshActive();
  };

  mount(
    root,
    h(
      "div.hero",
      null,
      h("div.hero-bg.genre-bg", { style: { background: genreGradient(name) } }),
      h("div.cover.big.genre-cover", { style: { background: genreGradient(name) } }, genreArt(name, "genre-art big")),
      h("div.hero-kicker", null, t("Genre")),
      h("h1.hero-title", null, label),
      h("div.hero-meta", null, label.toLowerCase() === name ? t("From MusicBrainz tags") : `${t("From MusicBrainz tags")} · ${name}`),
      h(
        "div.hero-actions",
        null,
        h("button.play-fab", { "aria-label": t("{name} Radio", { name: label }), onclick: playRadio }, icon("play")),
        homeBtn,
        h("div.grow"),
        h("button.icon-btn", { "aria-label": t("New selection"), onclick: () => fill(true) }, icon("repeat")),
      ),
    ),
    body,
  );
  await fill(false);
}
