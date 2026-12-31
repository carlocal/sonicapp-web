/**
 * Test delle parti logiche di Sonika, con dati finti (niente rete).
 * Si aprono su /tests/ (in locale: http://localhost:8095/tests/).
 */
import { normalize, cleanTitle, similarity, parseDuration, hashString } from "../js/core/text.js";
import { parseLrc, lineAt, pickLyrics } from "../js/api/lyrics.js";
import { scoreCandidate } from "../js/player/resolver.js";
import { pickBestRelease, dedupeRecordings, creditName, releaseGroupKind } from "../js/api/musicbrainz.js";
import { parseMusicSearch, parseChannelFeed, parseLockups, parseWebSearch } from "../js/api/youtube.js";
import { parseFeed, smallArt, rssId } from "../js/api/podcasts.js";
import { relativeDateIt } from "../js/ui/podcast-data.js";
import { Player, shuffleInPlace } from "../js/player/player.js";
import { Library } from "../js/library/library.js";
import { compact, fromReleaseTrack } from "../js/library/tracks.js";
import { Emitter } from "../js/core/emitter.js";
import { Router } from "../js/core/router.js";
import { aggregateGenre, genreLabel } from "../js/ui/genres.js";
import { genreArtKind } from "../js/ui/genre-art.js";
import { codeFromLink, decodePayload, parseProfile, profileLink } from "../js/core/share.js";
import { parseInvidiousSearch, parseInvidiousVideos } from "../js/api/youtube.js";
import { compareVersions } from "../js/ui/views/settings.js";
import { t, tn, _setLangForTest } from "../js/core/i18n.js";
import itShell from "../js/i18n/it-shell.js";
import itViews from "../js/i18n/it-views.js";
import itPages from "../js/i18n/it-pages.js";
import itCore from "../js/i18n/it-core.js";
import itStatic from "../js/i18n/it-static.js";
import itDisplay from "../js/i18n/it-display.js";
import { artistCollection, TEXT_SIZES } from "../js/ui/display.js";
import itSpotify from "../js/i18n/it-spotify.js";
import itFeatures from "../js/i18n/it-features.js";
import { pickAudioFormat } from "../js/api/streams.js";
import { parseTralbum, parseSearch, matchTrack } from "../js/api/bandcamp.js";
import { parseSpotifyLink, parseSpotifyEmbed } from "../js/api/spotify.js";
import { fromSpotify } from "../js/library/tracks.js";
import { mergeLibraries } from "../js/library/library.js";
import { parseAuthParams, hasContent } from "../js/core/account.js";
import { autoTree, playAutoId } from "../js/ui/auto.js";

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// --- Lingue --- //
test("lingua: inglese predefinito, italiano tradotto, segnaposto e plurali", () => {
  _setLangForTest("en");
  eq(t("Settings"), "Settings");
  eq(tn(1, "1 track", "{n} tracks"), "1 track");
  eq(tn(3, "1 track", "{n} tracks"), "3 tracks");
  eq(t("Hello {who}", { who: "Ada" }), "Hello Ada");
  _setLangForTest("it");
  eq(t("Settings"), "Impostazioni");
  eq(t("Testo senza traduzione"), "Testo senza traduzione");
  _setLangForTest("en");
});
test("traduzioni italiane: stessi segnaposto del testo inglese, niente valori vuoti", () => {
  const bad = [];
  const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(",");
  for (const d of [itShell, itViews, itPages, itCore, itStatic, itDisplay, itSpotify, itFeatures]) {
    for (const [en, it] of Object.entries(d)) {
      if (typeof it !== "string" || !it.trim()) bad.push(`vuoto: ${en}`);
      else if (ph(en) !== ph(it)) bad.push(`segnaposto diversi: ${en} → ${it}`);
    }
  }
  eq(bad, []);
  const sameKey = {};
  for (const d of [itShell, itViews, itPages, itCore, itStatic, itDisplay, itSpotify, itFeatures]) {
    for (const [en, it] of Object.entries(d)) {
      if (sameKey[en] !== undefined && sameKey[en] !== it) bad.push(`due traduzioni: ${en} → "${sameKey[en]}" / "${it}"`);
      sameKey[en] = it;
    }
  }
  eq(bad, [], "la stessa frase inglese tradotta in due modi");
});

function eq(a, b, msg = "") {
  const ja = JSON.stringify(a);
  const jb = JSON.stringify(b);
  if (ja !== jb) throw new Error(`${msg} atteso ${jb}, ottenuto ${ja}`);
}
function ok(cond, msg) {
  if (!cond) throw new Error(msg || "condizione falsa");
}

