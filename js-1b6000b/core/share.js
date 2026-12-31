/**
 * Condivisione del profilo (artisti seguiti, podcast attivati) con un link.
 * Il profilo viaggia dentro il link stesso (#/import?d=...): JSON compresso e codificato
 * base64url. Nessun server, nessun account.
 */
import * as native from "./native.js";
import { t } from "./i18n.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_ITEMS = 300;

function b64url(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

/** Oggetto → testo per il link ("z" = compresso, "j" = solo codificato). */
export async function encodePayload(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream === "function") {
    try {
      return "z" + b64url(await pipe(bytes, new CompressionStream("deflate-raw")));
    } catch {
      /* compressione non disponibile: si usa il testo semplice */
    }
  }
  return "j" + b64url(bytes);
}

/** Testo del link → oggetto. */
export async function decodePayload(s) {
  const kind = String(s || "")[0];
  let bytes = fromB64url(String(s).slice(1));
  if (kind === "z") bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
  else if (kind !== "j") throw new Error(t("Link not recognised"));
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Profilo compatto della libreria (artisti e/o podcast). */
export function buildProfile(lib, { artists = true, podcasts = true } = {}) {
  return {
    v: 1,
    n: lib.settings.profileName || "",
    a: artists ? lib.artists.map((a) => [a.mbid, a.name, a.image || ""]) : [],
    p: podcasts ? lib.podcasts.map((p) => [p.id, p.kind, p.title, p.author || "", p.art || "", p.feedUrl || "", p.channelId || ""]) : [],
  };
}

const text = (v, max = 200) => String(v == null ? "" : v).slice(0, max);
const httpsOrNull = (u) => (/^https:\/\/[^\s"'<>]+$/.test(String(u || "")) ? String(u) : null);

/**
 * Profilo ricevuto da un link (dati non fidati): solo i campi attesi, controllati.
 * @returns {{name: string, artists: object[], podcasts: object[]}}
 */
export function parseProfile(o) {
  if (!o || o.v !== 1) throw new Error(t("Invalid share link"));
  const artists = (Array.isArray(o.a) ? o.a : [])
    .slice(0, MAX_ITEMS)
    .filter((x) => Array.isArray(x) && UUID.test(x[0]))
    .map((x) => ({ mbid: x[0], name: text(x[1]) || t("Artist"), image: httpsOrNull(x[2]) }));
  const podcasts = (Array.isArray(o.p) ? o.p : [])
    .slice(0, MAX_ITEMS)
    .filter((x) => Array.isArray(x) && /^(rss|yt):[\w-]+$/.test(x[0]))
    .map((x) => {
      const kind = x[1] === "yt" ? "yt" : "rss";
      const feedUrl = /^https?:\/\/[^\s"'<>]+$/.test(String(x[5] || "")) ? String(x[5]) : null;
      const channelId = /^UC[\w-]{10,40}$/.test(String(x[6] || "")) ? String(x[6]) : null;
      return { id: x[0], kind, title: text(x[2]) || "Podcast", author: text(x[3]), art: httpsOrNull(x[4]), feedUrl, channelId };
    })
    .filter((p) => (p.kind === "rss" ? !!p.feedUrl : !!p.channelId));
  return { name: text(o.n, 40), artists, podcasts };
}

/** Indirizzo dell'app (senza parametri), per i link. */
export function appBaseUrl() {
  return location.origin + location.pathname;
}

/** Link di condivisione di un profilo. */
export async function profileLink(lib, opts) {
  return `${appBaseUrl()}#/import?d=${await encodePayload(buildProfile(lib, opts))}`;
}

/** Estrae il codice "d=" da un link incollato. */
export function codeFromLink(link) {
  const m = String(link || "").match(/[?&]d=([zj][\w-]+)/);
  return m ? m[1] : null;
}

/** Condivide un link: app Android → menu Condividi; iPhone/PC → condivisione del sistema o copia. */
export async function shareLink({ title, text: body, url }, toast) {
  if (native.isShell && native.shellAtLeast("1.1.0")) {
    native.send("share", { title, text: `${body}\n${url}` });
    return;
  }
  if (navigator.share) {
    try {
      await navigator.share({ title, text: body, url });
      return;
    } catch (e) {
      if (e && e.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast(t("Link copied: paste it wherever you like"));
  } catch {
    window.prompt(t("Copy this link:"), url);
  }
}
