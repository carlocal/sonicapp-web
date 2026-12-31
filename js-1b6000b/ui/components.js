/**
 * Pezzi d'interfaccia riusati da tutte le pagine: copertine, schede, righe dei brani,
 * sezioni scorrevoli, menu dal basso, finestre di testo, stati vuoti.
 */
import { h, fmtTime, mount } from "../core/dom.js";
import { retroPair } from "../core/text.js";
import { t } from "../core/i18n.js";
import { icon } from "./icons.js";

const KIND_ICON = { artist: "user", album: "disc", track: "disc", podcast: "podcast", playlist: "note", genre: "radio" };

// Le immagini di riserva si cercano solo quando il riquadro entra nello schermo.
const lazyJobs = new WeakMap();
const lazyObserver =
  "IntersectionObserver" in window
    ? new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            lazyObserver.unobserve(e.target);
            const job = lazyJobs.get(e.target);
            lazyJobs.delete(e.target);
            if (job) job();
          }
        },
        { rootMargin: "200px" },
      )
    : null;

function whenVisible(el, job) {
  if (!lazyObserver) return job();
  lazyJobs.set(el, job);
  lazyObserver.observe(el);
}

/**
 * Copertina / foto. Mentre carica (o se proprio non c'è) mostra un'illustrazione, mai le iniziali.
 * @param {string|null} url
 * @param {string} name  per il colore del segnaposto
 * @param {{round?: boolean, iconName?: string, cls?: string, kind?: string, fallback?: () => Promise<string|null>}} [o]
 *   fallback: cerca un'altra immagine se `url` manca o non si carica (es. foto da Wikidata/YouTube)
 */
export function cover(url, name, { round = false, iconName = null, cls = "", kind = "album", fallback = null } = {}) {
  const [bg, fg] = retroPair(name || "");
  const ph = h(
    "div.ph",
    { style: { background: `radial-gradient(circle at 78% 22%, ${fg} 0 18%, transparent 19%), linear-gradient(160deg, ${bg}, #1b1511)`, color: "#f1e6cf" } },
    icon(iconName || KIND_ICON[kind] || "disc"),
  );
  const el = h("div.cover" + (cls ? "." + cls : ""), round ? { class: "round" } : null, ph);
  let triedFallback = false;
  const useFallback = () => {
    if (triedFallback || !fallback) return;
    triedFallback = true;
    whenVisible(el, () => {
      Promise.resolve()
        .then(fallback)
        .then((u) => u && u !== url && setImg(u))
        .catch(() => {});
    });
  };
  const setImg = (src) => {
    const img = h("img", { alt: "", loading: "lazy", decoding: "async", referrerPolicy: "no-referrer" });
    img.onload = () => img.classList.add("ok");
    img.onerror = () => {
      img.remove();
      useFallback();
    };
    img.src = src;
    el.querySelectorAll("img").forEach((old) => old.remove());
    el.appendChild(img);
  };
  if (url) setImg(url);
  else useFallback();
  return el;
}

/** Ricerca della foto di un artista (Wikidata → canale YouTube → album); la salva se lo segui. */
export function artistFallback(app, a) {
  return () =>
    app.images.artist(a.mbid, a.name).then((img) => {
      if (img && a.mbid && app.library.isFollowing(a.mbid)) app.library.updateArtist(a.mbid, { image: img });
      return img;
    });
}

/** Foto di un artista con ricerca automatica se manca (vedi api/images.js). */
export function artistCover(app, a, opts = {}) {
  return cover(a.image || null, a.name, { round: true, kind: "artist", ...opts, fallback: artistFallback(app, a) });
}

/** Copertina di riserva di un album (YouTube Music). */
export function albumFallback(app, title, artist) {
  return () => app.images.album(title, artist);
}

/** Scheda (album, artista, playlist, podcast) con pulsante "riproduci" opzionale. */
export function card({ href, img, title, sub, round = false, onPlay = null, iconName = null, kind = round ? "artist" : "album", fallback = null }) {
  const el = h(
    "a.card" + (round ? ".round" : ""),
    { href: "#" + href },
    cover(img, title, { round, iconName, kind, fallback }),
    h("div.card-title", null, title),
    sub ? h("div.card-sub", null, sub) : null,
  );
  if (onPlay) {
    el.appendChild(
      h("button.card-play", {
        "aria-label": t("Play"),
        onclick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          onPlay();
        },
      }, icon("play")),
    );
  }
  return el;
}