// --- Testi --- //
test("normalize toglie accenti e punteggiatura", () => {
  eq(normalize("  Perché  è COSÌ? — Sì!"), "perche e cosi si");
  eq(normalize("Rock & Roll"), "rock and roll");
});
test("cleanTitle toglie parentesi e versioni", () => {
  eq(cleanTitle("Creep (Remastered 2009)"), "Creep");
  eq(cleanTitle("Song - Live at Wembley"), "Song");
  eq(cleanTitle("Bohemian Rhapsody - Remastered 2011"), "Bohemian Rhapsody");
});
test("similarity: stesso titolo alto, titoli diversi basso", () => {
  ok(similarity("Karma Police", "Radiohead - Karma Police") > 0.7);
  ok(similarity("Karma Police", "Paranoid Android") < 0.1);
});
test("parseDuration", () => {
  eq(parseDuration("3:45"), 225);
  eq(parseDuration("1:02:03"), 3723);
  eq(parseDuration("95"), 95);
  ok(isNaN(parseDuration("abc")));
});
test("hashString stabile", () => eq(hashString("abc"), hashString("abc")));

// --- Testi delle canzoni --- //
test("parseLrc con più istanti sulla stessa riga", () => {
  const l = parseLrc("[00:01.50]Uno\n[00:03.00][00:10.00]Ritornello\n[ar:Artista]\n[00:05.123]Tre");
  eq(l.map((x) => x.text), ["Uno", "Ritornello", "Tre", "Ritornello"]);
  eq(l[0].t, 1.5);
  ok(Math.abs(l[2].t - 5.123) < 1e-9);
});
test("lineAt trova la riga giusta", () => {
  const l = [{ t: 1 }, { t: 5 }, { t: 9 }];
  eq(lineAt(l, 0.5), -1);
  eq(lineAt(l, 1), 0);
  eq(lineAt(l, 6), 1);
  eq(lineAt(l, 100), 2);
});
test("pickLyrics sceglie titolo e durata giusti", () => {
  const list = [
    { trackName: "Creep (Acoustic)", artistName: "Radiohead", duration: 260, syncedLyrics: "x" },
    { trackName: "Creep", artistName: "Radiohead", duration: 239, syncedLyrics: "x" },
    { trackName: "Creep", artistName: "Stone Temple Pilots", duration: 333 },
  ];
  eq(pickLyrics(list, { title: "Creep", artist: "Radiohead", duration: 238 }).duration, 239);
});

// --- Riconoscimento su YouTube --- //
const track = { title: "Karma Police", artist: "Radiohead", duration: 264, album: "OK Computer" };
test("la traccia ufficiale batte live, cover e karaoke", () => {
  const official = scoreCandidate(track, { title: "Karma Police", artists: "Radiohead", duration: 264, type: "song" });
  const live = scoreCandidate(track, { title: "Karma Police (Live)", artists: "Radiohead", duration: 280, type: "video" });
  const cover = scoreCandidate(track, { title: "Karma Police - piano cover", channel: "Someone", duration: 250, type: "web" });
  const karaoke = scoreCandidate(track, { title: "Karma Police Karaoke", channel: "Karaoke Hits", duration: 264, type: "web" });
  ok(official > live && official > cover && official > karaoke, `${official} ${live} ${cover} ${karaoke}`);
});
test("la durata conta", () => {
  const near = scoreCandidate(track, { title: "Karma Police", artists: "Radiohead", duration: 265, type: "song" });
  const far = scoreCandidate(track, { title: "Karma Police", artists: "Radiohead", duration: 600, type: "song" });
  ok(near - far > 40);
});
test("artista nel titolo dei risultati YouTube", () => {
  ok(scoreCandidate(track, { title: "Radiohead - Karma Police", channel: "Radiohead", duration: 263, type: "web" }) >= 70);
});
test("in modalità video vince il videoclip ufficiale", () => {
  const omv = scoreCandidate(track, { title: "Karma Police", artists: "Radiohead", duration: 260, type: "video", musicVideoType: "OMV" }, { video: true });
  const song = scoreCandidate(track, { title: "Karma Police", artists: "Radiohead", duration: 264, type: "song" }, { video: true });
  ok(omv > song);
});

