/**
 * Piccoli aiuti per costruire il DOM senza framework.
 *
 * h("div.card", { onclick }, figli...) crea un elemento: classi dopo il punto, attributi e
 * gestori di eventi nell'oggetto, figli come nodi, stringhe o array (null/false vengono saltati).
 */
import { t, locale } from "./i18n.js";

/**
 * Crea un elemento.
 * @param {string} spec  tag con classi opzionali, es. "button.btn.primary"
 * @param {object|null} [attrs]  attributi, proprietà (es. value) e gestori "onxxx"
 * @param {...any} children  nodi, stringhe, numeri o array annidati
 * @returns {HTMLElement}
 */
export function h(spec, attrs, ...children) {
  const [tag, ...classes] = spec.split(".");
  const el = document.createElement(tag || "div");
  if (classes.length) el.className = classes.join(" ");
  if (attrs && (typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs);
    attrs = null;
  }
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className += (el.className ? " " : "") + v;
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
      else if (k === "html") el.innerHTML = v;
      else if (k === "dataset") Object.assign(el.dataset, v);
      else if (k in el && k !== "list" && typeof v !== "string") el[k] = v;
      else el.setAttribute(k, v === true ? "" : String(v));
    }
  }
  append(el, children);
  return el;
}

/** Aggiunge figli (anche annidati in array) a un elemento. */
export function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** Svuota un elemento e ci mette i figli indicati. */
export function mount(el, ...children) {
  el.textContent = "";
  return append(el, children);
}

export const $ = (id) => document.getElementById(id);

/** "3:07", "1:02:45" da secondi. */
export function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  sec = Math.floor(sec);
  const hh = Math.floor(sec / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  const ss = String(sec % 60).padStart(2, "0");
  return hh ? `${hh}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}

/** "1 h 12 min" / "42 min" da secondi, per le durate totali. */
export function fmtLong(sec) {
  if (!isFinite(sec) || sec <= 0) return "";
  const m = Math.round(sec / 60);
  if (m < 60) return t("{m} min", { m });
  return t("{h} hr {m} min", { h: Math.floor(m / 60), m: m % 60 });
}

/** Data breve in italiano: "12 mar 2024". */
export function fmtDate(d) {
  const date = d instanceof Date ? d : new Date(d);
  if (isNaN(date)) return "";
  return date.toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
}

/** Esegue fn al massimo una volta ogni ms millisecondi, con l'ultimo valore. */
export function debounce(fn, ms) {
  let t = 0;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
