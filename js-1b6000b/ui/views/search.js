/**
 * Ricerca: artisti, album e brani dal catalogo MusicBrainz (brani ordinati anche per popolarità
 * su ListenBrainz), podcast da Apple Podcasts e canali YouTube.
 */
import { h, mount, debounce } from "../../core/dom.js";
import { normalize, similarity } from "../../core/text.js";
import { dedupeRecordings, releaseGroupKindLabel, year, creditName } from "../../api/musicbrainz.js";
import { releaseGroupCover } from "../../api/coverart.js";
import { fromLbTop, fromRecording, fromYtSong } from "../../library/tracks.js";
import { icon } from "../icons.js";
import { genreTile } from "../genres.js";
import { albumFallback, artistCover, artistFallback, card, cover, emptyState, errorState, grid, scroller, section, skeletonCards, skeletonRows, trackList } from "../components.js";
import { t } from "../../core/i18n.js";

// Etichette in inglese, tradotte con t() al momento del disegno.
const FILTERS = [
  ["all", "All"],
  ["tracks", "Tracks"],
  ["artists", "Artists"],
  ["albums", "Albums"],
  ["podcasts", "Podcasts"],
];

export async function searchView(app, ctx, root) {
  let q = (ctx.query.q || "").trim();
  let filter = ctx.query.f || "all";
  let token = 0;

  const input = h("input", { type: "search", placeholder: t("Artists, albums, tracks, podcasts"), value: q, enterKeyHint: "search", autocomplete: "off", spellcheck: false });
  const clear = h("button.icon-btn.sm", { "aria-label": t("Clear search"), onclick: () => { input.value = ""; onInput(); input.focus(); } }, icon("close"));
  const chips = h("div.chips");
  const results = h("div");
  root.append(
    h("div.page-head", null, h("h1.page-title", null, t("Search"))),
    h("div.search-box", null, h("div.search-field", null, icon("search"), input, clear)),
    chips,
    results,
  );
  results.addEventListener("click", () => q && app.library.addSearch(q), true);

  const sync = () => history.replaceState(history.state, "", `#/search?q=${encodeURIComponent(q)}&f=${filter}`);
  const renderChips = () => {
    chips.hidden = !q;
    clear.hidden = !q;
    mount(chips, FILTERS.map(([id, label]) => h("button.chip" + (id === filter ? ".on" : ""), { onclick: () => { filter = id; sync(); renderChips(); run(); } }, t(label))));
  };
  const onInput = debounce(() => {
    q = input.value.trim();
    sync();
    renderChips();
    run();
  }, 300);
  input.addEventListener("input", onInput);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      app.library.addSearch(input.value);
      input.blur();
    }
  });

  async function run() {
    const my = ++token;
    const alive = () => my === token && ctx.isCurrent();
    if (!q) return renderIdle();
    if (filter === "podcasts") return runPodcasts(alive);
    const want = (f) => filter === "all" || filter === f;
    const areas = { top: h("div"), tracks: h("div"), artists: h("div"), albums: h("div") };
    const order = filter === "all" ? ["top", "tracks", "artists", "albums"] : [filter];
    mount(results, order.map((k) => areas[k]));
    const ctxSearch = { type: "search", title: t("Search \"{q}\"", { q }), href: `/search?q=${encodeURIComponent(q)}` };
    const more = (f) => (filter === "all" ? h("button.link", { onclick: () => { filter = f; sync(); renderChips(); run(); } }, t("Show all")) : null);

    // Le richieste a MusicBrainz passano una alla volta: prima gli artisti, poi brani, poi album.
    const jobs = [];
    const pArtists = want("artists") || want("tracks") ? app.mb.searchArtists(q, filter === "all" ? 10 : 30) : Promise.resolve([]);
    const strongArtist = (list) => (list[0] && list[0].score >= 90 && similarity(q, list[0].name) >= 0.6 ? list[0] : null);
    if (want("artists")) {
      mount(areas.artists, section(t("Artists"), skeletonCards(5, true)));
      jobs.push(
        pArtists.then((list) => {
          if (!alive()) return;
          const best = strongArtist(list);
          if (filter === "all" && best) {
            mount(areas.top, topResult(app, best));
            list = list.slice(1);
          }
          if (!list.length) return mount(areas.artists);
          mount(
            areas.artists,
            filter === "all"
              ? sectionWithMore(t("Artists"), scroller(list.map((a) => card({ href: `/artist/${a.id}`, title: a.name, sub: artistSub(a), round: true, fallback: artistFallback(app, { mbid: a.id, name: a.name }) }))), more("artists"))
              : h("div.list", null, list.map((a) => h("a.list-item.round", { href: `#/artist/${a.id}` }, artistCover(app, { mbid: a.id, name: a.name }), h("div.grow", null, h("div.t", null, a.name), h("div.s", null, artistSub(a)))))),
          );
        }, (e) => alive() && mount(areas.artists, errorState(e))),
      );
    }
    if (want("tracks")) {
      mount(areas.tracks, section(t("Tracks"), skeletonRows(filter === "all" ? 4 : 10)));
      // I brani non aspettano MusicBrainz: YouTube Music risponde subito (e sono già pronti da suonare).
      jobs.push(
        searchTracks(app, q, filter === "all" ? 6 : 30, () => pArtists.catch(() => []).then(strongArtist)).then((tracks) => {
          if (!alive()) return;
          if (!tracks.length) return mount(areas.tracks, filter === "tracks" ? emptyState("note", t("No tracks found"), t("Try a different name.")) : null);
          mount(areas.tracks, sectionWithMore(t("Tracks"), trackList(app, tracks, ctxSearch, { numbered: false, showCover: true, sub: (tr) => [tr.artist, tr.album ? " · " + tr.album : ""] }), more("tracks")));
        }, (e) => alive() && mount(areas.tracks, errorState(e))),
      );
    }
    if (want("albums")) {
      mount(areas.albums, section(t("Albums"), skeletonCards(5)));
      jobs.push(
        app.mb.searchReleaseGroups(q, filter === "all" ? 14 : 40).then((list) => {
          if (!alive()) return;
          list = rankReleaseGroups(list);
          if (!list.length) return mount(areas.albums, filter === "albums" ? emptyState("disc", t("No albums found"), "") : null);
          const cards = list.map((rg) =>
            card({ href: `/album/${rg.id}`, img: releaseGroupCover(rg.id), title: rg.title, sub: `${releaseGroupKindLabel(rg)} · ${year(rg["first-release-date"])} · ${creditName(rg["artist-credit"])}`, onPlay: () => app.playAlbum(rg.id), fallback: albumFallback(app, rg.title, creditName(rg["artist-credit"])) }),
          );
          mount(areas.albums, sectionWithMore(t("Albums"), filter === "all" ? scroller(cards) : grid(cards), more("albums")));
        }, (e) => alive() && mount(areas.albums, errorState(e))),
      );
    }
    await Promise.allSettled(jobs);
  }

  async function runPodcasts(alive) {
    mount(results, skeletonRows(6));
    const [rss, chans] = await Promise.allSettled([app.pods.search(q, app.library.settings.country), app.yt.searchChannels(q)]);
    if (!alive()) return;
    const parts = [];
    if (rss.status === "fulfilled" && rss.value.length) {
      parts.push(
        section(t("Podcasts"), grid(rss.value.map((p) => {
          app.podcastCache.set(p.id, p);
          return card({ href: `/podcast/${encodeURIComponent(p.id)}`, img: p.art, title: p.title, sub: p.author, kind: "podcast" });
        }))),
      );
    }
    if (chans.status === "fulfilled" && chans.value.length) {
      parts.push(
        section(t("YouTube channels"), h("div.list", null, chans.value.slice(0, 12).map((c) => {
          const pod = { id: "yt:" + c.channelId, kind: "yt", title: c.title, author: c.handle, art: c.thumb, channelId: c.channelId };
          app.podcastCache.set(pod.id, pod);
          return h("a.list-item.round", { href: `#/podcast/${encodeURIComponent(pod.id)}` }, cover(c.thumb, c.title, { round: true, kind: "podcast" }), h("div.grow", null, h("div.t", null, c.title), h("div.s", null, [c.handle, c.subscribers].filter(Boolean).join(" · "))));
        }))),
      );
    }
    if (!parts.length) {
      const err = rss.status === "rejected" ? rss.reason : null;
      return mount(results, err ? errorState(err) : emptyState("podcast", t("No podcasts found"), t("Try a different name.")));
    }
    mount(results, parts);
  }

  function renderIdle() {
    const recent = app.library.searches;
    mount(
      results,
      recent.length
        ? section(t("Recent searches"), h("div.chips", { style: { flexWrap: "wrap" } }, recent.map((s) =>
            h("button.chip", { onclick: () => { input.value = s; onInput(); } }, s, h("span.x", { onclick: (e) => { e.stopPropagation(); app.library.removeSearch(s); renderIdle(); } }, "✕")),
          )))
        : null,
      section(
        t("Browse by genre"),
        h("div.tiles", null, [...app.library.genres.map((g) => genreTile(g)), tile("/genres", t("All genres"), "sliders", 215), tile("/podcasts", t("Podcasts"), "podcast", 185)]),
      ),
    );
  }

  renderChips();
  if (!q) setTimeout(() => input.focus(), 80);
  await run();
}

