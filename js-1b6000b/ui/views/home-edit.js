/** Personalizza la Home: artisti da aggiungere o togliere, generi, sezioni facoltative. */
import { h, mount, debounce } from "../../core/dom.js";
import { t, tn } from "../../core/i18n.js";
import { icon } from "../icons.js";
import { artistCover, section, switchEl } from "../components.js";

// Testi in inglese, tradotti con t() al momento del disegno.
const SECTIONS = [
  ["playlists", "Your playlists", "Liked tracks and playlists"],
  ["recent", "Recently played", "Albums, playlists and artists you played recently"],
  ["releases", "New releases from your artists", "Albums released in the last 30 days"],
  ["podcasts", "Your podcasts", "The podcasts you've enabled"],
];

/** Foto di un artista appena aggiunto (MusicBrainz → Wikidata), in background. */
export function fetchArtistImage(app, mbid) {
  app.mb
    .artist(mbid)
    .then((full) => app.wiki.artistInfo(full))
    .then((info) => info.image && app.library.updateArtist(mbid, { image: info.image }))
    .catch((e) => console.warn("[home] foto artista non disponibile", e));
}

export async function homeEditView(app, ctx, root) {
  const lib = app.library;
  ctx.setTitle(t("Customize Home"));
  const input = h("input", { type: "search", placeholder: t("Search for an artist to add"), autocomplete: "off", enterKeyHint: "search" });
  const results = h("div.list");
  const mine = h("div");
  let token = 0;

  const toggle = (a) => {
    const on = lib.toggleFollow(a);
    app.toast(on ? t("{name} added to Home", { name: a.name }) : t("{name} removed from Home", { name: a.name }));
    if (on && !a.image) fetchArtistImage(app, a.mbid);
    renderMine();
    search();
  };

  const row = (a, on) =>
    h(
      "div.list-item.round",
      null,
      artistCover(app, a),
      h("div.grow", null, h("div.t", null, a.name), h("div.s", null, a.sub || t("Artist"))),
      h("button.btn.sm" + (on ? ".on" : ""), { onclick: () => toggle(a) }, icon(on ? "check" : "plus"), on ? t("In Home") : t("Add")),
    );

  function renderMine() {
    const list = lib.artists;
    mount(
      mine,
      section(
        t("Artists in Home ({n})", { n: list.length }),
        list.length
          ? h("div.list", null, list.map((a) => h("div.list-item.round", null, artistCover(app, a), h("div.grow", null, h("a.t", { href: `#/artist/${a.mbid}` }, a.name)), h("button.icon-btn.sm", { "aria-label": t("Remove {name}", { name: a.name }), onclick: () => toggle(a) }, icon("close")))))
          : h("p.dim", null, t("None yet: search for them above, or tap \"Follow\" on an artist's page.")),
      ),
    );
  }

  async function search() {
    const q = input.value.trim();
    const my = ++token;
    if (q.length < 2) return mount(results);
    mount(results, h("p.dim", null, t("Searching MusicBrainz…")));
    try {
      const list = await app.mb.searchArtists(q, 8);
      if (my !== token || !ctx.isCurrent()) return;
      const type = { Person: t("Artist"), Group: t("Group"), Orchestra: t("Orchestra"), Choir: t("Choir") };
      mount(
        results,
        list.length
          ? list.map((a) => row({ mbid: a.id, name: a.name, sub: [type[a.type] || t("Artist"), a.disambiguation || a.area?.name].filter(Boolean).join(" · ") }, lib.isFollowing(a.id)))
          : h("p.dim", null, t("No artists with this name.")),
      );
    } catch (e) {
      if (my === token) mount(results, h("p.dim", null, t("MusicBrainz isn't responding, try again shortly.")));
    }
  }
  input.addEventListener("input", debounce(search, 450));

  mount(
    root,
    h("div.page-head", null, h("div.kicker", null, "Настройка · " + t("Customize")), h("h1.page-title", null, t("Your Home")), h("p.page-sub", null, t("It starts out empty: you choose what to see."))),
    section(t("Add artists"), h("div", null, h("div.search-field", null, icon("search"), input), results)),
    mine,
    section(
      t("Genres"),
      h("a.list-item", { href: "#/genres" }, h("div.cover.add-cover", null, icon("note")), h("div.grow", null, h("div.t", null, lib.genres.length ? tn(lib.genres.length, "1 genre in Home", "{n} genres in Home") : t("No genres")), h("div.s", null, t("Choose from the MusicBrainz list"))), icon("right")),
    ),
    h(
      "div.settings-group",
      null,
      h("h3", null, t("Other sections")),
      SECTIONS.map(([key, title, sub]) =>
        h("div.setting", null, h("div.grow", null, h("div.t", null, t(title)), h("div.s", null, t(sub))), switchEl(!!(lib.settings.homeSections || {})[key], (v) => lib.setHomeSection(key, v))),
      ),
    ),
  );
  renderMine();
  setTimeout(() => !lib.artists.length && input.focus(), 120);
}
