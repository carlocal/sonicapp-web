/**
 * Accesso alla rete.
 *
 * - Servizi che permettono le richieste dal browser (MusicBrainz, ListenBrainz, Cover Art Archive,
 *   LRCLIB, Wikipedia...): fetch normale.
 * - Servizi che non lo permettono (YouTube, feed RSS dei podcast): `corsFree: true`.
 *   Nell'app Android la richiesta la fa il guscio; in locale (localhost) la fa il server di
 *   sviluppo (tools/devserver.py, indirizzo /__proxy). Altrove non è possibile.
 */
import * as native from "./native.js";
import { sleep } from "./dom.js";
import { t } from "./i18n.js";

const DEV_PROXY = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "/__proxy" : null;

export class HttpError extends Error {
  constructor(status, url) {
    super(t("HTTP {status} from {host}", { status, host: new URL(url).hostname }));
    this.status = status;
    this.url = url;
  }
}

let personalProxy = "";

/** Proxy personale (Impostazioni → iPhone e computer), es. un Cloudflare Worker: vedi README. */
export function setProxy(url) {
  personalProxy = /^https:\/\//.test(url || "") ? url.replace(/\/$/, "") : "";
}

/** true se questo ambiente può fare richieste "corsFree" (app Android, server di sviluppo, proxy). */
export function canBypassCors() {
  return native.isShell || !!DEV_PROXY || !!personalProxy;
}

/**
 * Richiesta HTTP.
 * @param {string} url
 * @param {object} [o]
 * @param {string} [o.method]
 * @param {object} [o.headers]
 * @param {string|object|null} [o.body]  gli oggetti vengono inviati come JSON
 * @param {boolean} [o.corsFree]
 * @param {"json"|"text"} [o.as]
 * @param {number} [o.timeout]
 * @param {number} [o.retries]  nuovi tentativi su 429/503 ed errori di rete
 * @returns {Promise<any>}
 */
export async function http(url, o = {}) {
  const { method = "GET", corsFree = false, as = "json", timeout = 20000, retries = 0 } = o;
  let headers = { ...(o.headers || {}) };
  let body = o.body ?? null;
  if (body && typeof body === "object") {
    body = JSON.stringify(body);
    headers["Content-Type"] = headers["Content-Type"] || "application/json";
  }
  for (let attempt = 0; ; attempt++) {
    try {
      const text = corsFree
        ? await corsFreeFetch(url, method, headers, body, timeout)
        : await directFetch(url, method, headers, body, timeout);
      return as === "json" ? JSON.parse(text) : text;
    } catch (e) {
      const retryable = !(e instanceof HttpError) || e.status === 429 || e.status === 503 || e.status >= 520;
      if (attempt >= retries || !retryable) throw e;
      await sleep(700 * 2 ** attempt + Math.random() * 400);
    }
  }
}

async function directFetch(url, method, headers, body, timeout) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { method, headers, body, signal: ctrl.signal });
    if (!res.ok) throw new HttpError(res.status, url);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

async function corsFreeFetch(url, method, headers, body, timeout) {
  if (native.isShell && (await native.ready())) {
    const r = await native.request("fetch", { method, url, headers, body }, timeout + 5000);
    if (r.status >= 400 || r.status === 0) throw new HttpError(r.status || 599, url);
    return r.body;
  }
  const proxy = DEV_PROXY || personalProxy;
  if (proxy) {
    const res = await fetch(`${proxy}?url=${encodeURIComponent(url)}`, {
      method,
      body,
      headers: { "X-Sonic-Headers": JSON.stringify(headers), "Content-Type": headers["Content-Type"] || "text/plain" },
    });
    if (!res.ok) throw new HttpError(res.status, url);
    return await res.text();
  }
  // Senza app né proxy: proviamo comunque (alcuni feed dei podcast permettono la lettura dal browser).
  try {
    return await directFetch(url, method, {}, body, timeout);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    // needsApp: il player lo riconosce così (il testo cambia con la lingua).
    throw Object.assign(new Error(t("This content opens in the Sonika app for Android or iPhone (or with a personal proxy, see Settings)")), { needsApp: true });
  }
}
