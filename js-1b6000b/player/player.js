/**
 * Il player: coda, ordine casuale, ripetizione, passaggio da un brano all'altro, ripresa dopo la
 * chiusura, controlli dalla notifica / schermata di blocco / cuffie (via app Android) e dal
 * browser (Media Session).
 *
 * Musica ed episodi di YouTube → YouTubeEngine; episodi RSS → AudioEngine.
 */
import { Emitter } from "../core/emitter.js";
import * as native from "../core/native.js";
import { largerCover } from "../api/coverart.js";
import { compact, fromLbMetadata } from "../library/tracks.js";
import { t as tr } from "../core/i18n.js";

const SAVE_KEY = "sonic:player:v1";
const MAX_SAVED_QUEUE = 300;
const MAX_FAILURES = 5;
const RETRY_CODES = [2, 5, 100, 101, 150, 152, 153];

export class Player extends Emitter {
  /**
   * @param {object} deps
   * @param {import("./yt-engine.js").YouTubeEngine} deps.yt
   * @param {import("./audio-engine.js").AudioEngine} deps.audio
   * @param {import("./resolver.js").TrackResolver} deps.resolver
   * @param {import("../library/library.js").Library} deps.library
   * @param {import("../api/listenbrainz.js").ListenBrainzClient} deps.lb
   * @param {(msg: string) => void} deps.toast
   * @param {Storage} [deps.storage]  dove salvare la coda (predefinito: localStorage)
   * @param {boolean} [deps.iosShell]  dentro l'app iPhone (predefinito: rilevato dallo User-Agent)
   * @param {import("../api/streams.js").StreamResolver} [deps.streams]  audio diretto da YouTube
   * @param {import("../api/bandcamp.js").BandcampClient} [deps.alt]  fonte alternativa (Bandcamp)
   */
  constructor({ yt, audio, resolver, library, lb, toast, storage = window.localStorage, iosShell = native.isIOSShell, streams = null, alt = null }) {
    super();
    Object.assign(this, { yt, audio, resolver, library, lb, toast, storage, iosShell, streams, alt });
    // Brano suonato con l'elemento audio ma preso da YouTube (audio diretto) o da Bandcamp:
    // {kind: "yt", videoId} | {kind: "bandcamp"} | null
    this.direct = null;
    this.queue = [];
    this.order = [];
    this.pos = -1;
    this.shuffle = false;
    this.repeat = "off"; // off | all | one
    this.status = "idle"; // idle | loading | playing | paused | buffering | ended | error
    this.time = 0;
    this.duration = 0;
    this.ad = false;
    this.video = false;
    this.context = null;
    this.engine = null;
    this.token = 0;
    this.cands = [];
    this.candIdx = 0;
    this.failures = 0;
    this.counted = false;
    this.resumeAt = 0;
    this.wantPause = false;
    this.lastSave = 0;
    this.lastProgress = 0;
    // App iPhone: ripresa dopo la pausa che iOS impone ai video quando l'app va in background.
    this.hold = { since: 0, wasPlaying: false, tries: 0, interrupted: false, pausedAt: 0, enginePaused: false };
    this._wire();
  }

  // --- Collegamenti con i motori e con l'app Android --- //
  _wire() {
    for (const [name, eng] of [["yt", this.yt], ["audio", this.audio]]) {
      eng.on("state", (s) => this.engine === name && this._onEngineState(s));
      eng.on("time", (t) => this.engine === name && this._onEngineTime(t));
      eng.on("error", (e) => this.engine === name && this._onEngineError(e));
    }
    this.yt.on("blocked", () => this.engine === "yt" && this.emit("needsTap"));
    this.yt.on("ad", (on) => {
      if (this.engine !== "yt") return;
      this.ad = on;
      this.emit("ad", on);
    });
    native.on("media-cmd", (m) => {
      if (m.cmd === "play") this.play();
      else if (m.cmd === "pause" || m.cmd === "stop") this.pause();
      else if (m.cmd === "toggle") this.toggle();
      else if (m.cmd === "next") this.next();
      else if (m.cmd === "prev") this.prev();
      else if (m.cmd === "seek") this.seek((m.pos || 0) / 1000);
    });
    native.on("lifecycle", (m) => this._onLifecycle(m.state));
    if ("mediaSession" in navigator) {
      const ms = navigator.mediaSession;
      const set = (a, fn) => {
        try {
          ms.setActionHandler(a, fn);
        } catch {
          /* azione non supportata */
        }
      };
      set("play", () => this.play());
      set("pause", () => this.pause());
      set("previoustrack", () => this.prev());
      set("nexttrack", () => this.next());
      set("seekto", (d) => this.seek(d.seekTime));
    }
    window.addEventListener("pagehide", () => this.save());
  }