// --- MusicBrainz --- //
test("pickBestRelease: ufficiale, prima uscita, niente deluxe", () => {
  const r = pickBestRelease([
    { id: "deluxe", status: "Official", date: "2017-06-23", country: "XW", disambiguation: "20th anniversary edition", media: [{ format: "CD" }, { format: "CD" }] },
    { id: "boot", status: "Bootleg", date: "1997-01-01" },
    { id: "orig", status: "Official", date: "1997-05-21", country: "GB", media: [{ format: "CD" }] },
  ]);
  eq(r.id, "orig");
});
test("creditName e releaseGroupKind", () => {
  eq(creditName([{ name: "A", joinphrase: " feat. " }, { name: "B" }]), "A feat. B");
  eq(releaseGroupKind({ "primary-type": "Album", "secondary-types": ["Live"] }), "Live");
  eq(releaseGroupKind({ "primary-type": "Single" }), "Singolo");
});
test("dedupeRecordings tiene la versione dell'album", () => {
  const ac = [{ name: "Radiohead", artist: { id: "x" } }];
  const out = dedupeRecordings([
    { id: "comp", title: "Creep", score: 100, "artist-credit": ac, releases: [{ status: "Official", "release-group": { "primary-type": "Album", "secondary-types": ["Compilation"] } }] },
    { id: "alb", title: "Creep", score: 100, length: 1, "artist-credit": ac, releases: [{ status: "Official", "release-group": { "primary-type": "Album" } }] },
  ]);
  eq(out.length, 1);
  eq(out[0].id, "alb");
});
test("fromReleaseTrack", () => {
  const t = fromReleaseTrack(
    { title: "Airbag", length: 284000, recording: { id: "rec1", title: "Airbag" } },
    { id: "rel1", title: "OK Computer", "artist-credit": [{ name: "Radiohead", artist: { id: "art1" } }], "release-group": { id: "rg1" } },
  );
  eq([t.id, t.duration, t.artist, t.albumMbid, t.artists[0].mbid], ["mb:rec1", 284, "Radiohead", "rg1", "art1"]);
});

// --- YouTube --- //
test("parseMusicSearch legge titolo, artista, album e durata", () => {
  const run = (text, pageType) => (pageType ? { text, navigationEndpoint: { browseEndpoint: { browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType } } } } } : { text });
  const j = { contents: { tabbedSearchResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: [{ musicResponsiveListItemRenderer: {
    playlistItemData: { videoId: "abc123def45" },
    flexColumns: [
      { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: "Creep", navigationEndpoint: { watchEndpoint: { videoId: "abc123def45", watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: "MUSIC_VIDEO_TYPE_ATV" } } } } }] } } },
      { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [run("Radiohead", "MUSIC_PAGE_TYPE_ARTIST"), run(" • "), run("Pablo Honey", "MUSIC_PAGE_TYPE_ALBUM"), run(" • "), run("3:59")] } } },
    ],
  } }] } }] } } } }] } } };
  const r = parseMusicSearch(j)[0];
  eq([r.videoId, r.title, r.artists, r.album, r.duration, r.musicVideoType, r.type], ["abc123def45", "Creep", "Radiohead", "Pablo Honey", 239, "ATV", "song"]);
});
test("parseWebSearch", () => {
  const j = { contents: { twoColumnSearchResultsRenderer: { primaryContents: { sectionListRenderer: { contents: [{ itemSectionRenderer: { contents: [{ videoRenderer: { videoId: "v1", title: { runs: [{ text: "T" }] }, ownerText: { runs: [{ text: "C" }] }, lengthText: { simpleText: "4:01" } } }] } }] } } } } };
  eq(parseWebSearch(j)[0].duration, 241);
});
test("parseChannelFeed riconosce gli Shorts", () => {
  const xml = `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom"><title>Canale</title>
    <entry><yt:videoId>a1</yt:videoId><title>Episodio 1</title><link rel="alternate" href="https://www.youtube.com/watch?v=a1"/><published>2026-12-01T10:00:00+00:00</published></entry>
    <entry><yt:videoId>s1</yt:videoId><title>Short</title><link rel="alternate" href="https://www.youtube.com/shorts/s1"/><published>2026-12-02T10:00:00+00:00</published></entry></feed>`;
  const f = parseChannelFeed(xml);
  eq([f.title, f.entries.length, f.entries[0].short, f.entries[1].short], ["Canale", 2, false, true]);
});
test("parseLockups legge video e continuazione", () => {
  const j = { contents: { x: [{ lockupViewModel: { contentId: "v9", contentType: "LOCKUP_CONTENT_TYPE_VIDEO", contentImage: { thumbnailViewModel: { overlays: [{ b: { text: "1:02:03" } }] } }, metadata: { lockupMetadataViewModel: { title: { content: "Puntata" } } } } }, { continuationCommand: { token: "TOK" } }] } };
  const r = parseLockups(j);
  eq([r.items[0].videoId, r.items[0].title, r.items[0].duration, r.continuation], ["v9", "Puntata", 3723, "TOK"]);
});

