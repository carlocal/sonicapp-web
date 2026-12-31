/** Impostazioni: lingua, aspetto, profilo e condivisione, riproduzione, iPhone/PC, libreria, informazioni. */
import { h, mount } from "../../core/dom.js";
import * as native from "../../core/native.js";
import { canBypassCors } from "../../core/net.js";
import { codeFromLink } from "../../core/share.js";
import { t, lang, locale, setLang, LANGS } from "../../core/i18n.js";
import { icon } from "../icons.js";
import { openSheet, promptText, switchEl } from "../components.js";
import { ARTIST_VIEWS, LOGO_SIZES, TEXT_SIZES, applyTextSize, openArtistViewSheet, segmented } from "../display.js";
import { openExternal } from "./artist.js";
import { shareProfile } from "./library.js";

export async function settingsView(app, ctx, root) {
  const lib = app.library;
  const s = lib.settings;
  const probe = app.engine.probe;
  const shell = native.shellVersion();
  const build = window.SONIC_BUILD && !window.SONIC_BUILD.startsWith("__") ? window.SONIC_BUILD : t("development");

  const row = (title, sub, right, onclick) => h("div.setting", onclick ? { onclick, style: { cursor: "pointer" } } : null, h("div.grow", null, h("div.t", null, title), sub ? h("div.s", null, sub) : null), right);
  const fileInput = h("input", { type: "file", accept: "application/json,.json", hidden: true });
  fileInput.addEventListener("change", async () => {
    const f = fileInput.files && fileInput.files[0];
    if (!f) return;
    try {
      lib.importJson(await f.text());
      app.toast(t("Library imported"));
      setTimeout(() => location.reload(), 800);
    } catch (e) {
      app.toast(e.message);
    }
  });

  const rerender = () => ctx.isCurrent() && settingsView(app, ctx, root);
  if (app.account && !root.__accountHooked) {
    // Stato dell'account (accesso, sincronizzazione) aggiornato mentre la pagina è aperta.
    root.__accountHooked = true;
    const off = app.account.on("change", () => (ctx.isCurrent() ? rerender() : off()));
  }

  // Lingua: titolo fisso in entrambe le lingue, così si trova anche senza capire quella attuale.
  const langName = (LANGS.find((l) => l.code === lang()) || LANGS[0]).name;
  const pickLang = () =>
    openSheet({
      head: { title: "Language · Lingua" },
      items: LANGS.map((l) => ({
        icon: l.code === lang() ? "check" : "right",
        label: l.name,
        onclick: () => {
          if (l.code === lang()) return;
          setLang(l.code);
          location.reload();
        },
      })),
    });

  mount(
    root,
    h("div.page-head", null, h("div.kicker", null, "Настройки · " + t("Settings")), h("h1.page-title", null, t("Settings"))),
    accountGroup(app, row, rerender),
    h(
      "div.settings-group",
      null,
      h("h3", null, t("Language")),
      row("Language · Lingua", langName, icon("right"), pickLang),
    ),
    h(
      "div.settings-group",
      null,
      h("h3", null, t("Display")),
      h(
        "div.setting.setting-col",
        null,
        h("div.grow", null, h("div.t", null, t("Text size")), h("div.s.text-sample", null, t("Sample text: Karma Police · Radiohead"))),
        segmented(TEXT_SIZES, TEXT_SIZES.some((x) => x.id === s.textSize) ? s.textSize : "m", (v) => {
          lib.setSetting("textSize", v);
          applyTextSize(v);
        }),
      ),
      row(
        t("Favourite artists"),
        t("{view} · logo size: {size}", {
          view: t((ARTIST_VIEWS.find((v) => v.id === s.artistsView) || ARTIST_VIEWS[0]).label),
          size: t((LOGO_SIZES.find((v) => v.id === s.logoSize) || LOGO_SIZES[1]).label).toLowerCase(),
        }),
        icon((ARTIST_VIEWS.find((v) => v.id === s.artistsView) || ARTIST_VIEWS[0]).icon),
        () => openArtistViewSheet(app, rerender),
      ),
    ),
    h(
      "div.settings-group",
      null,
      h("h3", null, t("Profile and sharing")),
      row(t("Profile name"), s.profileName || t("Optional: shown in the links you share"), icon("edit"), async () => {
        const n = await promptText(t("Profile name"), s.profileName || "", t("Save"));
        if (n !== null) {
          lib.setSetting("profileName", n.slice(0, 40));
          rerender();
        }
      }),
      row(t("Share my profile"), t("Followed artists and enabled podcasts, in one link"), icon("share"), () => shareProfile(app, { artists: true, podcasts: true })),
      row(t("Import from a link"), t("Open a profile someone shared with you"), icon("download"), async () => {
        const link = await promptText(t("Paste the link you received"), "", t("Open"));
        if (!link) return;
        const code = codeFromLink(link);
        if (!code) return app.toast(t("This is not a Sonika share link"));
        app.router.go(`/import?d=${code}`);
      }),
    ),
    h(
      "div.settings-group",
      null,
      h("h3", null, t("Playback")),
      row(t("Data saver"), t("When you're only listening, the video loads at the lowest quality."), switchEl(s.dataSaver, (v) => { lib.setSetting("dataSaver", v); app.engine.setQuality(app.player.video || !v ? "auto" : "tiny"); })),
      row(t("Automatic radio"), t("When the queue ends, keeps playing tracks by similar artists."), switchEl(s.autoRadio, (v) => lib.setSetting("autoRadio", v))),
      row(t("Home"), t("Artists, genres and sections to show"), icon("right"), () => app.router.go("/home/edit")),
      shell
        ? row(
            t("Ad blocker"),
            probe ? t("Active in the player (version {v}). Ads removed: {stripped}, skipped: {skipped}.", { v: probe.version, stripped: probe.stats ? probe.stats.stripped : 0, skipped: probe.stats ? probe.stats.ads : 0 }) : t("Turns on with the first track you play."),
            h("span", null, h("span.status-dot" + (probe ? ".ok" : "")), probe ? t("Active") : "—"),
          )
        : null,
    ),
    shell ? null : adBlockGuide(probe),
    shell
      ? null
      : h(
          "div.settings-group",
          null,
          h("h3", null, t("iPhone and computer")),
          h("p.s.pad", null, t("Without the Android app, YouTube search goes through Invidious (a public service, sometimes slow or down) or through your own proxy. You can change them here.")),
          row(t("Invidious instances"), (s.invidious || []).join(", ") || t("No instances"), icon("edit"), async () => {
            const v = await promptText(t("Invidious addresses (comma-separated)"), (s.invidious || []).join(", "), t("Save"));
            if (v === null) return;
            lib.setSetting("invidious", v.split(",").map((x) => x.trim().replace(/\/$/, "")).filter((x) => /^https:\/\//.test(x)));
            rerender();
          }),
          row(t("Personal proxy"), s.proxyUrl || t("Optional (see README): also reads YouTube and podcast feeds"), icon("edit"), async () => {
            const v = await promptText(t("Proxy address (https://…)"), s.proxyUrl || "", t("Save"));
            if (v === null) return;
            lib.setSetting("proxyUrl", /^https:\/\//.test(v) ? v.replace(/\/$/, "") : "");
            rerender();
          }),
          row(t("Status"), canBypassCors() ? t("Proxy active: full YouTube search and feeds") : t("Search via Invidious; podcast feeds only if the site allows it"), null),
        ),
    h(
      "div.settings-group",
      null,
      h("h3", null, t("Library")),
      row(t("Export library"), t("Saves playlists, favorites and podcasts to a file (backup)."), icon("download"), () => exportLibrary(app)),
      row(t("Import a library"), t("Replaces your library with the one from an exported file."), icon("upload"), () => fileInput.click()),
      row(t("Clear cache"), t("Deletes downloaded data (covers, info pages, lyrics). Your library stays."), icon("trash"), async () => {
        await app.cache.clear();
        app.toast(t("Cache cleared"));
      }),
      fileInput,
    ),
    h(
      "div.settings-group",
      null,
      h("h3", null, t("About")),
      row("Sonika", t("Web app: {build}", { build }) + (shell ? " · " + t("{platform} app: {version}", { platform: native.isIOSShell ? "iPhone" : "Android", version: shell }) : ""), null),
      native.isIOSShell ? iosUpdateRow(shell) : null,
      row(t("Catalog"), "MusicBrainz, ListenBrainz, Cover Art Archive, Wikipedia", icon("external"), () => openExternal("https://musicbrainz.org")),
      row(t("Song lyrics"), t("LRCLIB, community-synced lyrics"), icon("external"), () => openExternal("https://lrclib.net")),
      row(t("Audio and video"), t("YouTube (official embedded player)"), null),
      row(t("Podcasts"), t("Apple Podcasts (search) and podcast RSS feeds"), null),
    ),
    h("p.dim", { style: { fontSize: "calc(12px * var(--fs))", margin: "18px 4px" } }, t("Personal use. Library data stays on this device.")),
  );
}

const USERSCRIPTS_APP = "https://apps.apple.com/it/app/userscripts/id1463298887";
const SIDELOADLY = "https://sideloadly.io/";

const stepList = (steps) => h("ol.steps", null, steps.map(([text, btn]) => h("li", null, h("span", null, text), btn || null)));

/**
 * Senza app nativa. Su iPhone la strada consigliata è l'app Sonika per iPhone (stesso guscio di
 * Android: pubblicità tolta nel lettore, ascolto a schermo bloccato), installata con Sideloadly.
 * In alternativa, e sul computer, lo stesso script anti-pubblicità di Android eseguito
 * dall'estensione "Userscripts" (Safari) o da Violentmonkey (Chrome, Edge, Firefox).
 */
function adBlockGuide(probe) {
  const base = location.origin + location.pathname;
  const scriptUrl = new URL("inject/sonika.user.js", base).href;
  const ipaUrl = new URL("sonika.ipa", base).href;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  const status = probe
    ? h("div.setting", null, h("div.grow", null, h("div.t", null, t("Ad blocker active")), h("div.s", null, t("Sonika script {v} in the player. Ads removed: {stripped}, skipped: {skipped}.", { v: probe.version, stripped: probe.stats ? probe.stats.stripped : 0, skipped: probe.stats ? probe.stats.ads : 0 }))), h("span", null, h("span.status-dot.ok"), t("Active")))
    : h("div.setting", null, h("div.grow", null, h("div.t", null, t("Ad blocker not active")), h("div.s", null, ios ? t("Install the Sonika iPhone app: steps below.") : t("The status appears after the first track. To turn it on, follow the steps below."))), h("span", null, h("span.status-dot"), "—"));

  const userscriptSteps = ios
    ? [
        [t("Install the free Userscripts app from the App Store."), h("a.btn.sm", { href: USERSCRIPTS_APP, target: "_blank", rel: "noopener" }, icon("external"), "App Store")],
        [t("Open Userscripts once and choose a folder for the scripts (the suggested one is fine).")],
        [t("iPhone Settings → Apps → Safari → Extensions → Userscripts: turn it on and allow access to youtube.com (or to all websites).")],
        [t("Open the Sonika script here in Safari, tap the extensions button in the address bar → Userscripts → Install."), h("a.btn.sm", { href: scriptUrl, target: "_blank", rel: "noopener" }, icon("download"), t("Sonika script"))],
        [t("Listen to Sonika in a Safari tab (extensions don't work from the Home Screen icon). Music stops when the screen is locked.")],
      ]
    : [
        [t("Install the Violentmonkey extension in your browser (Chrome, Edge, Firefox) or Userscripts (Safari on Mac).")],
        [t("Open the Sonika script: the extension will offer to install it."), h("a.btn.sm.primary", { href: scriptUrl, target: "_blank", rel: "noopener" }, icon("download"), t("Sonika script"))],
        [t("Reload Sonika and play a track.")],
      ];

  if (!ios) {
    return h(
      "div.settings-group",
      null,
      h("h3", null, t("Ads in the browser")),
      status,
      probe ? null : stepList(userscriptSteps),
      h("p.s.pad", null, t("It's the same script the Android app uses: it updates itself and only acts on the player inside Sonika.")),
    );
  }

  const appSteps = [
    [t("On your computer (Windows or Mac), install Sideloadly, which is free. On Windows you also need iTunes and iCloud downloaded from the Apple website."), h("a.btn.sm", { href: SIDELOADLY, target: "_blank", rel: "noopener" }, icon("external"), "Sideloadly")],
    [t("Download the Sonika iPhone app to your computer (sonika.ipa file)."), h("a.btn.sm.primary", { href: ipaUrl, download: "sonika.ipa" }, icon("download"), "sonika.ipa")],
    [t("Connect the iPhone with the cable, drag sonika.ipa into Sideloadly, enter your Apple ID and press Start (Apple asks for the password to sign the app).")],
    [t("On the iPhone: Settings → Privacy & Security → Developer Mode → turn it on and restart. Then Settings → General → VPN & Device Management → your Apple ID → Trust.")],
    [t("Open Sonika from its icon. With a free Apple ID the signature lasts 7 days: leave Sideloadly running with \"Auto refresh\" (computer and iPhone on the same Wi-Fi) or repeat step 3.")],
  ];
  return h(
    "div.settings-group",
    null,
    h("h3", null, t("Sonika for iPhone")),
    status,
    h("p.s.pad", null, t("The Sonika iPhone app is like the Android one: ads removed in the player, Lock Screen controls, background listening, search and podcasts without external services. It updates itself like the web version.")),
    probe ? null : stepList(appSteps),
    probe
      ? null
      : h(
          "details.pad",
          null,
          h("summary.s", null, t("Alternatively, without installing the app: Safari extension")),
          stepList(userscriptSteps),
          standalone ? h("p.s", null, t("You're using Sonika from the Home Screen: with the extension it has to be opened in Safari.")) : null,
        ),
  );
}

/**
 * Account Google: stessa libreria su telefono, computer e iPhone (vedi core/account.js).
 * Finché il progetto Firebase non è configurato mostra i passaggi per farlo.
 */
function accountGroup(app, row, rerender) {
  const acc = app.account;
  if (!acc) return null;
  const head = h("h3", null, t("Account"));
  if (!acc.configured) {
    return h(
      "div.settings-group",
      null,
      head,
      row(t("Sign in with Google"), t("Not set up yet: one-time setup by the app owner"), icon("info"), () => openAccountSetup()),
    );
  }
  if (!acc.signedIn) {
    return h(
      "div.settings-group",
      null,
      head,
      row(t("Sign in with Google"), t("The same library on your phone, computer and iPhone"), icon("user"), async () => {
        try {
          await acc.signIn();
          if (native.isShell && !native.isIOSShell) app.toast(t("Sign in in the browser, then come back to Sonika"));
        } catch (e) {
          app.toast(e.message);
        }
      }),
    );
  }
  const a = acc.account;
  const when = acc.lastSync ? new Date(acc.lastSync).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) : "—";
  const status =
    acc.status === "syncing" ? t("Syncing…") : acc.status === "error" ? t("Sync problem: {msg}", { msg: acc.lastError }) : t("Synced · {when}", { when });
  return h(
    "div.settings-group",
    null,
    head,
    row(a.name || a.email, [a.email, status].filter(Boolean).join(" · "), h("span", null, h("span.status-dot" + (acc.status === "error" ? "" : ".ok")), acc.status === "syncing" ? "…" : "")),
    row(t("Sync now"), t("Changes sync by themselves; use this to check right away"), icon("repeat"), () => acc.syncNow().catch((e) => app.toast(e.message))),
    row(t("Sign out"), t("The library stays on this device"), icon("close"), () => {
      acc.signOut();
      rerender();
    }),
  );
}

/** Passaggi (una volta sola) per attivare l'accesso con Google: progetto Firebase gratuito. */
function openAccountSetup() {
  const steps = [
    t("On a computer open console.firebase.google.com with your Google account and create a project (free plan, Analytics not needed)."),
    t("Build → Authentication → Get started → Sign-in method → Google → Enable → Save."),
    t("Authentication → Settings → Authorized domains → Add domain: carlocal.github.io"),
    t("Build → Firestore Database → Create database (production mode). In Rules paste the rules from the README (each user reads and writes only their own document) → Publish."),
    t("Project settings → General: add a Web app (</>) and copy the API key and the project ID."),
    t("console.cloud.google.com → same project → APIs & Services → Credentials → \"Web client (auto created by Google Service)\": add the JavaScript origin https://carlocal.github.io and the redirect URI https://carlocal.github.io/sonicapp-web/auth.html, save, copy the client ID."),
    t("Send the three values (API key, project ID, client ID) to whoever maintains Sonika: they go in js/core/account-config.js. They aren't secret."),
  ];
  openSheet({
    head: { title: t("Set up Google sign-in") },
    body: h("div.sheet-body", null, h("ol.steps", null, steps.map((s) => h("li", null, h("span", null, s))))),
  });
}

/**
 * App iPhone: l'app web si aggiorna da sola, il guscio no (va reinstallato con Sideloadly).
 * Se su GitHub Pages c'è una versione più nuova, lo diciamo qui.
 */
function iosUpdateRow(current) {
  const box = h("div");
  fetch(new URL("version.json", location.origin + location.pathname).href, { cache: "no-store" })
    .then((r) => r.json())
    .then((v) => {
      if (!v.ios || !current || compareVersions(v.ios, current) <= 0) return;
      mount(box, h("div.setting", null, h("div.grow", null, h("div.t", null, t("New iPhone app: {version}", { version: v.ios })), h("div.s", null, t("Reinstall sonika.ipa with Sideloadly (your library stays)."))), h("span", null, h("span.status-dot.ok"), t("New version"))));
    })
    .catch(() => {});
  return box;
}

/** Confronta "1.2.0" e "1.10.0": positivo se a è più nuova. */
export function compareVersions(a, b) {
  const x = String(a).split(".").map(Number);
  const y = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

async function exportLibrary(app) {
  const text = app.library.exportJson();
  const name = `sonika-library-${new Date().toISOString().slice(0, 10)}.json`;
  if (native.isShell) {
    try {
      const r = await native.request("save", { name, mime: "application/json", text });
      app.toast(t("Saved to {path}", { path: r.path || "Download" }));
    } catch (e) {
      app.toast(t("Save failed: {error}", { error: e.message }));
    }
    return;
  }
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: name });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}
