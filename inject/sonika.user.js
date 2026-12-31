// ==UserScript==
// @name         Sonika - no ads
// @description  Removes ads from the YouTube player inside Sonika (same script as the Sonika apps).
// @version      1.0.2
// @match        https://www.youtube.com/embed/*
// @match        https://www.youtube-nocookie.com/embed/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// @updateURL    https://carlocal.github.io/sonicapp-web/inject/sonika.user.js
// @downloadURL  https://carlocal.github.io/sonicapp-web/inject/sonika.user.js
// ==/UserScript==

// Solo dentro Sonika: la pagina che contiene il lettore deve essere https://carlocal.github.io o http://localhost:8095.
(function () {
  var parent = (location.ancestorOrigins && location.ancestorOrigins[0]) || document.referrer || "";
  var allowed = ["https://carlocal.github.io","http://localhost:8095"];
  for (var i = 0; i < allowed.length; i++) if (parent.indexOf(allowed[i]) === 0) { window.__sonikaHost = true; break; }
})();
if (window.__sonikaHost) {
/*
 * Sonika - script inserito dall'app Android nel lettore di YouTube (youtube.com/embed/...).
 * Lo scarica il guscio da GitHub Pages (con una copia salvata nell'app) e lo mette in testa
 * alla pagina del lettore, prima del codice di YouTube.
 *
 * Fa quattro cose:
 *  1. pubblicità: le toglie dai dati che YouTube manda al lettore; se una parte comunque la
 *     silenzia, la porta alla fine, prova "Salta" e avvisa Sonika, che mostra "Caricamento…";
 *  2. ascolto in background: il lettore crede di essere sempre visibile, anche a schermo spento;
 *  3. risparmio dati: in modalità audio chiede la qualità video più bassa;
 *  4. pulizia: nasconde titolo, logo, schede e "altri video" sopra il video.
 *
 * Stesse tecniche del modulo anti-pubblicità di Tubotì, scritte da zero.
 */
(function () {
  "use strict";
  var VERSION = "1.0.2";
  if (window.__sonicYT) return;
  window.__sonicYT = VERSION;
  if (!/(^|\.)youtube(-nocookie)?\.com$/.test(location.hostname)) return;
  if (location.pathname.indexOf("/embed/") !== 0) return;

  var AD_RATE = 16;
  var CHECK_MS = 250;
  var AD_KEYS = ["adPlacements", "playerAds", "adSlots", "adBreakHeartbeatParams", "adBreakParams"];
  var SKIP_SELECTORS = [
    ".ytp-ad-skip-button", ".ytp-ad-skip-button-modern", ".ytp-skip-ad-button",
    ".ytp-ad-skip-button-slot button", "button[class*='skip']"
  ];
  var stats = { stripped: 0, ads: 0, jumps: 0, skips: 0 };

  function toParent(msg) {
    msg.sonicYT = VERSION;
    msg.stats = stats;
    try { window.parent.postMessage(msg, "*"); } catch (e) { /* niente */ }
  }

  // --- 2. Sempre "visibile": niente pausa quando l'app va in background --- //
  try {
    var proto = Document.prototype;
    Object.defineProperty(proto, "hidden", { configurable: true, get: function () { return false; } });
    Object.defineProperty(proto, "webkitHidden", { configurable: true, get: function () { return false; } });
    Object.defineProperty(proto, "visibilityState", { configurable: true, get: function () { return "visible"; } });
    Object.defineProperty(proto, "webkitVisibilityState", { configurable: true, get: function () { return "visible"; } });
  } catch (e) { /* proprietà non ridefinibili: pazienza */ }
  // Sulla finestra, in cattura: è il primo punto del percorso dell'evento.
  var swallow = function (e) { e.stopImmediatePropagation(); };
  window.addEventListener("visibilitychange", swallow, true);
  window.addEventListener("webkitvisibilitychange", swallow, true);
  document.addEventListener("visibilitychange", swallow, true);
  document.addEventListener("webkitvisibilitychange", swallow, true);

  // --- 1a. Togliere le pubblicità dai dati del lettore --- //
  function strip(o, depth) {
    if (!o || typeof o !== "object" || depth > 4) return false;
    var hit = false;
    for (var i = 0; i < AD_KEYS.length; i++) {
      if (o[AD_KEYS[i]]) { delete o[AD_KEYS[i]]; hit = true; }
    }
    if (o.playerResponse && strip(o.playerResponse, depth + 1)) hit = true;
    if (o.embedded_player_response && typeof o.embedded_player_response === "object" &&
        strip(o.embedded_player_response, depth + 1)) hit = true;
    return hit;
  }
  function counted(o) {
    try {
      if (strip(o, 0)) { stats.stripped++; toParent({ type: "stats" }); }
    } catch (e) { /* dati inattesi: restano come sono */ }
    return o;
  }
  var origParse = JSON.parse;
  JSON.parse = function () { return counted(origParse.apply(this, arguments)); };
  if (window.Response && Response.prototype.json) {
    var origJson = Response.prototype.json;
    Response.prototype.json = function () { return origJson.apply(this, arguments).then(counted); };
  }
  ["ytInitialPlayerResponse", "ytplayer"].forEach(function (k) {
    try { if (window[k]) counted(window[k].config ? window[k].config : window[k]); } catch (e) { /* niente */ }
  });

  // --- 3. Qualità video, comandata da Sonika --- //
  var wanted = "tiny";
  function applyQuality() {
    var p = document.getElementById("movie_player");
    if (!p || !p.setPlaybackQualityRange) return;
    try {
      var q = wanted;
      if (q === "auto") {
        var levels = p.getAvailableQualityLevels ? p.getAvailableQualityLevels() : [];
        q = levels.indexOf("hd720") >= 0 ? "hd720" : (levels[0] || "auto");
      }
      if (p.getPlaybackQuality && p.getPlaybackQuality() === q) return;
      p.setPlaybackQualityRange(q, q);
      if (p.setPlaybackQuality) p.setPlaybackQuality(q);
    } catch (e) { /* lettore non pronto */ }
  }
  window.addEventListener("message", function (e) {
    if (e.source !== window.parent || !e.data || e.data.sonicCmd !== "quality") return;
    wanted = String(e.data.value || "tiny");
    applyQuality();
  });

  // --- 4. Pulizia del riquadro --- //
  function addStyle() {
    // Niente pulsanti di YouTube sopra il video (i comandi sono quelli di Sonika). Gli elementi
    // della pubblicità restano visibili: servono allo script per premere "Salta".
    var css = ".ytp-chrome-top,.ytp-chrome-bottom,.ytp-gradient-top,.ytp-gradient-bottom,.ytp-large-play-button," +
      ".ytp-title,.ytp-show-cards-title,.ytp-pause-overlay,.ytp-watermark,.ytp-caption-window-container," +
      ".ytp-ce-element,.ytp-endscreen-content,.html5-endscreen,.ytp-impression-link,.ytp-youtube-button," +
      ".ytp-paid-content-overlay,.iv-branding,.ytp-cards-button,.ytp-cards-teaser,.ytp-suggested-action," +
      ".ytp-overflow-button,.ytp-share-button,.ytp-contextmenu," +
      // interfaccia del lettore mobile (WebView di Android)
      ".player-controls-top,.player-controls-background,.player-control-play-pause-icon,.player-controls-bottom," +
      ".ytwPlayerMiddleControlsA11ySeekButton,.fullscreen-action-menu,.fullscreen-controls,.ytmVideoInfoHost," +
      ".watch-on-youtube-button-wrapper,.ytFullscreenVideoRecommendationsHost{display:none!important}";
    var s = document.createElement("style");
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addStyle);
  else addStyle();

  // --- 1b. Pubblicità partita comunque --- //
  var inAd = false, saved = null, jumped = false, clicked = false, lastQ = 0;

  function clickSkip(player) {
    for (var i = 0; i < SKIP_SELECTORS.length; i++) {
      var b = player.querySelector(SKIP_SELECTORS[i]);
      if (b && b.offsetParent !== null) {
        try { b.click(); } catch (e) { /* niente */ }
        if (!clicked) { clicked = true; stats.skips++; toParent({ type: "stats" }); }
        return;
      }
    }
  }

  function jumpToEnd(video) {
    var d = video.duration;
    if (!d || !isFinite(d) || video.currentTime >= d - 0.3) return;
    try { video.currentTime = d - 0.1; } catch (e) { return; }
    if (!jumped) { jumped = true; stats.jumps++; toParent({ type: "stats" }); }
  }

  setInterval(function () {
    var player = document.querySelector(".html5-video-player");
    if (!player) return;
    var ad = /\bad-(showing|interrupting)\b/.test(player.className);
    var video = player.querySelector("video");
    if (ad) {
      if (!inAd) {
        inAd = true;
        jumped = false;
        clicked = false;
        stats.ads++;
        saved = video ? { muted: video.muted, rate: video.playbackRate || 1 } : null;
        toParent({ type: "ad", on: true });
      }
      if (video) {
        video.muted = true;
        if (video.playbackRate !== AD_RATE) { try { video.playbackRate = AD_RATE; } catch (e) { /* niente */ } }
        jumpToEnd(video);
      }
      clickSkip(player);
    } else {
      if (inAd) {
        inAd = false;
        if (video && saved) {
          video.muted = saved.muted;
          try { video.playbackRate = saved.rate; } catch (e) { /* niente */ }
        }
        toParent({ type: "ad", on: false });
      }
      var now = Date.now();
      if (now - lastQ > 2000) { lastQ = now; applyQuality(); }
    }
  }, CHECK_MS);

  toParent({ type: "probe", where: location.hostname });
})();

}