// --- Podcast --- //
test("parseFeed legge episodi, durate e copertina", () => {
  const xml = `<?xml version="1.0"?><rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" version="2.0"><channel>
    <title>Pod</title><itunes:author>Autore</itunes:author><itunes:image href="https://img.example/a.jpg?max-w=3000&amp;max-h=3000"/><description>Desc &lt;b&gt;bold&lt;/b&gt;</description>
    <item><title>Vecchio</title><enclosure url="http://a.example/1.mp3" type="audio/mpeg"/><pubDate>Mon, 01 Dec 2026 08:00:00 GMT</pubDate><itunes:duration>1:02:03</itunes:duration><guid>g1</guid></item>
    <item><title>Nuovo</title><enclosure url="https://a.example/2.mp3" type="audio/mpeg"/><pubDate>Mon, 08 Dec 2026 08:00:00 GMT</pubDate><itunes:duration>600</itunes:duration></item>
    <item><title>Senza audio</title></item>
  </channel></rss>`;
  const f = parseFeed(xml, "https://feed.example/rss");
  eq([f.title, f.author, f.episodes.length, f.episodes[0].title, f.episodes[1].duration, f.description], ["Pod", "Autore", 2, "Nuovo", 3723, "Desc bold"]);
  ok(f.art.includes("max-w=600"), f.art);
  eq(f.id, rssId("https://feed.example/rss"));
});
test("smallArt e date relative", () => {
  eq(smallArt("https://x/i.jpg?max-w=3000&max-h=3000", 300), "https://x/i.jpg?max-w=300&max-h=300");
  const now = Date.parse("2026-12-27T12:00:00Z");
  eq(relativeDateIt("200K visualizzazioni • 3 giorni fa", now), "2026-12-24T12:00:00.000Z");
  eq(relativeDateIt("1 settimana fa", now), "2026-12-20T12:00:00.000Z");
  eq(relativeDateIt("niente", now), null);
});

// --- Player (motori finti) --- //
class FakeEngine extends Emitter {
  constructor() {
    super();
    this.loaded = [];
  }
  async load(id) {
    this.loaded.push(id);
    this.videoId = id;
  }
  play() {}
  pause() {}
  stop() {}
  seek() {}
  setRate() {}
  setQuality() {}
}
function makePlayer({ iosShell = false, streams = null, alt = null, notOnYouTube = false } = {}) {
  const lib = new Library(memoryStorage());
  lib.setSetting("autoRadio", false);
  const yt = new FakeEngine();
  const audio = new FakeEngine();
  const resolver = { resolve: async (t) => (notOnYouTube ? [] : [{ videoId: "v-" + t.id, score: 100 }]) };
  const storage = memoryStorage();
  const p = new Player({ yt, audio, resolver, library: lib, lb: {}, toast: () => {}, storage, iosShell, streams, alt });
  return { p, yt, audio, lib, storage };
}
const T = (id) => ({ id, kind: "music", title: "Brano " + id, artist: "A" });
const flush = () => new Promise((r) => setTimeout(r, 0));

