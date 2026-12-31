/**
 * Funzioni pure sui testi: normalizzazione e somiglianza, usate per riconoscere su YouTube il
 * brano giusto di MusicBrainz e per scegliere il testo giusto su LRCLIB.
 */
import { t } from "./i18n.js";

const BRACKETS = /\s*[([{][^)\]}]*[)\]}]/g;

/** Minuscolo, senza accenti, punteggiatura e spazi doppi. */
export function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Titolo "pulito" per le ricerche: senza parentesi tipo "(Remastered 2011)" o "- Live". */
export function cleanTitle(s) {
  return String(s || "")
    .replace(BRACKETS, "")
    .replace(/\s+-\s+(remaster(ed)?|live|mono|stereo|single|radio edit|edit|version|bonus).*$/i, "")
    .trim();
}

/** Parole (normalizzate) di un testo. */
export function tokens(s) {
  return normalize(s).split(" ").filter(Boolean);
}

/**
 * Somiglianza tra 0 e 1: quante parole di `a` si trovano in `b` (pesate),
 * mediata con il verso opposto per non premiare titoli lunghissimi.
 */
export function similarity(a, b) {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  const sb = new Set(tb);
  const sa = new Set(ta);
  const ab = ta.filter((t) => sb.has(t)).length / ta.length;
  const ba = tb.filter((t) => sa.has(t)).length / tb.length;
  return 0.65 * ab + 0.35 * ba;
}

/** Durata in secondi da "3:45" o "1:02:03"; NaN se non riconosciuta. */
export function parseDuration(s) {
  if (typeof s === "number") return s;
  const str = String(s || "").trim();
  if (/^\d+$/.test(str)) return Number(str);
  const parts = str.split(":").map(Number);
  if (!parts.length || parts.some((n) => !isFinite(n))) return NaN;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** Hash breve e stabile di una stringa (per gli id degli episodi). */
export function hashString(s) {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/** Saluto in base all'ora. */
export function greeting(date = new Date()) {
  const hh = date.getHours();
  if (hh < 6) return t("Good night");
  if (hh < 13) return t("Good morning");
  if (hh < 18) return t("Good afternoon");
  return t("Good evening");
}

/** Iniziali per i segnaposto delle copertine. */
export function initials(name) {
  const t = String(name || "?").trim().split(/\s+/).filter(Boolean);
  return ((t[0] || "?")[0] + (t.length > 1 ? t[t.length - 1][0] : "")).toUpperCase();
}

/** Tinta (0-359) stabile per un nome, scelta tra blu, ciano, viola e verde acqua. */
export function coldHue(name) {
  const hues = [195, 205, 215, 225, 240, 255, 265, 180, 170];
  const n = parseInt(hashString(name || "x"), 36);
  return hues[n % hues.length];
}

// Coppie di colori anni '70 (manifesti spaziali, copertine di dischi): sfondo e accento.
const RETRO_PAIRS = [
  ["#c8361f", "#f0a030"], ["#1f6f68", "#d9b23f"], ["#7a3b1d", "#e8732a"], ["#2c4a6b", "#e8442e"],
  ["#5b2a45", "#f0a030"], ["#3f5a2a", "#e3c25a"], ["#b8541c", "#f1e6cf"], ["#16525e", "#3fb8a6"],
  ["#8a2c22", "#d9b23f"], ["#424a2c", "#c8361f"],
];

/** Coppia di colori retrò stabile per un nome. */
export function retroPair(name) {
  return RETRO_PAIRS[parseInt(hashString(name || "x"), 36) % RETRO_PAIRS.length];
}
