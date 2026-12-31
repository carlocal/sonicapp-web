/**
 * Mini player (in basso) e schermata di ascolto a tutto schermo: copertina, testo sincronizzato,
 * video, coda, controlli. In modalità video il riquadro di YouTube viene posizionato sopra
 * l'area della copertina.
 */
import { $, h, mount, fmtTime } from "../core/dom.js";
import * as native from "../core/native.js";
import { t } from "../core/i18n.js";
import { largerCover } from "../api/coverart.js";
import { lineAt } from "../api/lyrics.js";
import { icon } from "./icons.js";
import { cover, trackCover, trackRow } from "./components.js";

const RATES = [1, 1.25, 1.5, 1.75, 2, 0.8];

export class NowPlaying {
  constructor(app) {
    this.app = app;
    this.p = app.player;
    this.isOpen = false;
    this.mode = "cover"; // cover | lyrics
    this.queueOpen = false;
    this.fullscreen = false;
    this.tapMode = false;
    this.seeking = false;
    this.lyricsFor = null;
    this.lyricsData = null;
    this.lyIndex = -2;
    this.userScrollUntil = 0;
    this._buildMini();
    this._buildNp();
    this._wire();
  }

  // --- Costruzione --- //
  _buildMini() {
    const m = $("mini");
    this.mini = {
      bg: h("div.mini-bg"),
      cover: h("div"),
      title: h("div.mini-title.ellipsis"),
      sub: h("div.mini-sub.ellipsis"),
      play: h("button.icon-btn", { "aria-label": t("Play/pause"), onclick: (e) => { e.stopPropagation(); this.p.toggle(); } }),
      next: h("button.icon-btn", { "aria-label": t("Next"), onclick: (e) => { e.stopPropagation(); this.p.next(); } }, icon("next")),
      // "x": con il brano in pausa chiude il lettore (barra in basso e notifica spariscono).
      close: h("button.icon-btn.mini-close", { "aria-label": t("Close player"), hidden: true, onclick: (e) => { e.stopPropagation(); this.p.stop(); } }, icon("close")),
      dClose: h("button.icon-btn.sm.mini-close", { "aria-label": t("Close player"), hidden: true, onclick: () => this.p.stop() }, icon("close")),
      bar: h("div"),
      dPlay: h("button.big", { "aria-label": t("Play/pause"), onclick: () => this.p.toggle() }),
      dShuffle: h("button.icon-btn.sm", { "aria-label": t("Shuffle"), onclick: () => this.p.setShuffle(!this.p.shuffle) }, icon("shuffle")),
      dRepeat: h("button.icon-btn.sm", { "aria-label": t("Repeat"), onclick: () => this.p.cycleRepeat() }, icon("repeat")),
      dCur: h("span", null, "0:00"),
      dDur: h("span", null, "0:00"),
      dSeek: this._seekInput(),
      dLike: h("button.icon-btn.sm", { "aria-label": t("Like"), onclick: () => this._toggleLike() }),
    };
    const mm = this.mini;
    mount(
      m,
      mm.bg,
      mm.cover,
      h("div.mini-meta", { onclick: () => this.open() }, mm.title, mm.sub),
      h(
        "div.mini-center",
        null,
        h("div.ctrls", null, mm.dShuffle, h("button.icon-btn.sm", { onclick: () => this.p.prev(), "aria-label": t("Previous") }, icon("prev")), mm.dPlay, h("button.icon-btn.sm", { onclick: () => this.p.next(), "aria-label": t("Next") }, icon("next")), mm.dRepeat),
        h("div.seekrow", null, mm.dCur, mm.dSeek, mm.dDur),
      ),
      h(
        "div.mini-right",
        null,
        mm.dLike,
        h("button.icon-btn.sm", { "aria-label": t("Lyrics"), onclick: () => { this.open(); this.setMode("lyrics"); } }, icon("lyrics")),
        h("button.icon-btn.sm", { "aria-label": t("Video"), onclick: () => { this.open(); this.p.setVideo(!this.p.video); } }, icon("video")),
        h("button.icon-btn.sm", { "aria-label": t("Queue"), onclick: () => { this.open(); this.toggleQueue(true); } }, icon("queue")),
        h("button.icon-btn.sm", { "aria-label": t("Open"), onclick: () => this.open() }, icon("up")),
        mm.dClose,
      ),
      h("div.mini-btns", null, mm.close, mm.play, mm.next),
      h("div.mini-progress", null, mm.bar),
    );
  }