test("coda: avanti, indietro, riproduci dopo, in coda", async () => {
  const { p, yt } = makePlayer();
  p.playList([T("a"), T("b"), T("c")], 1);
  await flush();
  eq(p.current().id, "b");
  eq(yt.loaded, ["v-b"]);
  p.addNext(T("x"));
  p.addToQueue(T("z"));
  eq(p.upcoming().map((t) => t.id), ["x", "c", "z"]);
  p.next();
  await flush();
  eq(p.current().id, "x");
  p.prev();
  await flush();
  eq(p.current().id, "b");
  p.jumpTo(2);
  await flush();
  eq(p.current().id, "z");
});
test("casuale tiene il brano attuale per primo", async () => {
  const { p } = makePlayer();
  const list = "abcdefgh".split("").map(T);
  p.playList(list, 3, null, { shuffle: true });
  await flush();
  eq(p.current().id, "d");
  eq([...p.order].sort(), list.map((_, i) => i).sort());
  p.setShuffle(false);
  eq(p.current().id, "d");
  eq(p.upcoming()[0].id, "e");
});
test("fine coda senza ripetizione si ferma; ripeti tutto ricomincia", async () => {
  const { p } = makePlayer();
  p.playList([T("a"), T("b")], 1);
  await flush();
  p.next(true);
  eq(p.status, "ended");
  p.repeat = "all";
  p.next(true);
  await flush();
  eq(p.current().id, "a");
});
test("iPhone: la pausa imposta da iOS in background viene annullata, quella chiesta no", async () => {
  const { p, yt } = makePlayer({ iosShell: true });
  let plays = 0;
  yt.play = () => plays++;
  p.playList([T("a")], 0);
  await flush();
  yt.emit("state", "playing");
  eq(p.status, "playing");
  p._onLifecycle("background");
  yt.emit("state", "paused"); // pausa di iOS
  eq(p.status, "playing", "la pausa di iOS non deve fermare il player");
  await new Promise((r) => setTimeout(r, 350));
  eq(plays, 1, "deve ripartire");
  p.pause(); // pausa dalla schermata di blocco
  yt.emit("state", "paused");
  eq(p.status, "paused");
  // telefonata: niente ripresa
  const b = makePlayer({ iosShell: true });
  b.p.playList([T("a")], 0);
  await flush();
  b.yt.emit("state", "playing");
  b.p._onLifecycle("background");
  b.p._onLifecycle("interrupted");
  b.yt.emit("state", "paused");
  eq(b.p.status, "paused");
  // fuori dall'app iPhone: comportamento normale
  const c = makePlayer();
  c.p.playList([T("a")], 0);
  await flush();
  c.yt.emit("state", "playing");
  c.p._onLifecycle("background");
  c.yt.emit("state", "paused");
  eq(c.p.status, "paused");
});
test("artisti preferiti: quattro viste in verticale, loghi a misura", () => {
  const lib = new Library(memoryStorage());
  const app = { library: lib, images: { artist: async () => null } };
  const artists = [{ mbid: "a", name: "A" }, { mbid: "b", name: "B" }];
  eq(lib.settings.artistsView, "grid", "vista predefinita");
  for (const mode of ["grid", "cards", "list", "compact"]) {
    lib.setSetting("artistsView", mode);
    lib.setSetting("logoSize", "s");
    const el = artistCollection(app, artists, { addHref: "#/home/edit" });
    ok(el.classList.contains("acoll-" + mode) && el.classList.contains("logo-s"), mode);
    eq(el.children.length, 3, mode + ": due artisti + Aggiungi");
  }
  lib.setSetting("artistsView", "sconosciuta");
  ok(artistCollection(app, artists).classList.contains("acoll-grid"), "vista non valida → griglia");
  eq(TEXT_SIZES.map((s) => s.id), ["s", "m", "l", "xl"]);
});
test("confronto versioni dell'app", () => {
  ok(compareVersions("1.10.0", "1.2.0") > 0);
  ok(compareVersions("1.0", "1.0.0") === 0);
  ok(compareVersions("1.0.0", "1.0.1") < 0);
});
test("audio diretto: parte senza lettore video; se rifiutato torna al lettore dallo stesso punto", async () => {
  const streams = { available: () => true, audioUrl: async (v) => "https://audio.example/" + v, markBad(v) { this.bad = v; } };
  const { p, yt, audio } = makePlayer({ streams });
  p.playList([T("a"), T("b")], 0);
  await flush();
  eq(p.engine, "audio");
  eq(audio.loaded, ["https://audio.example/v-a"]);
  eq(yt.loaded, []);
  audio.emit("state", "playing");
  audio.emit("time", { time: 42, duration: 200 });
  audio.emit("error", { code: 4 });
  await flush();
  eq(p.engine, "yt");
  eq(yt.loaded, ["v-a"], "stesso video nel lettore incorporato");
  eq(streams.bad, "v-a");
});
test("brano non su YouTube: si ascolta da Bandcamp; senza Bandcamp si passa oltre", async () => {
  const alt = { available: () => true, find: async (t) => (t.id === "a" ? { stream: "https://bc.example/a.mp3", page: "https://x.bandcamp.com/album/y" } : null) };
  const { p, audio } = makePlayer({ alt, notOnYouTube: true });
  p.playList([T("a"), T("b")], 0);
  await flush();
  eq(p.engine, "audio");
  eq(p.direct && p.direct.kind, "bandcamp");
  eq(audio.loaded, ["https://bc.example/a.mp3"]);
  p.next();
  await flush();
  eq(p.status, "error", "b non c'è da nessuna parte");
});
test("la x chiude il lettore: niente brano, coda vuota, nulla da riprendere", async () => {
  const { p, storage } = makePlayer();
  p.playList([T("a"), T("b")], 0);
  await flush();
  p.save();
  p.stop();
  eq(p.current(), null);
  eq(p.status, "idle");
  eq(p.queue.length, 0);
  eq(storage.getItem("sonic:player:v1"), "null");
});
test("audio diretto: scelta del formato dalla risposta di YouTube", () => {
  const url = "https://rr1.googlevideo.com/videoplayback?expire=1900000000&itag=140";
  const fmt = pickAudioFormat({ playabilityStatus: { status: "OK" }, streamingData: { adaptiveFormats: [{ itag: 251, mimeType: "audio/webm", url: "x" }, { itag: 140, mimeType: "audio/mp4; codecs=\"mp4a.40.2\"", url, bitrate: 130000 }] } });
  eq(fmt.url, url);
  eq(fmt.expires, 1900000000 * 1000);
  eq(pickAudioFormat({ playabilityStatus: { status: "LOGIN_REQUIRED" } }), null);
  eq(pickAudioFormat({ playabilityStatus: { status: "OK" }, streamingData: { adaptiveFormats: [{ itag: 140, mimeType: "audio/mp4", signatureCipher: "s=..." }] } }), null);
});
test("Bandcamp: pagina dell'album, ricerca e scelta del brano", () => {
  const tralbum = { artist: "OU", art_id: 123, url: "https://amydenio.bandcamp.com/album/ou-pisces-crisis", current: { title: "OU: Pisces Crisis" }, trackinfo: [
    { track_num: 1, title: "Wok", duration: 327.2, file: { "mp3-128": "https://t4.bcbits.com/stream/1" } },
    { track_num: 2, title: "Palle di Natale", duration: 236, file: { "mp3-128": "https://t4.bcbits.com/stream/2" } },
    { track_num: 3, title: "Senza file", duration: 100, file: null },
  ] };
  const html = `<div id="x" data-tralbum="${JSON.stringify(tralbum).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"></div>`;
  const a = parseTralbum(html);
  eq(a.title, "OU: Pisces Crisis");
  eq(a.cover, "https://f4.bcbits.com/img/a123_10.jpg");
  eq(a.tracks.map((x) => x.duration), [327, 236, 100]);
  eq(matchTrack(a.tracks, "Palle Di Natale (Remastered)", 237).stream, "https://t4.bcbits.com/stream/2");
  eq(matchTrack(a.tracks, "Senza file"), null, "brano senza ascolto libero");
  eq(matchTrack(a.tracks, "Tutt'altro titolo"), null);
  const s = parseSearch({ auto: { results: [{ type: "a", name: "OU: Pisces Crisis", band_name: "OU", item_url_path: "https://amydenio.bandcamp.com/album/ou-pisces-crisis" }, { type: "b", name: "OU" }] } });
  eq(s, [{ type: "a", name: "OU: Pisces Crisis", band: "OU", url: "https://amydenio.bandcamp.com/album/ou-pisces-crisis" }]);
});
test("Spotify: link e pagina della playlist", () => {
  eq(parseSpotifyLink("guarda https://open.spotify.com/intl-it/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc"), { type: "playlist", id: "37i9dQZF1DXcBWIGoYBM5M" });
  eq(parseSpotifyLink("spotify:album:4aawyAB9vmqN3uQ7FjRGTy"), { type: "album", id: "4aawyAB9vmqN3uQ7FjRGTy" });
  eq(parseSpotifyLink("https://example.com/playlist/x"), null);
  const data = { props: { pageProps: { state: { data: { entity: { type: "playlist", name: "Prova", subtitle: "Carlo", coverArt: { sources: [{ url: "https://i.scdn.co/image/x" }] }, trackList: [
    { title: "Karma Police", subtitle: "Radiohead", duration: 264000, uri: "spotify:track:1" },
    { title: "Under Pressure", subtitle: "Queen, David Bowie", duration: 248000, uri: "spotify:track:2" },
  ] } } } } } };
  const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`;
  const list = parseSpotifyEmbed(html);
  eq(list.name, "Prova");
  eq(list.tracks.length, 2);
  eq(list.tracks[1].artists, ["Queen", "David Bowie"]);
  const tr = fromSpotify(list.tracks[1]);
  eq([tr.id, tr.artist, tr.duration, tr.kind], ["sp:2", "Queen", 248, "music"]);
  let threw = false;
  try {
    parseSpotifyEmbed("<html></html>");
  } catch {
    threw = true;
  }
  ok(threw, "pagina senza dati → errore chiaro");
});
test("account: unione delle librerie e risposta di Google", () => {
  const a = { stamp: 10, artists: { x: { mbid: "x", name: "X" } }, liked: [T("a")], playlists: [{ id: "p", name: "P", tracks: [T("a")] }], episodes: { e: { pos: 50 } }, history: [{ at: 5, track: T("a") }], searches: ["uno"], settings: { genres: ["jazz"], profileName: "vecchio" } };
  const b = { stamp: 20, artists: { y: { mbid: "y", name: "Y" } }, liked: [T("a"), T("b")], playlists: [{ id: "p", name: "P", tracks: [T("b")] }, { id: "q", name: "Q", tracks: [] }], episodes: { e: { pos: 80, done: true } }, history: [{ at: 9, track: T("b") }], searches: ["due"], settings: { genres: ["rock"], profileName: "nuovo" } };
  const m = mergeLibraries(a, b);
  eq(Object.keys(m.artists).sort(), ["x", "y"]);
  eq(m.liked.map((x) => x.id), ["a", "b"]);
  eq(m.playlists.map((p) => [p.id, p.tracks.map((x) => x.id)]), [["p", ["a", "b"]], ["q", []]]);
  eq([m.episodes.e.pos, m.episodes.e.done], [80, true]);
  eq(m.history.map((x) => x.at), [9, 5]);
  eq(m.settings.profileName, "nuovo", "impostazioni della copia più recente");
  eq(m.settings.genres.sort(), ["jazz", "rock"]);
  eq(m.stamp, 20);
  eq(parseAuthParams("#access_token=ya29.a0AbCdEfGhIjKlMnOpQrStUv&token_type=Bearer&state=web:abc"), { access_token: "ya29.a0AbCdEfGhIjKlMnOpQrStUv", state: "web:abc" });
  eq(parseAuthParams("#error=access_denied&state=web:abc"), { error: "access_denied" });
  eq(parseAuthParams("#access_token=<script>&state=x"), null);
  ok(!hasContent({ artists: {}, liked: [], playlists: [], settings: { genres: [] } }), "libreria vuota");
  ok(hasContent({ artists: {}, liked: [], playlists: [], settings: { genres: ["jazz"] } }), "anche solo un genere conta");
  const lib = new Library(memoryStorage());
  lib.setSetting("textSize", "xl");
  ok(!("textSize" in lib.syncData().settings), "le preferenze del dispositivo non si sincronizzano");
  lib.replaceFromSync({ playlists: [], settings: { textSize: "s", profileName: "Da remoto" } });
  eq([lib.settings.textSize, lib.settings.profileName], ["xl", "Da remoto"]);
});
test("Android Auto: elenco compatto e scelta dall'auto", () => {
  const { p, lib } = makePlayer();
  lib.toggleLike(T("a"));
  lib.toggleLike(T("b"));
  const app = { library: lib, player: p, played: null, playTracks(tracks, i, c) { this.played = [tracks.map((x) => x.id), i, c.type]; }, startRadio() {} };
  const tree = autoTree(app);
  eq(tree.liked.map((x) => x.id), lib.liked.map((x) => x.id));
  eq(Object.keys(tree.liked[0]).sort(), ["artist", "cover", "id", "title"]);
  playAutoId(app, "liked/1");
  eq(app.played, [lib.liked.map((x) => x.id), 1, "liked"]);
});
test("shuffleInPlace conserva gli elementi", () => {
  const a = [1, 2, 3, 4, 5, 6];
  eq(shuffleInPlace(a.slice()).sort(), a);
});

// --- Libreria --- //
function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
test("libreria: mi piace, playlist senza doppioni, esporta e importa", () => {
  const lib = new Library(memoryStorage());
  ok(lib.toggleLike(T("a")));
  ok(lib.isLiked(T("a")));
  const pl = lib.createPlaylist("Prova");
  eq(lib.addToPlaylist(pl.id, [T("a"), T("b"), T("a")]), 2);
  eq(lib.addToPlaylist(pl.id, [T("b")]), 0);
  lib.moveInPlaylist(pl.id, 0, 1);
  eq(lib.playlist(pl.id).tracks.map((t) => t.id), ["b", "a"]);
  const json = lib.exportJson();
  const other = new Library(memoryStorage());
  other.importJson(json);
  eq(other.playlists[0].name, "Prova");
  ok(other.isLiked(T("a")));
  let threw = false;
  try {
    other.importJson('{"x":1}');
  } catch {
    threw = true;
  }
  ok(threw, "un file non valido deve dare errore");
});
test("avanzamento episodi: quasi finito = ascoltato", () => {
  const lib = new Library(memoryStorage());
  lib.setEpisodeProgress("e1", 100, 1000);
  eq(lib.episodeProgress("e1").pos, 100);
  lib.setEpisodeProgress("e1", 990, 1000);
  ok(lib.episodeProgress("e1").done);
});
test("compact taglia le descrizioni lunghe", () => {
  const c = compact({ id: "x", title: "t", description: "a".repeat(5000), junk: 1 });
  eq(c.description.length, 600);
  ok(!("junk" in c));
});
test("generi: etichette (inglese e italiano) e scelta in Home", () => {
  _setLangForTest("en");
  eq(genreLabel("classical"), "Classical");
  _setLangForTest("it");
  eq(genreLabel("classical"), "Classica");
  eq(genreLabel("acid house"), "Acid house");
  _setLangForTest("en");
  const lib = new Library(memoryStorage());
  eq(lib.genres, [], "all'inizio la Home non ha generi");
  ok(lib.toggleGenre("jazz"));
  ok(lib.toggleGenre("bebop"));
  eq(lib.genres, ["jazz", "bebop"]);
  ok(!lib.toggleGenre("jazz"));
  eq(lib.genres, ["bebop"]);
});
test("Home: i vecchi generi predefiniti vengono tolti, le scelte restano", () => {
  const st = memoryStorage();
  st.setItem("sonic:library:v1", JSON.stringify({ settings: { genres: ["jazz", "blues", "rock", "soul", "funk", "classical", "pop", "folk", "electronic", "hip hop", "reggae", "canzone d'autore"] } }));
  eq(new Library(st).genres, []);
  st.setItem("sonic:library:v1", JSON.stringify({ settings: { genres: ["jazz", "bebop"] } }));
  eq(new Library(st).genres, ["jazz", "bebop"]);
  const lib = new Library(memoryStorage());
  eq(lib.settings.homeSections.recent, false);
  lib.setHomeSection("recent", true);
  eq(lib.settings.homeSections.recent, true);
});
test("condivisione: profilo codificato, decodificato e controllato", async () => {
  const lib = new Library(memoryStorage());
  lib.setSetting("profileName", "Carlo");
  lib.toggleFollow({ mbid: "a74b1b7f-71a5-4011-9441-d0b5e4122711", name: "Radiohead", image: "https://commons.wikimedia.org/x.jpg" });
  lib.toggleSubscribe({ id: "rss:abc", kind: "rss", title: "Globo", author: "Il Post", art: "https://img/x.jpg", feedUrl: "https://feeds.example/globo" });
  const link = await profileLink(lib, { artists: true, podcasts: true });
  const code = codeFromLink(link);
  ok(code && /^[zj][\w-]+$/.test(code), link);
  const p = parseProfile(await decodePayload(code));
  eq([p.name, p.artists[0].name, p.artists[0].mbid, p.podcasts[0].title, p.podcasts[0].feedUrl], ["Carlo", "Radiohead", "a74b1b7f-71a5-4011-9441-d0b5e4122711", "Globo", "https://feeds.example/globo"]);
  // Dati estranei o pericolosi vengono scartati.
  const bad = parseProfile({ v: 1, n: "x", a: [["non-un-id", "X", ""], ["a74b1b7f-71a5-4011-9441-d0b5e4122711", "Ok", "javascript:alert(1)"]], p: [["rss:1", "rss", "T", "", "", "javascript:x", ""]] });
  eq([bad.artists.length, bad.artists[0].image, bad.podcasts.length], [1, null, 0]);
});
test("Invidious: risultati nello stesso formato di YouTube", () => {
  const r = parseInvidiousSearch([
    { type: "video", videoId: "v1", title: "Creep", author: "Radiohead - Topic", lengthSeconds: 239 },
    { type: "channel", authorId: "UC1" },
    { type: "video", videoId: "v2", title: "Radiohead - Creep (Live)", author: "Fan", lengthSeconds: 260 },
  ]);
  eq(r.map((x) => [x.videoId, x.type, x.artists, x.duration]), [["v1", "song", "Radiohead", 239], ["v2", "web", "", 260]]);
  const v = parseInvidiousVideos({ videos: [{ videoId: "e1", title: "Puntata 1", lengthSeconds: 3600, published: 1798300000 }], continuation: "C" });
  eq([v.items[0].videoId, v.items[0].duration, v.continuation, !!v.items[0].published], ["e1", 3600, "C", true]);
});
test("aggregateGenre: brani, album senza doppioni, artisti per frequenza", () => {
  const m = (rec, rg, album, artist, mbid, caa) => ({
    recording: { name: rec, length: 200000 },
    release: { name: album, mbid: "rel-" + rg, release_group_mbid: rg, caa_id: caa, caa_release_mbid: caa ? "rel-" + rg : null, album_artist_name: artist },
    artist: { name: artist, artists: [{ name: artist, artist_mbid: mbid }] },
  });
  const meta = {
    r1: m("Uno", "g1", "Kind of Blue", "Miles Davis", "a1", 11),
    r2: m("Due", "g2", "Kind of Blue", "Miles Davis", "a1", 12),
    r3: m("Tre", "g3", "Blue Train", "John Coltrane", "a2", null),
  };
  const g = aggregateGenre([{ recording_mbid: "r1" }, { recording_mbid: "r2" }, { recording_mbid: "r3" }, { recording_mbid: "manca" }], meta);
  eq(g.tracks.length, 3);
  eq(g.albums.map((a) => a.title), ["Kind of Blue", "Blue Train"]);
  eq(g.artists.map((a) => [a.name, a.n]), [["Miles Davis", 2], ["John Coltrane", 1]]);
  ok(g.artists[0].cover && !g.artists[1].cover);
});
test("illustrazioni dei generi", () => {
  eq(["jazz", "cool jazz", "blues rock", "baroque", "techno", "reggae", "hip hop", "canzone d'autore", "gregorian chant"].map(genreArtKind), ["sax", "sax", "guitar", "violin", "synth", "drum", "mic", "mic", "vinyl"]);
});
test("router: legge percorso e parametri", () => {
  const r = new Router([]);
  const old = location.hash;
  history.replaceState(history.state, "", "#/search?q=ciao%20mondo&f=all");
  eq(r.parse(), { path: "/search", query: { q: "ciao mondo", f: "all" } });
  history.replaceState(history.state, "", old || "#");
});

// --- Esecuzione --- //
const ul = document.getElementById("results");
let pass = 0;
for (const t of tests) {
  const li = document.createElement("li");
  try {
    await t.fn();
    pass++;
    li.innerHTML = `<span class="ok">✓</span> ${t.name}`;
  } catch (e) {
    li.innerHTML = `<span class="ko">✗</span> ${t.name}<pre>${String(e && e.stack ? e.stack : e).replace(/</g, "&lt;")}</pre>`;
  }
  ul.appendChild(li);
}
const sum = document.getElementById("summary");
sum.textContent = `${pass} / ${tests.length} test superati`;
sum.className = pass === tests.length ? "ok" : "ko";
window.TEST_RESULT = { pass, total: tests.length };
