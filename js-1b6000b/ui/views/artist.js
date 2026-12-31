/** Pagina artista: foto e biografia (Wikipedia), brani popolari (ListenBrainz), discografia (MusicBrainz). */
import { h, mount } from "../../core/dom.js";
import { t } from "../../core/i18n.js";
import { retroPair } from "../../core/text.js";
import * as native from "../../core/native.js";
import { releaseGroupKind, releaseGroupKindLabel, year } from "../../api/musicbrainz.js";
import { releaseGroupCover } from "../../api/coverart.js";
import { fromLbTop } from "../../library/tracks.js";
import { icon } from "../icons.js";
import { albumFallback, card, errorState, scroller, section, skeletonCards, skeletonRows, trackCover, trackList } from "../components.js";

const KIND_ORDER = ["Album", "EP", "Singolo", "Raccolta", "Live", "Colonna sonora", "Remix", "Altro"];
const KIND_TITLE = { Album: "Albums", EP: "EPs", Singolo: "Singles", Raccolta: "Compilations", Live: "Live", "Colonna sonora": "Soundtracks", Remix: "Remixes", Altro: "Other" };
const LINK_TYPES = { "official homepage": "Official website", youtube: "YouTube", bandcamp: "Bandcamp", soundcloud: "SoundCloud", wikipedia: "Wikipedia" };

export async function artistView(app, ctx, root) {
  const mbid = ctx.params.id;
  mount(root, h("div.hero.artist", { style: { minHeight: "300px" } }, h("div.hero-photo.sk")), skeletonRows(5));
  const artist = await app.mb.artist(mbid);
  if (!ctx.isCurrent()) return;
  ctx.setTitle(artist.name);
  const lib = app.library;
  let image = (lib.d.artists[mbid] || {}).image || null;
  let popular = null;
  let albums = [];
  const context = () => ({ type: "artist", title: artist.name, href: `/artist/${mbid}`, cover: image });

  const [bg, fg] = retroPair(artist.name);
  const photo = h("div.hero-photo", { style: { background: `radial-gradient(circle at 75% 28%, ${fg} 0 16%, transparent 17%), linear-gradient(160deg, ${bg}, #14110f 75%)` } });
  const setPhoto = (url) => {
    if (!url) return;
    photo.style.background = "";
    photo.style.backgroundImage = `url("${url}")`;
  };
  setPhoto(image);

  const playPopular = (shuffle) => {
    if (popular && popular.length) return app.playTracks(popular, 0, context(), { shuffle });
    const firstAlbum = albums.find((rg) => releaseGroupKind(rg) === "Album") || albums[0];
    if (firstAlbum) return app.playAlbum(firstAlbum.id, { shuffle });
    app.toast(t("No tracks available for this artist"));
  };
  const followBtn = h("button.btn");
  const renderFollow = () => {
    const on = lib.isFollowing(mbid);
    followBtn.classList.toggle("on", on);
    mount(followBtn, on ? [icon("check"), t("Following")] : t("Follow"));
  };
  followBtn.onclick = () => {
    const on = lib.toggleFollow({ mbid, name: artist.name, image });
    app.toast(on ? t("Now following {name}", { name: artist.name }) : t("No longer following {name}", { name: artist.name }));
    renderFollow();
  };
  renderFollow();

  const genres = (artist.genres || []).sort((a, b) => b.count - a.count).slice(0, 3).map((g) => g.name);
  const life = artist["life-span"] || {};
  const meta = [
    t({ Person: "Artist", Group: "Group", Orchestra: "Orchestra", Choir: "Choir" }[artist.type] || "Artist"),
    artist.area && artist.area.name,
    life.begin ? `${year(life.begin)}${life.ended ? "–" + (year(life.end) || "?") : ""}` : null,
    genres.length ? genres.join(", ") : null,
  ].filter(Boolean);

  const popularBox = h("div", null, skeletonRows(5));
  const discoBox = h("div", null, section(t("Discography"), skeletonCards(5)));
  const aboutBox = h("div");

  mount(
    root,
    h(
      "div.hero.artist",
      null,
      photo,
      artist.disambiguation ? h("div.hero-kicker", null, artist.disambiguation) : null,
      h("h1.hero-title", null, artist.name),
      h("div.hero-meta", null, meta.map((m, i) => [i ? h("span.dim", null, "·") : null, h("span", null, m)])),
      h(
        "div.hero-actions",
        null,
        h("button.play-fab", { "aria-label": t("Play"), onclick: () => playPopular(false) }, icon("play")),
        h("button.icon-btn", { "aria-label": t("Shuffle"), onclick: () => playPopular(true) }, icon("shuffle")),
        followBtn,
        h("div.grow"),
        h("button.icon-btn", { "aria-label": t("Artist radio"), onclick: () => app.startRadio({ mbid, name: artist.name }) }, icon("radio")),
      ),
    ),
    section(t("Popular"), popularBox),
    discoBox,
    aboutBox,
  );

  // Foto e biografia
  app.wiki.artistInfo(artist).catch((e) => {
    console.warn("[artist] wiki", e);
    return {};
  }).then(async (info) => {
    if (!ctx.isCurrent()) return;
    renderAbout(app, aboutBox, artist, info);
    // Senza foto su Wikidata: immagine del canale YouTube o copertina di un album.
    const img = info.image || (await app.images.artist(mbid, artist.name).catch(() => null));
    if (!img || !ctx.isCurrent()) return;
    image = img;
    setPhoto(image);
    lib.updateArtist(mbid, { image });
  });

  // Brani popolari
  app.lb.topRecordingsForArtist(mbid).then((list) => {
    if (!ctx.isCurrent()) return;
    popular = list.map(fromLbTop);
    if (!popular.length) return popularBox.parentElement.remove();
    let expanded = false;
    const render = () => {
      const shown = popular.slice(0, expanded ? 20 : 5);
      mount(
        popularBox,
        trackList(app, shown, context(), { numbered: true, showCover: false }),
        popular.length > 5 ? h("button.btn.ghost", { style: { marginTop: "6px" }, onclick: () => { expanded = !expanded; render(); } }, expanded ? t("Show less") : t("Show more")) : null,
      );
      // Copertina dentro le righe: i brani popolari vengono da album diversi.
      popularBox.querySelectorAll(".track").forEach((row, i) => {
        const t = shown[i];
        row.classList.add("with-cover");
        row.querySelector(".track-num").replaceWith(trackCover(app, t));
      });
      app.refreshActive();
    };
    render();
  }, (e) => {
    console.warn("[artist] popolari non disponibili", e);
    if (ctx.isCurrent()) popularBox.parentElement.remove();
  });

  // Discografia
  try {
    const rgs = await app.mb.artistReleaseGroups(mbid);
    if (!ctx.isCurrent()) return;
    albums = rgs.sort((a, b) => (b["first-release-date"] || "").localeCompare(a["first-release-date"] || ""));
    const groups = new Map(KIND_ORDER.map((k) => [k, []]));
    for (const rg of albums) groups.get(releaseGroupKind(rg)).push(rg);
    const parts = [];
    for (const [kind, list] of groups) {
      if (!list.length) continue;
      parts.push(
        section(t(KIND_TITLE[kind]), scroller(list.map((rg) => card({ href: `/album/${rg.id}`, img: releaseGroupCover(rg.id), title: rg.title, sub: year(rg["first-release-date"]) || releaseGroupKindLabel(rg), onPlay: () => app.playAlbum(rg.id), fallback: albumFallback(app, rg.title, artist.name) })))),
      );
    }
    mount(discoBox, parts.length ? parts : null);
  } catch (e) {
    mount(discoBox, section(t("Discography"), errorState(e)));
  }
}