  _seekInput() {
    const r = h("input.seek", { type: "range", min: "0", max: "1000", step: "1", value: "0", "aria-label": t("Position") });
    r.addEventListener("input", () => {
      this.seeking = true;
      r.style.setProperty("--p", r.value / 10 + "%");
      const t = (r.value / 1000) * (this.p.duration || 0);
      this.n.cur.textContent = fmtTime(t);
      this.mini.dCur.textContent = fmtTime(t);
    });
    r.addEventListener("change", () => {
      this.seeking = false;
      this.p.seek((r.value / 1000) * (this.p.duration || 0));
    });
    return r;
  }

  _buildNp() {
    const np = $("np");
    this.n = {
      bg: h("div.np-bg"),
      fromK: h("div.k", null, t("Now playing")),
      fromV: h("a.v", { href: "#/" }),
      cover: h("div.np-cover"),
      vinylLabel: h("div.np-vinyl-label"),
      sleeve: h("div.np-sleeve"),
      slot: h("div.np-video-slot"),
      lyrics: h("div.np-lyrics"),
      adcover: h("div.np-adcover", null, h("div.spinner"), h("div", null, t("Loading…"))),
      title: h("div.np-title"),
      artist: h("div.np-artist"),
      like: h("button.icon-btn", { "aria-label": t("Like"), onclick: () => this._toggleLike() }),
      seek: this._seekInput(),
      cur: h("span", null, "0:00"),
      dur: h("span", null, "0:00"),
      controls: h("div.np-controls"),
      actions: h("div.np-actions"),
      queue: h("div.np-queue"),
    };
    const n = this.n;
    // Busta del disco (copertina) con il vinile che esce e gira durante l'ascolto.
    mount(n.cover, h("div.np-vinyl", null, n.vinylLabel), n.sleeve);
    n.fromV.addEventListener("click", () => this.close());
    n.lyrics.addEventListener("touchstart", () => (this.userScrollUntil = Date.now() + 4000), { passive: true });
    n.lyrics.addEventListener("wheel", () => (this.userScrollUntil = Date.now() + 4000), { passive: true });
    mount(
      np,
      n.bg,
      h(
        "div.np-top",
        null,
        h("button.icon-btn", { "aria-label": t("Close"), onclick: () => this.close() }, icon("down")),
        h("div.np-from", null, n.fromK, n.fromV),
        h("button.icon-btn", { "aria-label": t("More actions"), onclick: () => this.p.current() && this.app.trackMenu(this.p.current()) }, icon("more")),
      ),
      h(
        "div.np-stage",
        null,
        n.cover,
        n.slot,
        n.lyrics,
        n.adcover,
        h("button.icon-btn.fs-exit", { "aria-label": t("Exit full screen"), onclick: () => this.setFullscreen(false) }, icon("close")),
      ),
      h("div.np-meta", null, h("div.grow", null, n.title, n.artist), n.like),
      h("div.np-seek", null, n.seek, h("div.np-times", null, n.cur, n.dur)),
      n.controls,
      n.actions,
      n.queue,
    );
    this._swipeToClose(np);
  }

  _wire() {
    const p = this.p;
    p.on("track", () => this._onTrack());
    p.on("state", () => this._onState());
    p.on("time", () => this._onTime());
    p.on("queue", () => this._onQueue());
    p.on("ad", (on) => this._onAd(on));
    p.on("video", () => this._onVideo());
    p.on("rate", () => this._renderControls());
    p.on("needsTap", () => this._needsTap(true));
    p.on("state", (s) => s === "playing" && this.tapMode && this._needsTap(false));
    this.app.library.on("change", (t) => (t === "liked" || t === "all") && this._renderLike());
    window.addEventListener("resize", () => this._placeVideo());
  }