  _onEngineState(s) {
    if (s === "ended") return this._onEnded();
    if (s === "playing") {
      this.failures = 0;
      this.hold.enginePaused = false;
      if (this.engine === "audio" && this.direct && this.direct.kind === "yt" && this.streams && this.streams.markGood) this.streams.markGood();
      if (this.wantPause) {
        this.wantPause = false;
        return this.pause();
      }
    }
    const map = { playing: "playing", paused: "paused", buffering: "buffering", cued: "paused" };
    if (!map[s]) return;
    if (s === "buffering" && this.status === "loading") return;
    if (s === "paused" && this._backgroundHold()) return;
    this._setStatus(map[s]);
    if (s === "paused") this._saveProgress(true);
  }

  /** Avvisi dell'app: in background / in primo piano / audio interrotto (telefonata…). */
  _onLifecycle(state) {
    const h = this.hold;
    if (state === "background") {
      h.since = Date.now();
      h.tries = 0;
      h.wasPlaying = ["playing", "buffering", "loading"].includes(this.status);
    } else if (state === "foreground") {
      h.since = 0;
    } else if (state === "interrupted") {
      h.interrupted = true;
    } else if (state === "resumed") {
      h.interrupted = false;
    }
  }

  /**
   * App iPhone: quando l'app va in background (o si blocca lo schermo) iOS mette in pausa i
   * video, anche il lettore YouTube che stiamo solo ascoltando. Se la pausa arriva nei secondi
   * successivi, non l'abbiamo chiesta noi e non c'è una telefonata, facciamo ripartire il brano.
   * @returns {boolean} true se la pausa viene annullata
   */
  _backgroundHold() {
    const h = this.hold;
    if (!this.iosShell || this.engine !== "yt" || !h.since || !h.wasPlaying || h.interrupted) return false;
    const now = Date.now();
    if (now - h.pausedAt < 3000) return false; // pausa chiesta (app, cuffie, schermata di blocco)
    if (now - h.since > 20000 || h.tries >= 4) return false;
    h.tries += 1;
    h.enginePaused = true;
    const token = this.token;
    setTimeout(() => {
      if (token === this.token && h.enginePaused && h.pausedAt < now) this.yt.play();
    }, 300 * h.tries);
    // Se non riparte, lo stato torna a "in pausa" (tasto Play sulla schermata di blocco).
    setTimeout(() => {
      if (token === this.token && h.enginePaused) this._setStatus("paused");
    }, 300 * h.tries + 2500);
    return true;
  }

  _onEngineTime({ time, duration }) {
    if (this.ad) return; // durante una pubblicità i tempi non sono quelli del brano
    this.time = time;
    const t = this.current();
    const hadDuration = this.duration > 0;
    this.duration = duration || (t && t.duration) || 0;
    if (!hadDuration && this.duration) this._updateMedia();
    this.emit("time", { time: this.time, duration: this.duration });
    this._maybeCount();
    this._saveProgress(false);
    if (Date.now() - this.lastSave > 10000) this.save();
  }