function tile(href, title, ic, hue) {
  return h("a.tile", { href: "#" + href, style: { background: `linear-gradient(135deg, hsl(${hue} 60% 36%), hsl(${hue + 30} 55% 18%))` } }, h("span", null, title), icon(ic));
}

function sectionWithMore(title, body, moreBtn) {
  const s = section(title, body);
  if (moreBtn) s.querySelector(".section-head").appendChild(moreBtn);
  return s;
}

function topResult(app, a) {
  // Foto dell'artista (Wikidata, canale YouTube o album): resta in cache per la sua pagina.
  const pic = h("div", { style: { flex: "none" } }, artistCover(app, { mbid: a.id, name: a.name }));
  return section(
    t("Top result"),
    h(
      "a.top-result.round",
      { href: `#/artist/${a.id}` },
      pic,
      h("div", { style: { minWidth: 0 } }, h("div.t.ellipsis", null, a.name), h("div.muted", null, artistSub(a))),
    ),
  );
}

function artistSub(a) {
  const type = { Person: t("Artist"), Group: t("Group"), Orchestra: t("Orchestra"), Choir: t("Choir") }[a.type] || t("Artist");
  return [type, a.disambiguation || a.area?.name || a.country].filter(Boolean).join(" · ");
}

/** Album prima di EP e singoli, a parità di pertinenza. */
function rankReleaseGroups(list) {
  const w = { Album: 6, EP: 3, Single: 1 };
  return [...list].sort((a, b) => b.score + (w[b["primary-type"]] || 0) - (a.score + (w[a["primary-type"]] || 0)));
}