/**
 * Sezione con titolo e, a destra, un link ("Mostra tutto") o un pulsante.
 * @param {{href?: string, onclick?: Function, label?: string, icon?: string}|null} more
 */
export function section(title, body, more = null) {
  const action = !more
    ? null
    : more.onclick
      ? h("button.link", { type: "button", onclick: more.onclick }, more.icon ? icon(more.icon) : null, more.label)
      : h("a", { href: "#" + more.href }, more.label || t("Show all"));
  return h("section.section", null, h("div.section-head", null, h("h2", null, title), action), body);
}

export const scroller = (items) => h("div.scroller", null, items);
export const grid = (items) => h("div.grid", null, items);

/** Indicatore animato del brano in riproduzione. */
export function eq(paused) {
  return h("span.eq" + (paused ? ".paused" : ""), null, h("i"), h("i"), h("i"));
}

/**
 * Riga di un brano.
 * @param {object} app
 * @param {object} track
 * @param {object} [o]
 * @param {number|null} [o.index]   numero mostrato a sinistra (se niente copertina)
 * @param {boolean} [o.showCover]
 * @param {Function} o.onPlay
 * @param {object} [o.menu]        opzioni per il menu del brano (playlistId, index...)
 * @param {Node|string} [o.sub]    riga sotto il titolo (predefinito: artista)
 */
export function trackRow(app, track, { index = null, showCover = false, onPlay, menu = {}, sub = null, extra = null } = {}) {
  const left = showCover ? trackCover(app, track) : h("div.track-num", null, index != null ? String(index) : "");
  const row = h(
    "div.track" + (showCover ? ".with-cover" : ""),
    { dataset: { tid: track.id, num: index != null ? String(index) : "" }, onclick: onPlay },
    left,
    h("div.track-main", null, h("div.track-title", null, track.title), h("div.track-sub", null, sub != null ? sub : track.artist), extra),
    h("span.track-dur", null, track.duration ? fmtTime(track.duration) : ""),
    h("button.icon-btn.sm", {
      "aria-label": t("More actions"),
      onclick: (e) => {
        e.stopPropagation();
        app.trackMenu(track, menu);
      },
    }, icon("more")),
  );
  markActive(app, row);
  return row;
}

/** Copertina di un brano o episodio, con copertina di riserva da YouTube Music. */
export function trackCover(app, t, opts = {}) {
  const kind = t.kind === "episode" ? "podcast" : "track";
  return cover(t.cover || null, t.album || t.title, { kind, ...opts, fallback: t.kind === "episode" && !t.videoId ? null : () => app.images.track(t) });
}

/** Aggiorna l'evidenziazione del brano in riproduzione in una riga. */
export function markActive(app, row) {
  const cur = app.player.current();
  const on = !!cur && row.dataset.tid === cur.id;
  row.classList.toggle("active", on);
  const num = row.querySelector(".track-num");
  if (!num) return;
  if (on) mount(num, eq(app.player.status !== "playing"));
  else if (num.firstChild && num.firstChild.nodeType === 1) mount(num, row.dataset.num || "");
}

/** Elenco di brani con riproduzione dall'elemento toccato. */
export function trackList(app, tracks, context, { numbered = true, showCover = false, menu = {}, sub = null } = {}) {
  return h(
    "div.tracklist",
    null,
    tracks.map((t, i) =>
      trackRow(app, t, {
        index: numbered ? i + 1 : null,
        showCover,
        sub: sub ? sub(t) : null,
        menu: { ...menu, index: i },
        onPlay: () => app.playTracks(tracks, i, context),
      }),
    ),
  );
}

// --- Attese e stati vuoti --- //
export function skeletonRows(n = 6) {
  return h(
    "div.tracklist",
    null,
    Array.from({ length: n }, () =>
      h("div.track.with-cover", null, h("div.sk", { style: { width: "46px", height: "46px" } }), h("div", null, h("div.sk.sk-line", { style: { width: "60%" } }), h("div.sk.sk-line", { style: { width: "35%" } })), h("span"), h("span")),
    ),
  );
}

