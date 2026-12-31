/**
 * Lingua dell'interfaccia: inglese (predefinita) o italiano.
 *
 * I testi nel codice sono scritti in inglese e passano da t(); le traduzioni italiane sono nei file
 * web/js/i18n/it-*.js, dove la chiave è il testo inglese esatto. Se una traduzione manca resta
 * l'inglese. La scelta è salvata su questo dispositivo (Impostazioni → Language) e vale dal
 * caricamento successivo della pagina.
 *
 *   t("Settings")                          → "Impostazioni"
 *   t("Added {n} artists", { n: 3 })       → "3 artisti aggiunti"
 *   tn(n, "1 track", "{n} tracks")         → singolare/plurale, poi tradotto
 */
import itShell from "../i18n/it-shell.js";
import itViews from "../i18n/it-views.js";
import itPages from "../i18n/it-pages.js";
import itCore from "../i18n/it-core.js";
import itStatic from "../i18n/it-static.js";
import itDisplay from "../i18n/it-display.js";
import itSpotify from "../i18n/it-spotify.js";
import itFeatures from "../i18n/it-features.js";

const KEY = "sonika:lang";
const DICTS = { it: { ...itStatic, ...itCore, ...itShell, ...itPages, ...itViews, ...itDisplay, ...itSpotify, ...itFeatures } };

/** Lingue disponibili, con il nome scritto nella lingua stessa. */
export const LANGS = [
  { code: "en", name: "English" },
  { code: "it", name: "Italiano" },
];

let current = readLang();

function readLang() {
  try {
    const v = localStorage.getItem(KEY);
    return LANGS.some((l) => l.code === v) ? v : "en";
  } catch {
    return "en";
  }
}

/** Codice della lingua attuale: "en" o "it". */
export function lang() {
  return current;
}

/** Lingua per date e numeri (Intl / toLocaleString). */
export function locale() {
  return current === "it" ? "it-IT" : "en-GB";
}

/** Cambia lingua e la ricorda (la pagina va ricaricata per ridisegnare tutto). */
export function setLang(code) {
  if (!LANGS.some((l) => l.code === code)) return;
  current = code;
  try {
    localStorage.setItem(KEY, code);
  } catch {
    /* archivio non disponibile: vale fino alla chiusura */
  }
  document.documentElement.lang = code;
}

/**
 * Traduce un testo inglese nella lingua attuale e sostituisce i segnaposto {nome}.
 * @param {string} text  testo inglese (è anche la chiave delle traduzioni)
 * @param {object} [vars]
 */
export function t(text, vars) {
  const dict = DICTS[current];
  const s = dict && Object.prototype.hasOwnProperty.call(dict, text) ? dict[text] : text;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m)) : s;
}

/**
 * Singolare o plurale secondo n, poi tradotto; {n} vale n.
 * @param {number} n
 * @param {string} one    es. "1 track"
 * @param {string} other  es. "{n} tracks"
 * @param {object} [vars]
 */
export function tn(n, one, other, vars) {
  return t(n === 1 ? one : other, { n, ...vars });
}

/** Testi fissi di index.html: data-i18n (testo) e data-i18n-aria (aria-label). */
export function translateDom(root = document) {
  document.documentElement.lang = current;
  root.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.getAttribute("data-i18n"))));
  root.querySelectorAll("[data-i18n-aria]").forEach((el) => el.setAttribute("aria-label", t(el.getAttribute("data-i18n-aria"))));
}

/** Solo per i test: imposta la lingua senza salvarla. */
export function _setLangForTest(code) {
  current = code;
}