/**
 * Brani: prima YouTube Music (una sola richiesta, risponde in fretta e i brani hanno già il video,
 * quindi partono subito, come nelle app tipo BitChord). Se YouTube Music non risponde: i brani più
 * ascoltati dell'artista cercato (ListenBrainz) o il catalogo MusicBrainz.
 * @param {() => Promise<object|null>} strongArtist  l'artista che corrisponde alla ricerca, se c'è
 */
async function searchTracks(app, q, n, strongArtist) {
  try {
    const songs = await app.yt.searchMusic(q, "songs");
    if (songs.length) return songs.slice(0, n).map(fromYtSong);
  } catch (e) {
    console.warn("[search] YouTube Music non risponde, uso MusicBrainz", e);
  }
  const artist = await strongArtist();
  if (artist && similarity(q, artist.name) >= 0.9) {
    try {
      const top = await app.lb.topRecordingsForArtist(artist.id);
      if (top.length) return top.slice(0, n).map(fromLbTop);
    } catch (e) {
      console.warn("[search] brani popolari non disponibili", e);
    }
  }
  try {
    const recs = dedupeRecordings(await app.mb.searchRecordings(q, 50)).slice(0, 30);
    let pop = {};
    try {
      pop = await app.lb.recordingPopularity(recs.map((r) => r.id));
    } catch (e) {
      console.warn("[search] popolarità non disponibile", e);
    }
    const nq = normalize(q);
    const named = (r) => (r["artist-credit"] || []).some((c) => c.name && nq.includes(normalize(c.name)));
    return recs
      .map((r) => ({ r, s: (r.score || 0) + Math.log10((pop[r.id] || 0) + 1) * 12 + (named(r) ? 30 : 0) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, n)
      .map((x) => fromRecording(x.r));
  } catch (e) {
    console.warn("[search] nemmeno MusicBrainz risponde", e);
    return [];
  }
}
