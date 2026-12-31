/** Scelta dei generi in Home, dall'elenco ufficiale dei generi di MusicBrainz. */
import { h, mount, debounce } from "../../core/dom.js";
import { t } from "../../core/i18n.js";
import { normalize } from "../../core/text.js";
import { icon } from "../icons.js";
import { section } from "../components.js";
import { CORE_GENRES, genreLabel, genreTile } from "../genres.js";

const MAX_RESULTS = 80;

export async function genresView(app, ctx, root) {
  const lib = app.library;
  let all = null; // elenco completo di MusicBrainz, quando arriva
  let query = "";

  const mine = h("div");
  const chips = h("div.chips.wrap");
  const status = h("p.dim", { style: { fontSize: "calc(12.5px * var(--fs))", margin: "8px 2px 0" } }, t("Loading the MusicBrainz genre list…"));
  const input = h("input", { type: "search", placeholder: t("Search MusicBrainz genres"), autocomplete: "off", enterKeyHint: "search" });
  input.addEventListener("input", debounce(() => { query = input.value.trim(); renderChips(); }, 200));

  root.append(
    h("div.page-head", null, h("h1.page-title", null, t("Genres")), h("p.page-sub", null, t("Choose the genres to show on Home. Tap one to play its radio and discover albums and artists."))),
    mine,
    section(t("Add genres"), h("div", null, h("div.search-field", null, icon("search"), input), status, chips)),
  );

  function toggle(g) {
    app.toast(lib.toggleGenre(g) ? t("{name} added to Home", { name: genreLabel(g) }) : t("{name} removed from Home", { name: genreLabel(g) }));
    renderMine();
    renderChips();
  }

  function renderMine() {
    const list = lib.genres;
    mount(
      mine,
      section(
        t("Your genres"),
        list.length
          ? h("div.tiles", null, list.map((g) => h("div.genre-item", null, genreTile(g), h("button.genre-x", { "aria-label": t("Remove {name}", { name: genreLabel(g) }), onclick: () => toggle(g) }, icon("close")))))
          : h("div.notice", null, t("No genres on Home: add some below.")),
      ),
    );
  }

  function renderChips() {
    let list;
    if (!query) {
      list = all ? CORE_GENRES.filter((g) => all.includes(g)) : CORE_GENRES;
    } else {
      const q = normalize(query);
      const src = all || CORE_GENRES;
      const starts = src.filter((g) => normalize(g).startsWith(q) || normalize(genreLabel(g)).startsWith(q));
      const has = src.filter((g) => !starts.includes(g) && (normalize(g).includes(q) || normalize(genreLabel(g)).includes(q)));
      list = [...starts, ...has].slice(0, MAX_RESULTS);
    }
    mount(
      chips,
      list.length
        ? list.map((g) => {
            const on = lib.isGenreOn(g);
            return h("button.chip" + (on ? ".on" : ""), { onclick: () => toggle(g), title: g }, on ? "✓ " : "+ ", genreLabel(g));
          })
        : h("span.dim", null, t("No genre with this name.")),
    );
  }

  renderMine();
  renderChips();
  try {
    all = await app.mb.allGenres();
    if (!ctx.isCurrent()) return;
    status.textContent = t("{n} genres in the MusicBrainz list. Type to search them all.", { n: all.length });
    renderChips();
  } catch (e) {
    console.warn("[genres] elenco MusicBrainz non disponibile", e);
    status.textContent = t("Full MusicBrainz list unreachable: showing the main genres for now.");
  }
}
