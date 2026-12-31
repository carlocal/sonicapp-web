/** Profilo condiviso (artisti e podcast) aperto da un link: si aggiungono con un tocco. */
import { h, mount } from "../../core/dom.js";
import * as native from "../../core/native.js";
import { codeFromLink, decodePayload, parseProfile } from "../../core/share.js";
import { t, tn } from "../../core/i18n.js";
import { icon } from "../icons.js";
import { artistCover, cover, emptyState, section } from "../components.js";
import { fetchArtistImage } from "./home-edit.js";

export async function importView(app, ctx, root) {
  const lib = app.library;
  const code = ctx.query.d;
  ctx.setTitle(t("Shared profile"));
  if (!code) return mount(root, pasteForm(app));

  let profile;
  try {
    profile = parseProfile(await decodePayload(code));
  } catch (e) {
    console.warn("[import] link non valido", e);
    return mount(root, h("div.page-head", null, h("h1.page-title", null, t("Shared profile"))), emptyState("info", t("Invalid link"), t("The link is incomplete or damaged. Ask for it to be shared again.")), pasteForm(app));
  }

  const isAndroidBrowser = /Android/i.test(navigator.userAgent) && !native.isShell;
  const isIosSafari = /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone && !native.isShell;
  const artistsBox = h("div");
  const podsBox = h("div");

  const renderArtists = () => {
    if (!profile.artists.length) return mount(artistsBox);
    const all = profile.artists.every((a) => lib.isFollowing(a.mbid));
    mount(
      artistsBox,
      section(
        t("Artists ({n})", { n: profile.artists.length }),
        h(
          "div",
          null,
          h("button.btn" + (all ? ".on" : ".primary"), {
            disabled: all,
            onclick: () => {
              let n = 0;
              for (const a of profile.artists) {
                if (lib.isFollowing(a.mbid)) continue;
                lib.toggleFollow(a);
                if (!a.image) fetchArtistImage(app, a.mbid);
                n++;
              }
              app.toast(tn(n, "1 artist added to your Home", "{n} artists added to your Home"));
              renderArtists();
            },
          }, icon(all ? "check" : "plus"), all ? t("All in your Home") : t("Add all to Home")),
          h(
            "div.list",
            { style: { marginTop: "10px" } },
            profile.artists.map((a) => {
              const on = lib.isFollowing(a.mbid);
              return h(
                "div.list-item.round",
                null,
                artistCover(app, a),
                h("div.grow", null, h("a.t", { href: `#/artist/${a.mbid}` }, a.name), h("div.s", null, t("Artist"))),
                h("button.btn.sm" + (on ? ".on" : ""), {
                  onclick: () => {
                    lib.toggleFollow(a);
                    if (!a.image) fetchArtistImage(app, a.mbid);
                    renderArtists();
                  },
                }, icon(on ? "check" : "plus"), on ? t("In Home") : t("Add")),
              );
            }),
          ),
        ),
      ),
    );
  };

  const renderPods = () => {
    if (!profile.podcasts.length) return mount(podsBox);
    const all = profile.podcasts.every((p) => lib.isSubscribed(p.id));
    mount(
      podsBox,
      section(
        t("Podcasts ({n})", { n: profile.podcasts.length }),
        h(
          "div",
          null,
          h("button.btn" + (all ? ".on" : ".primary"), {
            disabled: all,
            onclick: () => {
              let n = 0;
              for (const p of profile.podcasts) {
                if (lib.isSubscribed(p.id)) continue;
                lib.toggleSubscribe(p);
                n++;
              }
              app.toast(tn(n, "1 podcast enabled", "{n} podcasts enabled"));
              renderPods();
            },
          }, icon(all ? "check" : "bell"), all ? t("All enabled") : t("Enable all")),
          h(
            "div.list",
            { style: { marginTop: "10px" } },
            profile.podcasts.map((p) => {
              const on = lib.isSubscribed(p.id);
              app.podcastCache.set(p.id, p);
              return h(
                "div.list-item",
                null,
                cover(p.art, p.title, { kind: "podcast" }),
                h("div.grow", null, h("a.t", { href: `#/podcast/${encodeURIComponent(p.id)}` }, p.title), h("div.s", null, p.kind === "yt" ? t("YouTube channel") : p.author || t("Podcast"))),
                h("button.btn.sm" + (on ? ".on" : ""), { onclick: () => { lib.toggleSubscribe(p); renderPods(); } }, icon(on ? "bellOn" : "bell"), on ? t("Enabled") : t("Enable")),
              );
            }),
          ),
        ),
      ),
    );
  };

  const title = profile.name ? t("{name}'s profile", { name: profile.name }) : t("Shared profile");
  mount(
    root,
    h(
      "div.page-head",
      null,
      h("div.kicker", null, "Передача · " + t("Sharing")),
      h("h1.page-title", null, title),
      h("p.page-sub", null, [profile.artists.length ? tn(profile.artists.length, "1 artist", "{n} artists") : null, profile.podcasts.length ? tn(profile.podcasts.length, "1 podcast", "{n} podcasts") : null].filter(Boolean).join(" · ")),
    ),
    isAndroidBrowser
      ? h("div.notice", null, t("Have the Sonika app?") + " ", h("a.btn.sm", { href: `intent://import?d=${code}#Intent;scheme=sonika;package=app.sonicapp;end` }, t("Open in the app")))
      : null,
    isIosSafari
      ? h("div.notice", null, t("Have the Sonika iPhone app?") + " ", h("a.btn.sm", { href: `sonika://import?d=${code}` }, t("Open in the app")), h("br"), t("If you use Sonika from the Home Screen, copy this link and paste it in Sonika → Settings → Import from a link."))
      : null,
    artistsBox,
    podsBox,
  );
  renderArtists();
  renderPods();
}

/** Campo per incollare un link di condivisione. */
export function pasteForm(app) {
  const input = h("input", { type: "url", placeholder: t("Paste the link here"), autocomplete: "off" });
  return section(
    t("Import from a link"),
    h(
      "form",
      {
        onsubmit: (e) => {
          e.preventDefault();
          const code = codeFromLink(input.value);
          if (!code) return app.toast(t("This is not a Sonika share link"));
          app.router.go(`/import?d=${code}`);
        },
      },
      h("div.search-field", null, icon("share"), input),
      h("button.btn.primary", { type: "submit", style: { marginTop: "10px" } }, t("Open")),
    ),
  );
}