  // --- Apertura e chiusura --- //
  open() {
    if (!this.p.current()) return;
    this.isOpen = true;
    $("np").classList.add("open");
    $("np").setAttribute("aria-hidden", "false");
    setTimeout(() => this._placeVideo(), 360);
    if (this.mode === "lyrics") this._loadLyrics();
  }

  close() {
    if (this.fullscreen) this.setFullscreen(false);
    this.toggleQueue(false);
    this.isOpen = false;
    $("np").classList.remove("open");
    $("np").setAttribute("aria-hidden", "true");
    this._placeVideo();
  }

  handleBack() {
    if (this.fullscreen) {
      this.setFullscreen(false);
      return true;
    }
    if (this.queueOpen) {
      this.toggleQueue(false);
      return true;
    }
    if (this.isOpen) {
      this.close();
      return true;
    }
    return false;
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === "lyrics" && this.p.video) this.p.setVideo(false);
    $("np").classList.toggle("lyrics", mode === "lyrics");
    this._renderActions();
    if (mode === "lyrics") this._loadLyrics();
  }

  toggleQueue(on) {
    this.queueOpen = on;
    this.n.queue.classList.toggle("open", on);
    if (on) this._renderQueue();
  }

  setFullscreen(on) {
    this.fullscreen = on;
    document.body.classList.toggle("np-fullscreen", on);
    native.send("fullscreen", { on });
    if (on && !native.isShell && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setTimeout(() => this._placeVideo(), 250);
  }

  _swipeToClose(np) {
    let y0 = null;
    let dy = 0;
    np.addEventListener("touchstart", (e) => {
      if (e.target.closest(".np-lyrics, .np-queue, input, .np-controls, .np-actions") || this.fullscreen) return;
      y0 = e.touches[0].clientY;
      dy = 0;
    }, { passive: true });
    np.addEventListener("touchmove", (e) => {
      if (y0 == null) return;
      dy = Math.max(0, e.touches[0].clientY - y0);
      np.style.transition = "none";
      np.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    np.addEventListener("touchend", () => {
      if (y0 == null) return;
      np.style.transition = "";
      np.style.transform = "";
      if (dy > 110) this.close();
      y0 = null;
    });
  }

  // --- Aggiornamenti --- //
  _onTrack() {
    const t = this.p.current();
    $("mini").hidden = !t;
    if (!t) {
      if (this.isOpen) this.close();
      document.title = "Sonika";
      return;
    }
    const big = largerCover(t.cover, 500);
    mount(this.mini.cover, trackCover(this.app, t));
    this.mini.bg.style.backgroundImage = t.cover ? `url("${t.cover}")` : "";
    this.mini.title.textContent = t.title;
    this.mini.sub.textContent = t.artist;
    mount(
      this.n.sleeve,
      cover(big, t.album || t.title, {
        cls: "np-cover-img",
        kind: t.kind === "episode" ? "podcast" : "track",
        fallback: t.kind === "episode" && !t.videoId ? null : () => this.app.images.track(t).then((u) => {
          if (u && !t.cover) {
            this.n.vinylLabel.style.backgroundImage = `url("${u}")`;
            this.n.bg.style.backgroundImage = `url("${u}")`;
          }
          return u;
        }),
      }),
    );
    this.n.vinylLabel.style.backgroundImage = t.cover ? `url("${t.cover}")` : "";
    this.n.bg.style.backgroundImage = big ? `url("${big}")` : "";
    this.n.title.textContent = t.title;
    mount(
      this.n.artist,
      t.kind === "music"
        ? (t.artists && t.artists.length ? t.artists : [{ name: t.artist }]).filter((a) => a.name).map((a, i, arr) => [
            h("a", { href: "javascript:void 0", onclick: (e) => { e.preventDefault(); this.close(); this.app.openArtist(t, i); } }, a.name),
            i < arr.length - 1 ? ", " : "",
          ])
        : h("a", { href: "#/podcast/" + encodeURIComponent(t.podcastId || ""), onclick: () => this.close() }, t.artist),
    );
    const ctx = this.p.context;
    this.n.fromK.textContent = labelFor(ctx ? ctx.type : null);
    this.n.fromV.textContent = ctx ? ctx.title : t.album || "";
    this.n.fromV.setAttribute("href", "#" + (ctx && ctx.href ? ctx.href : "/"));
    document.title = `${t.title} · ${t.artist}`;
    this._renderLike();
    this._renderControls();
    this._renderActions();
    this.lyricsFor = null;
    if (this.mode === "lyrics" && this.isOpen) this._loadLyrics();
    if (this.queueOpen) this._renderQueue();
    this._onState();
  }

  _onState() {
    const s = this.p.status;
    const playing = s === "playing" || s === "buffering";
    const loading = s === "loading" || s === "buffering";
    const pi = () => icon(playing || s === "loading" ? "pause" : "play");
    mount(this.mini.play, pi());
    mount(this.mini.dPlay, pi());
    const closable = !!this.p.current() && !playing && s !== "loading";
    this.mini.close.hidden = !closable;
    this.mini.dClose.hidden = !closable;
    if (this.n.big) mount(this.n.big, pi());
    $("np").classList.toggle("paused", !playing && s !== "loading");
    $("np").classList.toggle("loading", loading);
    this.mini.sub.textContent = this.p.ad ? t("Loading…") : s === "loading" ? t("Loading…") : (this.p.current() || {}).artist || "";
  }

  _onTime() {
    const { time, duration } = this.p;
    const pct = duration ? Math.min(100, (time / duration) * 100) : 0;
    this.mini.bar.style.width = pct + "%";
    if (!this.seeking) {
      for (const r of [this.n.seek, this.mini.dSeek]) {
        r.value = String(Math.round(pct * 10));
        r.style.setProperty("--p", pct + "%");
      }
      this.n.cur.textContent = fmtTime(time);
      this.mini.dCur.textContent = fmtTime(time);
    }
    this.n.dur.textContent = fmtTime(duration);
    this.mini.dDur.textContent = fmtTime(duration);
    if (this.mode === "lyrics" && this.isOpen) this._highlightLyrics();
  }

  _onQueue() {
    this.mini.dShuffle.classList.toggle("on", this.p.shuffle);
    this.mini.dRepeat.classList.toggle("on", this.p.repeat !== "off");
    this._renderControls();
    if (this.queueOpen) this._renderQueue();
  }

  _onAd(on) {
    $("np").classList.toggle("ad", on);
    $("yt-host").classList.toggle("ad", on);
    if (!$("yt-host").querySelector(".yt-cover")) $("yt-host").appendChild(h("div.yt-cover", null, h("div.spinner"), h("div", null, t("Loading…"))));
    this._onState();
  }

  _onVideo() {
    $("np").classList.toggle("video", this.p.video);
    if (this.p.video && this.mode === "lyrics") {
      this.mode = "cover";
      $("np").classList.remove("lyrics");
    }
    this._renderActions();
    this._placeVideo();
  }

  /** iPhone: il video non parte da solo, va toccato una volta (poi i brani partono da soli). */
  _needsTap(on) {
    this.tapMode = on;
    document.body.classList.toggle("tap-start", on);
    if (on) {
      this.open();
      if (!this.n.tapHint) {
        this.n.tapHint = h("div.tap-hint", null, t("Tap the video to start playback"));
        this.n.slot.parentElement.appendChild(this.n.tapHint);
      }
    }
    $("np").classList.toggle("video", this.p.video || on);
    this._placeVideo();
  }

  /** Porta il riquadro di YouTube sopra l'area video (o lo rimette dietro l'app). */
  _placeVideo() {
    const host = $("yt-host");
    const show = !!((this.p.video || this.tapMode) && this.isOpen);
    document.body.classList.toggle("video-on", show);
    if (!show) {
      host.style.cssText = "";
      return;
    }
    const r = this.n.slot.getBoundingClientRect();
    Object.assign(host.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", right: "auto", bottom: "auto" });
  }

  _toggleLike() {
    const track = this.p.current();
    if (!track) return;
    this.app.toast(this.app.library.toggleLike(track) ? t("Added to liked songs") : t("Removed from liked songs"));
  }

  _renderLike() {
    const on = this.app.library.isLiked(this.p.current());
    for (const b of [this.n.like, this.mini.dLike]) {
      mount(b, icon(on ? "heartFill" : "heart"));
      b.classList.toggle("on", on);
    }
  }

  _renderControls() {
    const track = this.p.current();
    const episode = track && track.kind === "episode";
    this.n.big = h("button.big", { "aria-label": t("Play/pause"), onclick: () => this.p.toggle() });
    if (episode) {
      const rate = this.app.library.settings.podcastRate || 1;
      mount(
        this.n.controls,
        h("button.icon-btn.rate-btn", { "aria-label": t("Speed"), onclick: () => this.p.setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length]) }, `${rate}×`),
        h("button.icon-btn", { "aria-label": t("Back 15 seconds"), onclick: () => this.p.seekBy(-15) }, icon("back15")),
        this.n.big,
        h("button.icon-btn", { "aria-label": t("Forward 30 seconds"), onclick: () => this.p.seekBy(30) }, icon("fwd30")),
        h("button.icon-btn", { "aria-label": t("Next"), onclick: () => this.p.next() }, icon("next")),
      );
    } else {
      const rep = this.p.repeat;
      mount(
        this.n.controls,
        h("button.icon-btn" + (this.p.shuffle ? ".on" : ""), { "aria-label": t("Shuffle"), onclick: () => this.p.setShuffle(!this.p.shuffle) }, icon("shuffle")),
        h("button.icon-btn", { "aria-label": t("Previous"), onclick: () => this.p.prev() }, icon("prev")),
        this.n.big,
        h("button.icon-btn", { "aria-label": t("Next"), onclick: () => this.p.next() }, icon("next")),
        h("button.icon-btn" + (rep !== "off" ? ".on" : ""), { "aria-label": t("Repeat"), onclick: () => this.p.cycleRepeat(), style: { position: "relative" } }, icon("repeat"), rep === "one" ? h("span.rep1", null, "1") : null),
      );
    }
    this._onState();
  }

  _renderActions() {
    const track = this.p.current();
    const episode = track && track.kind === "episode";
    const btn = (ic, label, on, fn) => h("button" + (on ? ".on" : ""), { onclick: fn }, icon(ic), label);
    mount(
      this.n.actions,
      btn("lyrics", episode ? t("Notes") : t("Lyrics"), this.mode === "lyrics", () => this.setMode(this.mode === "lyrics" ? "cover" : "lyrics")),
      btn("video", t("Video"), this.p.video, () => this.p.setVideo(!this.p.video)),
      btn("queue", t("Queue"), false, () => this.toggleQueue(true)),
      btn("addList", t("Playlist"), false, () => track && this.app.pickPlaylist([track])),
      this.p.video ? btn("fullscreen", t("Fullscreen"), false, () => this.setFullscreen(true)) : null,
    );
  }

  // --- Coda --- //
  _renderQueue() {
    const p = this.p;
    const cur = p.current();
    const up = p.upcoming().slice(0, 150);
    mount(
      this.n.queue,
      h("div.qhead", null, h("h3", null, t("Queue")), h("button.icon-btn", { "aria-label": t("Close"), onclick: () => this.toggleQueue(false) }, icon("down"))),
      h(
        "div.qbody",
        null,
        cur ? [h("h4", null, t("Now playing")), h("div.tracklist", null, trackRow(this.app, cur, { showCover: true, onPlay: () => this.toggleQueue(false) }))] : null,
        up.length ? h("h4", null, p.context ? t("Next from: {name}", { name: p.context.title }) : t("Up next")) : null,
        h(
          "div.tracklist",
          null,
          up.map((track, k) =>
            h(
              "div.track.with-cover",
              { onclick: () => p.jumpTo(k) },
              trackCover(this.app, track),
              h("div.track-main", null, h("div.track-title", null, track.title), h("div.track-sub", null, track.artist)),
              h("span.track-dur", null, track.duration ? fmtTime(track.duration) : ""),
              h("button.icon-btn.sm", { "aria-label": t("Remove from queue"), onclick: (e) => { e.stopPropagation(); p.removeUpcoming(k); } }, icon("close")),
            ),
          ),
        ),
        !up.length ? h("div.empty", null, h("div", null, t("No more tracks in the queue.")), this.app.library.settings.autoRadio ? h("div.dim", null, t("When the queue ends, a radio of similar tracks starts.")) : null) : null,
      ),
    );
  }

  // --- Testi --- //
  async _loadLyrics() {
    const track = this.p.current();
    if (!track) return;
    if (this.lyricsFor === track.id) return;
    this.lyricsFor = track.id;
    this.lyricsData = null;
    this.lyIndex = -2;
    const box = this.n.lyrics;
    if (track.kind === "episode") {
      mount(box, h("div.ly-plain", null, track.description || t("No notes for this episode.")));
      box.scrollTop = 0;
      return;
    }
    mount(box, h("div.ly-msg", null, t("Looking for lyrics…")));
    let data = null;
    try {
      const artist = (track.artists && track.artists[0] && track.artists[0].name) || track.artist;
      data = await this.app.lyrics.find({ title: track.title, artist, album: track.album, duration: track.duration || Math.round(this.p.duration) || 0 });
    } catch (e) {
      console.warn("[lyrics] non disponibile", e);
    }
    if (this.lyricsFor !== track.id) return;
    this.lyricsData = data;
    if (!data) return mount(box, h("div.ly-msg", null, t("Lyrics not available for this track.")));
    if (data.instrumental) return mount(box, h("div.ly-msg", null, "♪ " + t("Instrumental track")));
    if (data.synced && data.synced.length) {
      mount(
        box,
        data.synced.map((l, i) => h("p.ly-line", { dataset: { i: String(i) }, onclick: () => this.p.seek(l.t) }, l.text || "♪")),
        h("div.ly-source", null, t("Synced lyrics") + " · LRCLIB"),
      );
      this._highlightLyrics();
    } else {
      mount(box, h("div.ly-plain", null, data.plain || ""), h("div.ly-source", null, t("Lyrics") + " · LRCLIB"));
    }
    box.scrollTop = 0;
  }

  _highlightLyrics() {
    const d = this.lyricsData;
    if (!d || !d.synced) return;
    const i = lineAt(d.synced, this.p.time + 0.35);
    if (i === this.lyIndex) return;
    this.lyIndex = i;
    const lines = this.n.lyrics.querySelectorAll(".ly-line");
    lines.forEach((el, k) => {
      el.classList.toggle("active", k === i);
      el.classList.toggle("past", k < i);
    });
    const el = lines[i];
    if (el && Date.now() > this.userScrollUntil) {
      const box = this.n.lyrics;
      box.scrollTo({ top: el.offsetTop - box.clientHeight * 0.38, behavior: "smooth" });
    }
  }
}

function labelFor(type) {
  return (
    {
      album: t("From album"),
      playlist: t("From playlist"),
      artist: t("From artist"),
      radio: t("Radio"),
      genre: t("Genre radio"),
      search: t("From search"),
      podcast: t("From podcast"),
      liked: t("From liked songs"),
    }[type] || t("Now playing")
  );
}
