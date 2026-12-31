/**
 * Ponte con il guscio nativo (app Sonika per Android e per iPhone).
 *
 * Android manda a questa pagina una MessagePort (vedi lo script in testa a index.html): è un
 * canale che solo la nostra pagina riceve, non i riquadri di YouTube. L'app iPhone crea un oggetto
 * equivalente (`window.__sonicPort`) prima che la pagina parta. Sul canale passano messaggi JSON
 * con un campo "op":
 *   pagina → app:  fetch, media, fullscreen, open, save, share, hello
 *   app → pagina:  risposte (stesso "id") e avvisi: media-cmd, lifecycle
 * Nel browser normale il guscio non c'è: isShell è false e le funzioni non fanno nulla.
 */
import { t as tr } from "./i18n.js";

// Il guscio aggiunge "Sonika/x.y.z" allo User-Agent ("SonicApp/" nella versione Android 1.0.0);
// l'app iPhone anche "SonikaIOS".
const SHELL_UA = /\b(?:Sonika|SonicApp)\/([\d.]+)/;
export const isShell = SHELL_UA.test(navigator.userAgent);
export const isIOSShell = isShell && /\bSonikaIOS\b/.test(navigator.userAgent);
/** "android", "ios" o null (browser). */
export const platform = isShell ? (isIOSShell ? "ios" : "android") : null;

let port = null;
let seq = 0;
const waiters = [];
const pending = new Map();
const handlers = new Map();

function attach(p) {
  if (!p || p === port) return;
  port = p;
  port.onmessage = (e) => onMessage(e.data);
  waiters.splice(0).forEach((w) => w());
}

function onMessage(data) {
  let msg;
  try {
    msg = JSON.parse(data);
  } catch {
    return;
  }
  if (msg.id != null && pending.has(msg.id)) {
    const done = pending.get(msg.id);
    pending.delete(msg.id);
    done(msg);
    return;
  }
  const set = handlers.get(msg.op);
  if (set) set.forEach((fn) => fn(msg));
}

attach(window.__sonicPort);
window.addEventListener("sonicport", () => attach(window.__sonicPort));

/**
 * Attende il canale con l'app (subito false se non siamo nel guscio).
 * @param {number} [timeoutMs]
 * @returns {Promise<boolean>}
 */
export function ready(timeoutMs = 8000) {
  if (!isShell) return Promise.resolve(false);
  if (port) return Promise.resolve(true);
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(false), timeoutMs);
    waiters.push(() => {
      clearTimeout(t);
      resolve(true);
    });
  });
}

/**
 * Richiesta con risposta.
 * @param {string} op
 * @param {object} payload
 * @param {number} [timeoutMs]
 * @returns {Promise<object>}
 */
export async function request(op, payload = {}, timeoutMs = 30000) {
  if (!(await ready())) throw new Error(tr("Sonika app not available"));
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      pending.delete(id);
      reject(new Error(tr("No response from the app ({op})", { op })));
    }, timeoutMs);
    pending.set(id, (msg) => {
      clearTimeout(t);
      if (msg.error) reject(new Error(msg.error));
      else resolve(msg);
    });
    port.postMessage(JSON.stringify({ ...payload, op, id }));
  });
}

/** Messaggio senza risposta (ignorato fuori dal guscio). */
export function send(op, payload = {}) {
  if (port) port.postMessage(JSON.stringify({ ...payload, op }));
}

/** Ascolta gli avvisi dell'app. Restituisce la funzione per smettere. */
export function on(op, fn) {
  if (!handlers.has(op)) handlers.set(op, new Set());
  handlers.get(op).add(fn);
  return () => handlers.get(op).delete(fn);
}

/** Versione del guscio (Android o iPhone), se presente ("1.0.0"). */
export function shellVersion() {
  const m = navigator.userAgent.match(SHELL_UA);
  return m ? m[1] : null;
}

/**
 * true se il guscio è almeno alla versione indicata (per le funzioni nuove). Le versioni sono
 * dell'app Android: l'app iPhone ha già tutte le funzioni del canale.
 */
export function shellAtLeast(min) {
  if (isIOSShell) return true;
  const v = shellVersion();
  if (!v) return false;
  const a = v.split(".").map(Number);
  const b = min.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return true;
}