function renderAbout(app, box, artist, info) {
  const links = (artist.relations || [])
    .filter((r) => r.url && LINK_TYPES[r.type])
    .slice(0, 6)
    .map((r) => ({ label: t(LINK_TYPES[r.type]), url: r.url.resource }));
  if (info.bioUrl) links.unshift({ label: "Wikipedia", url: info.bioUrl });
  links.push({ label: "MusicBrainz", url: `https://musicbrainz.org/artist/${artist.id}` });
  const seen = new Set();
  const uniq = links.filter((l) => !seen.has(l.label) && seen.add(l.label));
  const bio = info.bio ? h("div.bio", { onclick: (e) => e.currentTarget.classList.toggle("open") }, info.bio) : null;
  const tags = (artist.tags || []).sort((a, b) => b.count - a.count).slice(0, 8);
  mount(
    box,
    section(
      t("About"),
      h(
        "div",
        null,
        bio,
        tags.length ? h("div.tags", null, tags.map((t) => h("span.tag", null, t.name))) : null,
        h("div.tags", { style: { marginTop: "14px" } }, uniq.map((l) => h("button.chip", { onclick: () => openExternal(l.url) }, icon("external"), l.label))),
      ),
    ),
  );
}

export function openExternal(url) {
  if (native.isShell) native.send("open", { url });
  else window.open(url, "_blank", "noopener");
}
