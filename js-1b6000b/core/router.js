/**
 * Navigazione con l'indirizzo "#/percorso?parametri", come le pagine di un'app.
 * Ogni voce della cronologia ha un indice: così sappiamo se "Indietro" resta nell'app
 * (e ricordiamo la posizione dello scorrimento di ogni pagina).
 */
import { Emitter } from "./emitter.js";

export class Router extends Emitter {
  /**
   * @param {Array<{pattern: RegExp, keys?: string[], view: Function, tab?: string}>} routes
   */
  constructor(routes) {
    super();
    this.routes = routes;
    this.index = 0;
    this.scroll = new Map();
    this.current = null;
  }

  start() {
    if (!history.state || typeof history.state.i !== "number") {
      history.replaceState({ i: 0 }, "", location.hash || "#/");
    }
    this.index = history.state.i;
    window.addEventListener("popstate", (e) => {
      this.scroll.set(this.index, window.scrollY);
      this.index = e.state && typeof e.state.i === "number" ? e.state.i : 0;
      this._render(true);
    });
    // I link "#/..." passano dal router (così ogni pagina ha il suo indice).
    document.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest('a[href^="#/"]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      this.go(a.getAttribute("href").slice(1));
    });
    this._render(false);
  }

  /** Apre una pagina ("/artist/<id>"). */
  go(path) {
    if ("#" + path === location.hash) return;
    this.scroll.set(this.index, window.scrollY);
    this.index += 1;
    history.pushState({ i: this.index }, "", "#" + path);
    this._render(false);
  }

  /** Sostituisce la pagina attuale (es. nuova ricerca) senza aggiungere una voce. */
  replace(path) {
    history.replaceState({ i: this.index }, "", "#" + path);
    this._render(false, true);
  }

  canGoBack() {
    return this.index > 0;
  }

  /** Indietro dentro l'app; false se siamo già alla prima pagina. */
  back() {
    if (this.canGoBack()) {
      history.back();
      return true;
    }
    if (this.parse().path !== "/") {
      history.replaceState({ i: 0 }, "", "#/");
      this._render(false);
      return true;
    }
    return false;
  }

  /** Percorso e parametri dell'indirizzo attuale. */
  parse() {
    const raw = decodeURI(location.hash.replace(/^#/, "")) || "/";
    const [path, qs] = raw.split("?");
    const query = Object.fromEntries(new URLSearchParams(qs || ""));
    return { path: path || "/", query };
  }

  _render(restoreScroll, keepScroll) {
    const { path, query } = this.parse();
    for (const r of this.routes) {
      const m = path.match(r.pattern);
      if (!m) continue;
      const params = {};
      (r.keys || []).forEach((k, i) => (params[k] = m[i + 1] && decodeURIComponent(m[i + 1])));
      const scrollY = restoreScroll ? this.scroll.get(this.index) || 0 : keepScroll ? window.scrollY : 0;
      this.current = { route: r, params, query, path, scrollY };
      this.emit("route", this.current);
      return;
    }
    this.replace("/");
  }
}
