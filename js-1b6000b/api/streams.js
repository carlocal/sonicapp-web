/**
 * Audio diretto da YouTube (la "corsia veloce", come le app tipo BitChord): invece di caricare il
 * lettore video incorporato, chiediamo a YouTube il file audio del video (m4a/AAC) e lo suoniamo
 * con un normale elemento <audio>. Parte prima, consuma meno dati, non ha pubblicità e su iPhone
 * continua a schermo bloccato.
 *
 * Non sempre YouTube lo concede (a volte chiede l'accesso o rifiuta il file): in quel caso il
 * player torna da solo al lettore incorporato. Serve una richiesta senza i limiti del browser
 * (app Sonika, server di sviluppo o proxy personale).
 */
import { http, canBypassCors } from "../core/net.js";

const PLAYER_URL = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false";
const BAD_TTL = 6 * 3600 * 1000; // un video rifiutato non si riprova per qualche ora

// Client di YouTube che restituiscono indirizzi audio diretti (senza firma da decifrare).
const CLIENTS = [
  {
    name: "ANDROID_VR",
    id: "28",
    context: { clientName: "ANDROID_VR", clientVersion: "1.60.19", deviceMake: "Oculus", deviceModel: "Quest 3", androidSdkVersion: 32, osName: "Android", osVersion: "12L" },
    ua: "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
  },
  {
    name: "IOS",
    id: "5",
    context: { clientName: "IOS", clientVersion: "20.10.4", deviceMake: "Apple", deviceModel: "iPhone16,2", osName: "iPhone", osVersion: "18.3.2.22D82" },
    ua: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
  },
];

/**
 * Sceglie il formato audio dalla risposta del "player" di YouTube.
 * Preferisce m4a/AAC (itag 140, va ovunque), poi qualsiasi audio/mp4 con indirizzo diretto.
 * @returns {{url: string, expires: number, mime: string, bitrate: number}|null}
 */
export function pickAudioFormat(player) {
  if (!player || !player.playabilityStatus || player.playabilityStatus.status !== "OK") return null;
  const fmts = ((player.streamingData && player.streamingData.adaptiveFormats) || []).filter((f) => f.url && /^audio\/mp4/.test(f.mimeType || ""));
  if (!fmts.length) return null;
  const best = fmts.find((f) => f.itag === 140) || fmts.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
  let expires = Date.now() + 5 * 3600 * 1000;
  try {
    const e = Number(new URL(best.url).searchParams.get("expire"));
    if (e) expires = e * 1000;
  } catch {
    /* indirizzo senza scadenza leggibile */
  }
  return { url: best.url, expires, mime: best.mimeType, bitrate: best.bitrate || 0 };
}

export class StreamResolver {
  constructor() {
    this.ok = new Map(); // videoId → {url, expires}
    this.bad = new Map(); // videoId → quando è stato rifiutato
    this.pending = new Map();
    // Su alcune reti YouTube rifiuta sempre l'audio diretto: dopo 3 rifiuti di fila si usa
    // subito il lettore incorporato per mezz'ora, senza perdere tempo a ogni brano.
    this.streak = 0;
    this.pausedUntil = 0;
  }

  /** true se in questo ambiente si può chiedere l'audio diretto. */
  available() {
    return canBypassCors() && Date.now() >= this.pausedUntil;
  }

  /** L'audio diretto è partito davvero: la rete lo permette. */
  markGood() {
    this.streak = 0;
  }

  /** Il video è stato rifiutato di recente (non riprovare). */
  isBad(videoId) {
    const at = this.bad.get(videoId);
    return !!at && Date.now() - at < BAD_TTL;
  }

  /** Il file audio non si è riprodotto: si usa il lettore incorporato. */
  markBad(videoId) {
    this.bad.set(videoId, Date.now());
    this.ok.delete(videoId);
    this.streak += 1;
    if (this.streak >= 3) {
      this.pausedUntil = Date.now() + 30 * 60 * 1000;
      this.streak = 0;
    }
  }

  /**
   * Indirizzo dell'audio di un video, o null se YouTube non lo concede.
   * @param {string} videoId
   * @returns {Promise<string|null>}
   */
  async audioUrl(videoId) {
    if (!videoId || !this.available() || this.isBad(videoId)) return null;
    const known = this.ok.get(videoId);
    if (known && known.expires - Date.now() > 10 * 60 * 1000) return known.url;
    if (this.pending.has(videoId)) return this.pending.get(videoId);
    const job = this._fetch(videoId).finally(() => this.pending.delete(videoId));
    this.pending.set(videoId, job);
    return job;
  }

  async _fetch(videoId) {
    for (const c of CLIENTS) {
      try {
        const player = await http(PLAYER_URL, {
          method: "POST",
          corsFree: true,
          timeout: 8000,
          headers: { "User-Agent": c.ua, "X-YouTube-Client-Name": c.id, "X-YouTube-Client-Version": c.context.clientVersion },
          body: { context: { client: { ...c.context, hl: "en", gl: "US" } }, videoId, contentCheckOk: true, racyCheckOk: true },
        });
        const fmt = pickAudioFormat(player);
        if (fmt) {
          this.ok.set(videoId, fmt);
          return fmt.url;
        }
      } catch (e) {
        console.warn(`[streams] ${c.name} non disponibile`, e);
      }
    }
    this.markBad(videoId);
    return null;
  }
}
