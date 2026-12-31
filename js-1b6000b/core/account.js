/**
 * Account Google e libreria sincronizzata tra dispositivi (telefono, computer, iPhone).
 *
 * Accesso: pagina di Google (flusso "implicito", solo nome ed email) → token di accesso →
 * Firebase Authentication (REST signInWithIdp) che dà una sessione lunga (refresh token), così
 * non serve rientrare ogni ora. La libreria sta in Firestore, nel documento users/<uid>,
 * compressa; le regole di Firestore permettono a ognuno solo il proprio documento.
 *
 * Dove si apre la pagina di Google:
 * - browser (computer, iPhone senza app): nella pagina stessa; Google torna su auth.html, che
 *   lascia il risultato in localStorage e riapre l'app;
 * - app Android: Google non permette l'accesso dentro un WebView → browser del telefono, poi
 *   auth.html riapre l'app con sonika://auth;
 * - app iPhone: finestra di accesso di sistema (ASWebAuthenticationSession) → sonika://auth.
 *
 * Sincronizzazione: ogni modifica alla libreria la fa diventare "più nuova" (stamp); dopo pochi
 * secondi la copia va nell'account. All'avvio si scarica la copia dell'account se è più nuova.
 * La prima volta su un dispositivo che ha già dati suoi, le due librerie vengono unite.
 */
import { Emitter } from "./emitter.js";
import * as native from "./native.js";
import { t } from "./i18n.js";
import { encodePayload, decodePayload } from "./share.js";
import { ACCOUNT_CONFIG } from "./account-config.js";
import { mergeLibraries } from "../library/library.js";

const KEY = "sonika:account";
const STATE_KEY = "sonika:auth-state";
const RESULT_KEY = "sonika:auth-result";
const FAST_TOPICS = ["artists", "liked", "playlists", "albums", "podcasts", "genres", "home", "settings", "all"];

function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
function writeJson(key, v) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* archivio non disponibile */
  }
}

/**
 * La libreria ha dati dell'utente? (anche se non è mai stata modificata dopo l'aggiornamento e
 * quindi non ha l'ora di modifica): al primo accesso va unita, non sostituita.
 */
export function hasContent(d) {
  if (!d) return false;
  const n = (o) => (Array.isArray(o) ? o.length : o ? Object.keys(o).length : 0);
  return n(d.artists) + n(d.albums) + n(d.liked) + n(d.playlists) + n(d.podcasts) + n(d.history) + n(d.settings && d.settings.genres) > 0;
}