  _onEngineError(e) {
    const code = e && e.code;
    console.warn("[player] errore del lettore", code);
    // Audio diretto rifiutato o scaduto: si continua con il lettore incorporato, dallo stesso punto.
    if (this.engine === "audio" && this.direct && this.direct.kind === "yt") {
      const { videoId } = this.direct;
      if (this.streams && code !== "play") this.streams.markBad(videoId); // "play" = avvio bloccato, non file rifiutato
      this._playEmbed(videoId, this.time);
      return;
    }
    if (this.engine === "yt" && RETRY_CODES.includes(code) && this.candIdx < this.cands.length - 1) {
      this.candIdx += 1;
      this.yt.load(this.cands[this.candIdx].videoId, 0, true);
      return;
    }
    // Nessun video di YouTube si può riprodurre: proviamo Bandcamp prima di arrenderci.
    if (this.engine === "yt" && !this.altTried) {
      const t = this.current();
      this.yt.stop();
      this._tryAlternative(t, this.token, 0, code === 101 || code === 150 ? tr("Video can't be played outside YouTube") : tr("Track unavailable"));
      return;
    }
    this._fail(code === 101 || code === 150 ? tr("Video can't be played outside YouTube") : tr("Track unavailable"));
  }

  _onEnded() {
    this._saveProgress(true, true);
    if (this.repeat === "one") {
      this.seek(0);
      this.play();
      return;
    }
    this.next(true);
  }

  _fail(msg) {
    this.failures += 1;
    this._setStatus("error");
    if (this.failures >= MAX_FAILURES) {
      this.toast(tr("{msg}. Playback stopped.", { msg }));
      return;
    }
    this.toast(tr("{msg} · skipping to next", { msg }));
    const token = this.token;
    setTimeout(() => token === this.token && this.next(true), 1500);
  }

  _setStatus(s) {
    if (this.status === s) return;
    this.status = s;
    this.emit("state", s);
    this._updateMedia();
  }

  // --- Coda --- //
  current() {
    return this.pos >= 0 && this.pos < this.order.length ? this.queue[this.order[this.pos]] : null;
  }

  /** Brani dopo quello attuale, nell'ordine di ascolto. */
  upcoming() {
    return this.order.slice(this.pos + 1).map((i) => this.queue[i]);
  }

  peekNext() {
    if (this.pos + 1 < this.order.length) return this.queue[this.order[this.pos + 1]];
    if (this.repeat === "all" && this.order.length) return this.queue[this.order[0]];
    return null;
  }

  hasNext() {
    return this.pos + 1 < this.order.length || this.repeat === "all" || this.library.settings.autoRadio;
  }

  /**
   * Riproduce un elenco di brani partendo da `index`.
   * @param {object[]} tracks
   * @param {number} [index]
   * @param {object|null} [context]  {type, title, href, cover} per "In riproduzione da..."
   * @param {{shuffle?: boolean}} [o]
   */
  playList(tracks, index = 0, context = null, { shuffle } = {}) {
    if (!tracks || !tracks.length) return;
    this.queue = tracks.slice();
    this.context = context;
    if (shuffle !== undefined) this.shuffle = shuffle;
    this._buildOrder(Math.max(0, Math.min(index, tracks.length - 1)));
    this.failures = 0;
    this._start(0);
    this.emit("queue");
  }

  _buildOrder(startIndex) {
    const idx = this.queue.map((_, i) => i);
    if (this.shuffle) {
      const rest = idx.filter((i) => i !== startIndex);
      shuffleInPlace(rest);
      this.order = [startIndex, ...rest];
      this.pos = 0;
    } else {
      this.order = idx;
      this.pos = startIndex;
    }
  }

  setShuffle(on) {
    this.shuffle = on;
    const cur = this.order[this.pos];
    if (cur === undefined) return this.emit("queue");
    if (on) {
      const rest = this.order.slice(this.pos + 1);
      shuffleInPlace(rest);
      this.order = [...this.order.slice(0, this.pos + 1), ...rest];
    } else {
      this.order = this.queue.map((_, i) => i);
      this.pos = cur;
    }
    this.emit("queue");
    this.save();
  }

