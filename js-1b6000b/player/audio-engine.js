/**
 * Motore audio per gli episodi dei podcast RSS: il file originale del podcast, riprodotto
 * direttamente (niente YouTube, niente pubblicità aggiunte).
 */
import { Emitter } from "../core/emitter.js";

export class AudioEngine extends Emitter {
  constructor() {
    super();
    this.a = new Audio();
    this.a.preload = "auto";
    this.lastTick = 0;
    const a = this.a;
    a.addEventListener("playing", () => this.emit("state", "playing"));
    a.addEventListener("pause", () => !a.ended && this.emit("state", "paused"));
    a.addEventListener("waiting", () => this.emit("state", "buffering"));
    a.addEventListener("ended", () => this.emit("state", "ended"));
    a.addEventListener("error", () => this.emit("error", { code: a.error ? a.error.code : 0 }));
    a.addEventListener("timeupdate", () => {
      const now = performance.now();
      if (now - this.lastTick < 240) return;
      this.lastTick = now;
      this.emit("time", { time: a.currentTime || 0, duration: isFinite(a.duration) ? a.duration : 0 });
    });
    a.addEventListener("loadedmetadata", () => this.emit("time", { time: a.currentTime, duration: a.duration || 0 }));
  }

  /**
   * iPhone: un elemento audio può suonare da codice solo se è già partito una volta con un
   * tocco. Al primo tocco nell'app lo "sblocchiamo" con un suono vuoto.
   */
  unlock() {
    if (this.unlocked || this.a.src) return;
    this.unlocked = true;
    const silent = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
    this.a.src = silent;
    this.a
      .play()
      .then(() => this.a.src === silent && this.a.pause())
      .catch(() => {})
      .finally(() => this.a.src === silent && this.a.removeAttribute("src"));
  }

  load(url, start = 0, autoplay = true) {
    // Molti feed usano ancora http: proviamo prima la versione sicura.
    this.src = url;
    this.a.src = url.replace(/^http:\/\//, "https://");
    this.a.onerror = () => {
      if (this.a.src.startsWith("https://") && url.startsWith("http://")) {
        this.a.onerror = null;
        this.a.src = url;
        if (autoplay) this.a.play().catch(() => {});
      }
    };
    if (start > 0) {
      const seekOnce = () => {
        this.a.currentTime = start;
        this.a.removeEventListener("loadedmetadata", seekOnce);
      };
      this.a.addEventListener("loadedmetadata", seekOnce);
    }
    if (autoplay) this.a.play().catch((e) => this.emit("error", { code: "play", message: e.message }));
  }

  play() {
    this.a.play().catch(() => {});
  }

  pause() {
    this.a.pause();
  }

  stop() {
    this.a.pause();
    this.a.removeAttribute("src");
    this.a.load();
  }

  seek(sec) {
    this.a.currentTime = Math.max(0, sec);
  }

  setRate(rate) {
    this.a.playbackRate = rate;
  }
}