/** Legge i parametri tornati da Google (frammento "#access_token=...&state=..."). */
export function parseAuthParams(s) {
  const p = new URLSearchParams(String(s || "").replace(/^[#?]/, ""));
  const token = p.get("access_token");
  const state = p.get("state");
  if (p.get("error")) return { error: p.get("error") };
  if (!token || !/^[\w.~+/=-]{20,4096}$/.test(token) || !state) return null;
  return { access_token: token, state };
}

export class AccountSync extends Emitter {
  /**
   * @param {object} deps
   * @param {import("../library/library.js").Library} deps.library
   * @param {object} [deps.config]  {apiKey, projectId, clientId}
   */
  constructor({ library, config = ACCOUNT_CONFIG }) {
    super();
    this.library = library;
    this.config = config;
    this.account = readJson(KEY); // {uid, email, name, photo, refreshToken, syncedStamp}
    this.idToken = null;
    this.idTokenExp = 0;
    this.status = "idle"; // idle | syncing | ok | error
    this.lastError = "";
    this.lastSync = this.account ? this.account.lastSync || 0 : 0;
    this.pushTimer = 0;
    this.applying = false;
  }

  /** true quando i dati del progetto Firebase sono stati inseriti (account-config.js). */
  get configured() {
    const c = this.config || {};
    return !!(c.apiKey && c.projectId && c.clientId);
  }

  get signedIn() {
    return !!(this.account && this.account.refreshToken);
  }

  /** All'avvio: completa un accesso in corso, scarica la copia dell'account, ascolta le modifiche. */
  start() {
    window.__sonikaAuth = (params) => this._fromShell(params);
    const pending = readJson(RESULT_KEY);
    if (pending) {
      writeJson(RESULT_KEY, null);
      this.completeSignIn(pending).catch((e) => this._error(e));
    } else if (this.signedIn) {
      this.syncNow().catch((e) => this._error(e));
    }
    this.library.on("change", (topic) => {
      if (this.applying || !this.signedIn) return;
      clearTimeout(this.pushTimer);
      this.pushTimer = setTimeout(() => this.syncNow().catch((e) => this._error(e)), FAST_TOPICS.includes(topic) ? 3000 : 20000);
    });
    // Tornando all'app (dal telefono o da un'altra scheda) controlla se ci sono novità.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this.signedIn && Date.now() - this.lastSync > 60000) this.syncNow().catch((e) => this._error(e));
    });
  }

  // --- Accesso --- //

  /** Apre la pagina di accesso di Google (nella pagina, nel browser o nella finestra di sistema). */
  async signIn() {
    if (!this.configured) throw new Error(t("Google sign-in is not set up yet"));
    const where = native.isIOSShell ? "ios" : native.isShell ? "android" : "web";
    const state = `${where}:${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    writeJson(STATE_KEY, state);
    const redirect = new URL("auth.html", location.origin + location.pathname).href;
    const url =
      "https://accounts.google.com/o/oauth2/v2/auth?" +
      new URLSearchParams({
        client_id: this.config.clientId,
        redirect_uri: redirect,
        response_type: "token",
        scope: "openid email profile",
        include_granted_scopes: "true",
        prompt: "select_account",
        state,
      });
    if (where === "ios") {
      const r = await native.request("auth", { url }, 10 * 60 * 1000);
      if (!r.url) throw new Error(t("Sign-in cancelled"));
      return this.completeSignIn(parseAuthParams(new URL(r.url).search));
    }
    if (where === "android") {
      native.send("open", { url });
      return null; // il risultato arriva con sonika://auth (window.__sonikaAuth)
    }
    location.href = url;
    return null;
  }

  _fromShell(params) {
    const p = params && params.access_token ? params : parseAuthParams(params && params.query);
    this.completeSignIn(p).catch((e) => this._error(e));
  }

  /** Token di Google → sessione Firebase → prima sincronizzazione. */
  async completeSignIn(p) {
    if (!p) throw new Error(t("Sign-in failed"));
    if (p.error) throw new Error(p.error === "access_denied" ? t("Sign-in cancelled") : t("Sign-in failed"));
    const expected = readJson(STATE_KEY);
    writeJson(STATE_KEY, null);
    if (!expected || p.state !== expected) throw new Error(t("Sign-in failed"));
    this._setStatus("syncing");
    const r = await this._post(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${this.config.apiKey}`, {
      postBody: `access_token=${encodeURIComponent(p.access_token)}&providerId=google.com`,
      requestUri: location.origin + location.pathname,
      returnIdpCredential: true,
      returnSecureToken: true,
    });
    this.account = { uid: r.localId, email: r.email || "", name: r.displayName || r.fullName || "", photo: r.photoUrl || "", refreshToken: r.refreshToken, syncedStamp: 0, lastSync: 0 };
    this.idToken = r.idToken;
    this.idTokenExp = Date.now() + (Number(r.expiresIn) || 3600) * 1000 - 60000;
    writeJson(KEY, this.account);
    this.emit("change");
    await this.syncNow();
    return this.account;
  }

  signOut() {
    clearTimeout(this.pushTimer);
    this.account = null;
    this.idToken = null;
    writeJson(KEY, null);
    this._setStatus("idle");
  }

  async _token() {
    if (this.idToken && Date.now() < this.idTokenExp) return this.idToken;
    const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${this.config.apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: this.account.refreshToken }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      // Sessione revocata o scaduta: si esce, i dati restano sul dispositivo.
      if (res.status === 400) this.signOut();
      throw new Error(t("Account session expired: sign in again"));
    }
    this.idToken = j.id_token;
    this.idTokenExp = Date.now() + (Number(j.expires_in) || 3600) * 1000 - 60000;
    if (j.refresh_token && j.refresh_token !== this.account.refreshToken) {
      this.account.refreshToken = j.refresh_token;
      writeJson(KEY, this.account);
    }
    return this.idToken;
  }

  async _post(url, body) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((j.error && j.error.message) || `HTTP ${res.status}`);
    return j;
  }

  // --- Sincronizzazione --- //

  _docUrl() {
    return `https://firestore.googleapis.com/v1/projects/${this.config.projectId}/databases/(default)/documents/users/${this.account.uid}`;
  }

  async _pull() {
    const res = await fetch(this._docUrl(), { headers: { Authorization: `Bearer ${await this._token()}` } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(t("Sync failed (HTTP {status})", { status: res.status }));
    const doc = await res.json();
    const f = doc.fields || {};
    if (!f.data || !f.data.stringValue) return null;
    return { stamp: Number((f.stamp && f.stamp.integerValue) || 0), data: await decodePayload(f.data.stringValue) };
  }

  async _push() {
    const data = this.library.syncData();
    const body = {
      fields: {
        data: { stringValue: await encodePayload(data) },
        stamp: { integerValue: String(this.library.stamp || Date.now()) },
        app: { stringValue: "sonika" },
      },
    };
    const res = await fetch(this._docUrl(), { method: "PATCH", headers: { Authorization: `Bearer ${await this._token()}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(t("Sync failed (HTTP {status})", { status: res.status }));
  }

  /** Allinea dispositivo e account: scarica se l'account è più nuovo, altrimenti carica. */
  async syncNow() {
    if (!this.signedIn || !this.configured) return;
    if (this.running) return this.running;
    this.running = (async () => {
      this._setStatus("syncing");
      try {
        const remote = await this._pull();
        const local = this.library.stamp;
        const first = !this.account.syncedStamp;
        if (remote && first && hasContent(this.library.d)) {
          // Primo accesso da un dispositivo che ha già dati suoi: si uniscono le due librerie.
          this._apply(mergeLibraries(this.library.syncData(), remote.data));
          this.library.d.stamp = Date.now();
          await this._push();
        } else if (remote && remote.stamp > local) {
          this._apply({ ...remote.data, stamp: remote.stamp });
        } else if (!remote || local > remote.stamp) {
          await this._push();
        }
        this.account.syncedStamp = this.library.stamp || Date.now();
        this.account.lastSync = this.lastSync = Date.now();
        writeJson(KEY, this.account);
        this._setStatus("ok");
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  _apply(data) {
    this.applying = true;
    try {
      this.library.replaceFromSync(data);
    } finally {
      this.applying = false;
    }
  }

  _error(e) {
    console.warn("[account]", e);
    this.lastError = (e && e.message) || String(e);
    this._setStatus(this.signedIn ? "error" : "idle");
  }

  _setStatus(s) {
    this.status = s;
    this.emit("change");
  }
}