  cycleRepeat() {
    this.repeat = this.repeat === "off" ? "all" : this.repeat === "all" ? "one" : "off";
    this.emit("queue");
    this.save();
  }

  /** "Riproduci dopo": subito dopo il brano attuale. */
  addNext(tracks) {
    tracks = [].concat(tracks);
    if (!this.current()) return this.playList(tracks, 0, null);
    const start = this.queue.length;
    this.queue.push(...tracks);
    this.order.splice(this.pos + 1, 0, ...tracks.map((_, i) => start + i));
    this.emit("queue");
    this.save();
  }

  /** "Aggiungi in coda": in fondo. */
  addToQueue(tracks) {
    tracks = [].concat(tracks);
    if (!this.current()) return this.playList(tracks, 0, null);
    const start = this.queue.length;
    this.queue.push(...tracks);
    this.order.push(...tracks.map((_, i) => start + i));
    this.emit("queue");
    this.save();
  }

  /** Salta al k-esimo dei prossimi brani (k da 0). */
  jumpTo(k) {
    const p = this.pos + 1 + k;
    if (p >= this.order.length) return;
    this.pos = p;
    this._start(0);
    this.emit("queue");
  }

  removeUpcoming(k) {
    this.order.splice(this.pos + 1 + k, 1);
    this.emit("queue");
    this.save();
  }

  // --- Comandi --- //
  play() {
    if (!this.current()) return;
    if (this.status === "idle" || this.status === "ended" || this.status === "error" || !this.engine) {
      this._start(this.resumeAt || 0);
      this.resumeAt = 0;
      return;
    }
    this.wantPause = false;
    this._eng().play();
  }

  pause() {
    this.hold.pausedAt = Date.now();
    if (this.status === "loading") this.wantPause = true;
    if (this.engine) this._eng().pause();
  }

  toggle() {
    if (["playing", "buffering", "loading"].includes(this.status)) this.pause();
    else this.play();
  }

  next(auto = false) {
    if (this.pos + 1 < this.order.length) {
      this.pos += 1;
      this._start(0);
    } else if (this.repeat === "all" && this.order.length) {
      this.pos = 0;
      this._start(0);
    } else if (this.library.settings.autoRadio && this.current() && this.current().kind === "music") {
      this._extendWithRadio().then((added) => {
        if (added) this.next(auto);
        else this._end();
      });
      return;
    } else {
      this._end();
      return;
    }
    this.emit("queue");
  }

  _end() {
    if (this.engine) this._eng().pause();
    this._setStatus("ended");
  }

