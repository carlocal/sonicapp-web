/**
 * Lettore ufficiale di YouTube (IFrame API) usato come "motore audio".
 *
 * In modalità audio il riquadro resta dietro l'app (si vede la copertina); in modalità video
 * viene portato sopra la schermata di ascolto. Nell'app Android il guscio inserisce nel lettore
 * lo script web/inject/yt-embed.js, che toglie la pubblicità, abbassa la qualità video quando
 * si ascolta soltanto, e ci avvisa (messaggi {sonicYT}) se una pubblicità parte comunque.
 */
import { Emitter } from "../core/emitter.js";
import { t } from "../core/i18n.js";

const STATES = { "-1": "unstarted", 0: "ended", 1: "playing", 2: "paused", 3: "buffering", 5: "cued" };
const TICK_MS = 250;

export class YouTubeEngine extends Emitter {
  /** @param {string} elementId  elemento che verrà sostituito dal riquadro del lettore */
  constructor(elementId) {
    super();
    this.elementId = elementId;
    this.player = null;
    this.readyP = null;
    this.timer = 0;
    this.state = "unstarted";
    this.quality = "tiny";
    this.adOn = false;
    this.probe = null;
    this.videoId = null;
    window.addEventListener("message", (e) => this._onMessage(e));
  }

  /** Messaggi dello script inserito nel lettore (solo da youtube.com). */
  _onMessage(e) {
    let host = "";
    try {
      host = new URL(e.origin).hostname;
    } catch {
      return;
    }
    if (!/(^|\.)youtube(-nocookie)?\.com$/.test(host)) return;
    const d = e.data;
    if (!d || typeof d !== "object" || !d.sonicYT) return;
    this.probe = { version: d.sonicYT, stats: d.stats || null };
    if (d.type === "ad") {
      this.adOn = !!d.on;
      this.emit("ad", this.adOn);
    } else if (d.type === "probe") {
      this._sendQuality();
    }
    this.emit("probe", this.probe);
  }

  _ensure() {
    if (this.readyP) return this.readyP;
    this.readyP = new Promise((resolve, reject) => {
      const create = () => {
        this.player = new window.YT.Player(this.elementId, {
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, playsinline: 1,
            rel: 0, enablejsapi: 1, origin: location.origin, hl: "it", cc_load_policy: 0,
          },
          events: {
            onReady: () => resolve(this.player),
            onStateChange: (e) => this._onState(e.data),
            onError: (e) => this.emit("error", { code: e.data }),
          },
        });
      };
      if (window.YT && window.YT.Player) return create();
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (prev) prev();
        create();
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.onerror = () => {
        this.readyP = null;
        reject(new Error(t("Can't reach the YouTube player")));
      };
      document.head.appendChild(s);
    });
    return this.readyP;
  }

  _onState(code) {
    this.state = STATES[code] || String(code);
    if (this.state === "playing") {
      this._startTimer();
      this._sendQuality();
    } else {
      this._stopTimer();
      this._tick();
    }
    this.emit("state", this.state);
  }

  _startTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => this._tick(), TICK_MS);
  }

  _stopTimer() {
    clearInterval(this.timer);
    this.timer = 0;
  }

  _tick() {
    if (!this.player || !this.player.getCurrentTime) return;
    this.emit("time", { time: this.player.getCurrentTime() || 0, duration: this.player.getDuration() || 0 });
  }

  /** Carica e (se autoplay) avvia un video dal secondo `start`. */
  async load(videoId, start = 0, autoplay = true) {
    const p = await this._ensure();
    this.videoId = videoId;
    this.adOn = false;
    const opts = { videoId, startSeconds: Math.max(0, Math.floor(start || 0)) };
    if (autoplay) p.loadVideoById(opts);
    else p.cueVideoById(opts);
    // iPhone/Safari: la prima partenza può richiedere un tocco sul video. Se dopo qualche
    // secondo il video non è partito, lo segnaliamo (la schermata di ascolto lo mostra).
    clearTimeout(this.blockTimer);
    if (autoplay) {
      this.blockTimer = setTimeout(() => {
        if (this.videoId === videoId && (this.state === "unstarted" || this.state === "cued")) this.emit("blocked");
      }, 4000);
    }
  }

  play() {
    if (this.player && this.player.playVideo) this.player.playVideo();
  }

  pause() {
    if (this.player && this.player.pauseVideo) this.player.pauseVideo();
  }

  stop() {
    this._stopTimer();
    if (this.player && this.player.stopVideo) this.player.stopVideo();
  }

  seek(sec) {
    if (this.player && this.player.seekTo) this.player.seekTo(Math.max(0, sec), true);
  }

  setRate(rate) {
    if (this.player && this.player.setPlaybackRate) this.player.setPlaybackRate(rate);
  }

  /** "tiny" (risparmio dati, solo audio) oppure "auto" (video). */
  setQuality(q) {
    this.quality = q;
    this._sendQuality();
  }

  _sendQuality() {
    const f = this.player && this.player.getIframe ? this.player.getIframe() : null;
    if (f && f.contentWindow) f.contentWindow.postMessage({ sonicCmd: "quality", value: this.quality }, "*");
  }
}