export function skeletonCards(n = 6, round = false) {
  return scroller(
    Array.from({ length: n }, () =>
      h("div.card", null, h("div.sk", { style: { width: "100%", aspectRatio: "1", borderRadius: round ? "50%" : "10px" } }), h("div.sk.sk-line", { style: { width: "80%", marginTop: "10px" } })),
    ),
  );
}

export function spinnerBlock() {
  return h("div", { style: { display: "flex", justifyContent: "center", padding: "40px 0" } }, h("div.spinner"));
}

export function emptyState(iconName, title, text, action = null) {
  return h("div.empty", null, icon(iconName), h("div.t", null, title), text ? h("div", null, text) : null, action);
}

/** Messaggio d'errore con "Riprova". */
export function errorState(err, retry) {
  const msg = err && err.message ? err.message : String(err || t("Error"));
  return emptyState("info", t("Something went wrong"), msg, retry ? h("button.btn", { onclick: retry }, t("Try again")) : null);
}

// --- Menu dal basso --- //
let sheetClose = null;

/**
 * Apre un menu dal basso.
 * @param {{head?: {cover?: string, title: string, sub?: string}, items?: Array<{icon, label, onclick, danger?}>, body?: Node}} o
 * @returns {() => void} chiusura
 */
export function openSheet({ head = null, items = [], body = null }) {
  closeSheet();
  const wrap = document.getElementById("sheet");
  const close = () => {
    wrap.hidden = true;
    wrap.textContent = "";
    if (sheetClose === close) sheetClose = null;
  };
  const panel = h(
    "div.sheet",
    { role: "dialog" },
    h("div.sheet-handle"),
    head ? h("div.sheet-head", null, head.cover !== undefined ? cover(head.cover, head.title) : null, h("div", { style: { minWidth: 0 } }, h("div.t.ellipsis", null, head.title), head.sub ? h("div.s.ellipsis", null, head.sub) : null)) : null,
    items.map((it) =>
      h(
        "button.sheet-item" + (it.danger ? ".danger" : ""),
        {
          onclick: () => {
            close();
            it.onclick();
          },
        },
        icon(it.icon),
        it.label,
      ),
    ),
    body,
  );
  mount(wrap, h("div.sheet-back", { onclick: close }), panel);
  wrap.hidden = false;
  sheetClose = close;
  return close;
}

export function closeSheet() {
  if (sheetClose) {
    sheetClose();
    return true;
  }
  return false;
}

/** Finestra con un campo di testo (es. nome della playlist). Risolve con il testo o null. */
export function promptText(title, value = "", okLabel = t("Save")) {
  return new Promise((resolve) => {
    let done = false;
    const input = h("input", { type: "text", value, maxLength: 80, placeholder: t("Name") });
    const finish = (v) => {
      if (done) return;
      done = true;
      close();
      resolve(v);
    };
    const form = h(
      "form",
      {
        onsubmit: (e) => {
          e.preventDefault();
          finish(input.value.trim() || null);
        },
      },
      h("div", { style: { fontWeight: 800, fontSize: "calc(17px * var(--fs))", marginBottom: "12px" } }, title),
      input,
      h("div.row", null, h("button.btn.ghost", { type: "button", onclick: () => finish(null) }, t("Cancel")), h("button.btn.primary", { type: "submit" }, okLabel)),
    );
    const close = openSheet({ body: form });
    // Chiudendo il menu toccando fuori, la promessa si risolve con null.
    const wrap = document.getElementById("sheet");
    const obs = new MutationObserver(() => {
      if (wrap.hidden) {
        obs.disconnect();
        finish(null);
      }
    });
    obs.observe(wrap, { attributes: true, attributeFilter: ["hidden"] });
    setTimeout(() => input.focus(), 60);
  });
}

// --- Avvisi --- //
let toastTimer = 0;
export function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 2600);
}

/** Interruttore on/off. */
export function switchEl(on, onchange) {
  const el = h("button.switch" + (on ? ".on" : ""), { role: "switch", "aria-checked": String(on) });
  el.addEventListener("click", () => {
    const v = !el.classList.contains("on");
    el.classList.toggle("on", v);
    el.setAttribute("aria-checked", String(v));
    onchange(v);
  });
  return el;
}
