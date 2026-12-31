/**
 * Aspetto: dimensione del testo, vista degli artisti preferiti (griglia, schede, elenco,
 * compatta) e misura dei loghi. Le scelte sono nelle impostazioni della libreria
 * (textSize, artistsView, logoSize) e valgono subito.
 */
import { h } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { icon } from "./icons.js";
import { artistCover, openSheet } from "./components.js";

/** Dimensioni del testo: fattore applicato a tutti i caratteri (variabile CSS --fs). */
export const TEXT_SIZES = [
  { id: "s", label: "Small", scale: 0.9 },
  { id: "m", label: "Default", scale: 1 },
  { id: "l", label: "Large", scale: 1.12 },
  { id: "xl", label: "Extra large", scale: 1.25 },
];

/** Viste degli artisti preferiti (Home e Libreria). */
export const ARTIST_VIEWS = [
  { id: "grid", label: "Grid", icon: "viewGrid" },
  { id: "cards", label: "Cards", icon: "viewCards" },
  { id: "list", label: "List", icon: "viewList" },
  { id: "compact", label: "Compact", icon: "viewChips" },
];

/** Misura dei loghi degli artisti (ogni vista ha le sue tre misure, vedi app.css). */
export const LOGO_SIZES = [
  { id: "s", label: "Small" },
  { id: "m", label: "Medium" },
  { id: "l", label: "Large" },
];

const pick = (list, id, fallback) => (list.some((x) => x.id === id) ? id : fallback);

/** Applica la dimensione del testo a tutta la pagina. */
export function applyTextSize(id) {
  const size = TEXT_SIZES.find((x) => x.id === id) || TEXT_SIZES[1];
  document.documentElement.style.setProperty("--fs", String(size.scale));
}

/**
 * Pulsanti a scelta singola (come i tasti di un quadro comandi).
 * @param {{id: string, label: string, icon?: string}[]} options  etichette in inglese (tradotte qui)
 * @param {string} value
 * @param {(id: string) => void} onchange
 */
export function segmented(options, value, onchange) {
  const wrap = h("div.seg", { role: "radiogroup" });
  for (const o of options) {
    const b = h(
      "button.chip" + (o.id === value ? ".on" : ""),
      {
        type: "button",
        role: "radio",
        "aria-checked": String(o.id === value),
        onclick: () => {
          wrap.querySelectorAll("button").forEach((x) => {
            x.classList.toggle("on", x === b);
            x.setAttribute("aria-checked", String(x === b));
          });
          onchange(o.id);
        },
      },
      o.icon ? icon(o.icon) : null,
      t(o.label),
    );
    wrap.appendChild(b);
  }
  return wrap;
}

/**
 * Artisti preferiti nella vista scelta, sempre in verticale.
 * @param {object} app
 * @param {object[]} artists  [{mbid, name, image}]
 * @param {{addHref?: string|null}} [o]  riquadro "Aggiungi" in fondo
 */
export function artistCollection(app, artists, { addHref = null } = {}) {
  const s = app.library.settings;
  const mode = pick(ARTIST_VIEWS, s.artistsView, "grid");
  const size = pick(LOGO_SIZES, s.logoSize, "m");
  const href = (a) => `#/artist/${a.mbid}`;
  let items;
  if (mode === "list") {
    items = artists.map((a) =>
      h("a.list-item.round", { href: href(a) }, artistCover(app, a), h("div.grow", null, h("div.t", null, a.name), h("div.s", null, t("Artist"))), icon("right")),
    );
    if (addHref) items.push(h("a.list-item.round.acoll-add", { href: addHref }, h("div.cover.round.add-cover", null, icon("plus")), h("div.grow", null, h("div.t", null, t("Add artists")))));
  } else if (mode === "compact") {
    items = artists.map((a) => h("a.acoll-chip", { href: href(a) }, artistCover(app, a), h("span", null, a.name)));
    if (addHref) items.push(h("a.acoll-chip.acoll-add", { href: addHref }, h("div.cover.round.add-cover", null, icon("plus")), h("span", null, t("Add"))));
  } else {
    items = artists.map((a) =>
      h("a.acoll-item", { href: href(a) }, artistCover(app, a), h("div.acoll-name", null, a.name), mode === "cards" ? h("div.acoll-sub", null, t("Artist")) : null),
    );
    if (addHref) items.push(h("a.acoll-item.acoll-add", { href: addHref }, h("div.cover.round.add-cover", null, icon("plus")), h("div.acoll-name", null, t("Add"))));
  }
  return h(`div.acoll.acoll-${mode}.logo-${size}` + (mode === "list" ? ".list" : ""), null, items);
}

/** Menu per cambiare vista e misura dei loghi; onchange ridisegna dove serve. */
export function openArtistViewSheet(app, onchange) {
  const lib = app.library;
  const s = lib.settings;
  openSheet({
    head: { title: t("Favourite artists view") },
    body: h(
      "div.sheet-body",
      null,
      h("div.sheet-label", null, t("Layout")),
      segmented(ARTIST_VIEWS, pick(ARTIST_VIEWS, s.artistsView, "grid"), (v) => {
        lib.setSetting("artistsView", v);
        onchange();
      }),
      h("div.sheet-label", null, t("Logo size")),
      segmented(LOGO_SIZES, pick(LOGO_SIZES, s.logoSize, "m"), (v) => {
        lib.setSetting("logoSize", v);
        onchange();
      }),
    ),
  });
}