  /** Chiude il lettore: ferma l'ascolto e svuota la coda (spariscono barra in basso e notifica). */
  stop() {
    this.token += 1;
    this.yt.stop();
    this.audio.stop();
    this.engine = null;
    this.direct = null;
    if (this.video) {
      this.video = false;
      this.emit("video", false);
    }
    this.queue = [];
    this.order = [];
    this.pos = -1;
    this.context = null;
    this.time = 0;
    this.duration = 0;
    this.resumeAt = 0;
    this.ad = false;
    try {
      this.storage.setItem(SAVE_KEY, "null");
    } catch {
      /* archivio non disponibile */
    }
    this.status = "idle";
    this.emit("track", null);
    this.emit("queue");
    this.emit("state", "idle");
    this.emit("time", { time: 0, duration: 0 });
    this._updateMedia();
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = "none";
      } catch {
        /* Media Session non disponibile */
      }
    }
  }

  prev() {
    if (this.time > 4 || this.pos <= 0) {
      this.seek(0);
      if (this.status !== "playing") this.play();
      return;
    }
    this.pos -= 1;
    this._start(0);
    this.emit("queue");
  }

  seek(sec) {
    if (!this.engine) {
      this.resumeAt = sec;
      this.time = sec;
      this.emit("time", { time: sec, duration: this.duration });
      return;
    }
    this._eng().seek(sec);
    this.time = sec;
    this.emit("time", { time: sec, duration: this.duration });
    this._updateMedia();
  }

  seekBy(delta) {
    this.seek(Math.max(0, Math.min(this.duration || Infinity, this.time + delta)));
  }

  setRate(rate) {
    this.library.setSetting("podcastRate", rate);
    if (this.engine === "audio") this.audio.setRate(rate);
    else if (this.current() && this.current().kind === "episode") this.yt.setRate(rate);
    this.emit("rate", rate);
  }

  /** Modalità video: mostra il videoclip (lo cerca se il brano era una traccia audio). */
  async setVideo(on) {
    const t = this.current();
    if (on && t && t.kind === "episode" && !t.videoId) {
      this.toast(tr("This episode is audio only"));
      return;
    }
    if (on && this.engine === "audio" && this.direct && this.direct.kind === "bandcamp") {
      this.toast(tr("This track comes from Bandcamp: audio only"));
      return;
    }
    this.video = on;
    this.emit("video", on);
    this.yt.setQuality(on || !this.library.settings.dataSaver ? "auto" : "tiny");
    if (!on || !t || t.kind !== "music") return;
    const token = this.token;
    const cands = await this.resolver.resolve(t, { video: true }).catch(() => []);
    if (token !== this.token || !cands.length || !this.video) return;
    // Dall'audio diretto al videoclip: lettore incorporato dallo stesso punto.
    if (this.engine === "audio") {
      this.cands = cands;
      this.candIdx = 0;
      this._playEmbed(cands[0].videoId, this.time);
      return;
    }
    if (cands[0].videoId === this.yt.videoId) return;
    this.cands = cands;
    this.candIdx = 0;
    const at = this.time;
    this._setStatus("loading");
    await this.yt.load(cands[0].videoId, at, this.status !== "paused");
  }

  // --- Avvio di un brano --- //
  _eng() {
    return this.engine === "audio" ? this.audio : this.yt;
  }

  async _start(startSec) {
    const token = ++this.token;
    const t = this.current();
    if (!t) return;
    this.time = startSec || 0;
    this.duration = t.duration || 0;
    this.ad = false;
    this.counted = false;
    this.emit("ad", false);
    this.emit("track", t);
    this._setStatus("loading");
    this.emit("time", { time: this.time, duration: this.duration });

    const progress = t.kind === "episode" ? this.library.episodeProgress(t.id) : null;
    const start = startSec || (progress && !progress.done ? progress.pos : 0);

    if (t.kind === "episode" && t.audioUrl) {
      if (this.engine === "yt") this.yt.pause();
      this.engine = "audio";
      this.audio.load(t.audioUrl, start, true);
      this.audio.setRate(this.library.settings.podcastRate || 1);
      if (this.video) this.setVideo(false);
      this.save();
      return;
    }

    if (this.engine === "audio") this.audio.stop();
    this.engine = "yt";
    this.direct = null;
    this.altTried = false;
    let cands = [];
    try {
      cands = await this.resolver.resolve(t, { video: this.video && t.kind === "music" });
      if (!cands.length && this.video) cands = await this.resolver.resolve(t, { video: false });
    } catch (e) {
      console.warn("[player] ricerca su YouTube non riuscita", e);
      if (token === this.token && !(this.alt && this.alt.available())) this.toast(e && e.needsApp ? e.message : tr("YouTube isn't responding"));
    }
    if (token !== this.token) return;
    if (!cands.length) return this._tryAlternative(t, token, start, tr("\"{title}\" not found on YouTube", { title: t.title }));
    this.cands = cands;
    this.candIdx = 0;

    // Corsia veloce: l'audio del video, senza lettore incorporato (non in modalità video).
    if (!this.video && this.streams && this.streams.available()) {
      const url = await this.streams.audioUrl(cands[0].videoId).catch(() => null);
      if (token !== this.token) return;
      if (url) {
        this._playAudioSource(url, { kind: "yt", videoId: cands[0].videoId }, start, t);
        this.save();
        this._prefetchNext();
        return;
      }
    }

    try {
      await this.yt.load(cands[0].videoId, start, true);
    } catch (e) {
      return this._fail(e.message);
    }
    if (token !== this.token) return;
    if (t.kind === "episode") this.yt.setRate(this.library.settings.podcastRate || 1);
    else this.yt.setRate(1);
    this.yt.setQuality(this.video || !this.library.settings.dataSaver ? "auto" : "tiny");
    this.save();
    this._prefetchNext();
  }

  /** Suona un file audio (audio diretto di YouTube o Bandcamp) con l'elemento audio. */
  _playAudioSource(url, source, start, t) {
    this.yt.stop();
    this.engine = "audio";
    this.direct = source;
    this.audio.load(url, start, true);
    this.audio.setRate(t && t.kind === "episode" ? this.library.settings.podcastRate || 1 : 1);
  }

  /** Dall'audio diretto al lettore incorporato di YouTube (stesso video, stesso punto). */
  _playEmbed(videoId, at) {
    const token = this.token;
    this.audio.stop();
    this.direct = null;
    this.engine = "yt";
    this._setStatus("loading");
    this.yt
      .load(videoId, at || 0, true)
      .then(() => {
        if (token !== this.token) return;
        this.yt.setRate(1);
        this.yt.setQuality(this.video || !this.library.settings.dataSaver ? "auto" : "tiny");
      })
      .catch((e) => token === this.token && this._fail(e.message));
  }

  /**
   * Il brano non c'è su YouTube (o nessun video si può riprodurre): lo cerchiamo su Bandcamp.
   * @param {string} failMsg  messaggio se non si trova nemmeno lì
   */
  async _tryAlternative(t, token, start, failMsg) {
    this.altTried = true;
    if (t && t.kind === "music" && this.alt && this.alt.available()) {
      try {
        const found = await this.alt.find(t);
        if (token !== this.token) return;
        if (found) {
          this._playAudioSource(found.stream, { kind: "bandcamp", page: found.page }, start, t);
          this.toast(tr("Not on YouTube: playing from Bandcamp"));
          this.save();
          return;
        }
      } catch (e) {
        console.warn("[player] Bandcamp non disponibile", e);
      }
      if (token !== this.token) return;
    }
    this._fail(failMsg);
  }

  /** Cerca in anticipo il video (e l'audio diretto) del prossimo brano: il passaggio è immediato. */
  _prefetchNext() {
    const n = this.peekNext();
    if (!n || n.kind !== "music") return;
    const video = this.video;
    const job = n.videoId ? Promise.resolve([{ videoId: n.videoId }]) : this.resolver.resolve(n, { video });
    job
      .then((cands) => {
        if (!video && cands && cands[0] && this.streams && this.streams.available()) return this.streams.audioUrl(cands[0].videoId);
        return null;
      })
      .catch(() => {});
  }

  /** A fine coda: aggiunge brani di artisti simili (radio di ListenBrainz). */
  async _extendWithRadio() {
    const t = this.current();
    const seed = t && (t.artists || []).find((a) => a.mbid);
    if (!seed) return false;
    try {
      const recs = await this.lb.artistRadio(seed.mbid);
      const have = new Set(this.queue.map((x) => x.id));
      const pick = shuffleInPlace(recs.filter((r) => !have.has(`mb:${r.recording_mbid}`))).slice(0, 20);
      if (!pick.length) return false;
      const meta = await this.lb.recordingMetadata(pick.map((r) => r.recording_mbid));
      const tracks = pick.filter((r) => meta[r.recording_mbid]).map((r) => fromLbMetadata(r.recording_mbid, meta[r.recording_mbid]));
      if (!tracks.length) return false;
      const start = this.queue.length;
      this.queue.push(...tracks);
      this.order.push(...tracks.map((_, i) => start + i));
      this.context = { type: "radio", title: `Radio · ${seed.name || t.artist}`, href: `/artist/${seed.mbid}` };
      this.toast(tr("Continuing with similar tracks"));
      this.emit("queue");
      return true;
    } catch (e) {
      console.warn("[player] radio non disponibile", e);
      return false;
    }
  }

  // --- Cronologia, avanzamento podcast, salvataggio --- //
  _maybeCount() {
    if (this.counted) return;
    const t = this.current();
    if (!t || this.time < Math.min(30, (this.duration || 60) * 0.5)) return;
    this.counted = true;
    this.library.addHistory(t, this.context);
  }

  _saveProgress(force, ended = false) {
    const t = this.current();
    if (!t || t.kind !== "episode") return;
    if (!force && Date.now() - this.lastProgress < 10000) return;
    this.lastProgress = Date.now();
    const dur = this.duration || t.duration || 0;
    if (ended) this.library.markEpisode(t.id, true);
    else if (this.time > 5) this.library.setEpisodeProgress(t.id, this.time, dur);
  }

  save() {
    this.lastSave = Date.now();
    if (!this.current()) return;
    try {
      // Coda lunga: salviamo una finestra attorno al brano attuale.
      let { queue, order, pos } = this;
      if (order.length > MAX_SAVED_QUEUE) {
        const from = Math.max(0, pos - 50);
        const ids = order.slice(from, from + MAX_SAVED_QUEUE);
        queue = ids.map((i) => this.queue[i]);
        order = ids.map((_, i) => i);
        pos = pos - from;
      }
      const data = {
        queue: queue.map(compact), order, pos, shuffle: this.shuffle, repeat: this.repeat,
        time: Math.floor(this.time), context: this.context,
      };
      this.storage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn("[player] salvataggio coda non riuscito", e);
    }
  }

  /** All'avvio: ripristina l'ultima coda in pausa (si riprende da dove si era rimasti). */
  restore() {
    try {
      const d = JSON.parse(this.storage.getItem(SAVE_KEY) || "null");
      if (!d || !Array.isArray(d.queue) || !d.queue.length) return;
      this.queue = d.queue;
      this.order = Array.isArray(d.order) && d.order.length === d.queue.length ? d.order : d.queue.map((_, i) => i);
      this.pos = Math.min(Math.max(0, d.pos || 0), this.order.length - 1);
      this.shuffle = !!d.shuffle;
      this.repeat = d.repeat || "off";
      this.context = d.context || null;
      this.time = this.resumeAt = d.time || 0;
      const t = this.current();
      this.duration = (t && t.duration) || 0;
      this.status = "idle";
      this.emit("track", t);
      this.emit("queue");
      this.emit("time", { time: this.time, duration: this.duration });
      this._updateMedia();
    } catch (e) {
      console.warn("[player] coda salvata non leggibile", e);
    }
  }

  /** Avvisa notifica Android e Media Session del browser. */
  _updateMedia() {
    const t = this.current();
    const state = !t
      ? "stopped"
      : this.status === "playing"
        ? "playing"
        : this.status === "loading" || this.status === "buffering"
          ? "buffering"
          : "paused";
    const art = t ? largerCover(t.cover, 500) : "";
    native.send("media", {
      state: this.status === "idle" ? "idle" : state,
      title: t ? t.title : "",
      artist: t ? t.artist : "",
      album: t ? t.album || t.podcastTitle || "" : "",
      artwork: art || "",
      duration: Math.round((this.duration || (t && t.duration) || 0) * 1000),
      position: Math.round(this.time * 1000),
      rate: t && t.kind === "episode" ? this.library.settings.podcastRate || 1 : 1,
      canNext: this.hasNext(),
    });
    if ("mediaSession" in navigator && t) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: t.title,
          artist: t.artist,
          album: t.album || "",
          artwork: art ? [{ src: art, sizes: "500x500" }] : [],
        });
        navigator.mediaSession.playbackState = state === "playing" ? "playing" : "paused";
      } catch {
        /* Media Session non disponibile */
      }
    }
  }
}

/** Mescola un array (Fisher-Yates) e lo restituisce. */
export function shuffleInPlace(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
