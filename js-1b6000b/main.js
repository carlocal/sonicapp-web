/**
 * Sonika - punto di partenza: costruisce tutti i pezzi e li collega (un solo posto).
 */
import { KvCache } from "./core/kv.js";
import { lang, translateDom } from "./core/i18n.js";
import * as native from "./core/native.js";
import { setProxy } from "./core/net.js";
import { Router } from "./core/router.js";
import { MusicBrainzClient } from "./api/musicbrainz.js";
import { ListenBrainzClient } from "./api/listenbrainz.js";
import { WikiClient } from "./api/wiki.js";
import { LyricsClient } from "./api/lyrics.js";
import { YouTubeClient } from "./api/youtube.js";
import { PodcastClient } from "./api/podcasts.js";
import { ImageResolver } from "./api/images.js";
import { StreamResolver } from "./api/streams.js";
import { AccountSync } from "./core/account.js";
import { wireAndroidAuto } from "./ui/auto.js";
import { BandcampClient } from "./api/bandcamp.js";
import { TrackResolver } from "./player/resolver.js";
import { YouTubeEngine } from "./player/yt-engine.js";
import { AudioEngine } from "./player/audio-engine.js";
import { Player } from "./player/player.js";
import { Library } from "./library/library.js";
import { App } from "./ui/app.js";
import { applyTextSize } from "./ui/display.js";
import { toast } from "./ui/components.js";
import { homeView } from "./ui/views/home.js";
import { searchView } from "./ui/views/search.js";
import { libraryView } from "./ui/views/library.js";
import { podcastsView } from "./ui/views/podcasts.js";
import { artistView } from "./ui/views/artist.js";
import { albumView } from "./ui/views/album.js";
import { playlistView } from "./ui/views/playlist.js";
import { genreView } from "./ui/views/genre.js";
import { genresView } from "./ui/views/genres.js";
import { homeEditView } from "./ui/views/home-edit.js";
import { importView } from "./ui/views/import.js";
import { podcastView } from "./ui/views/podcast.js";
import { settingsView } from "./ui/views/settings.js";

const ID = "([0-9a-f-]{36})";
const ROUTES = [
  { id: "home", pattern: /^\/$/, view: homeView, tab: "home" },
  { id: "search", pattern: /^\/search$/, view: searchView, tab: "search" },
  { id: "library", pattern: /^\/library$/, view: libraryView, tab: "library" },
  { id: "podcasts", pattern: /^\/podcasts$/, view: podcastsView, tab: "podcasts" },
  { id: "artist", pattern: new RegExp(`^/artist/${ID}$`), keys: ["id"], view: artistView, hero: true },
  { id: "album", pattern: new RegExp(`^/album/${ID}$`), keys: ["id"], view: albumView, hero: true },
  { id: "release", pattern: new RegExp(`^/release/${ID}$`), keys: ["release"], view: albumView, hero: true },
  { id: "playlist", pattern: /^\/playlist\/([\w-]+)$/, keys: ["id"], view: playlistView, hero: true },
  { id: "home-edit", pattern: /^\/home\/edit$/, view: homeEditView },
  { id: "import", pattern: /^\/import$/, view: importView },
  { id: "genres", pattern: /^\/genres$/, view: genresView },
  { id: "genre", pattern: /^\/genre\/(.+)$/, keys: ["name"], view: genreView, hero: true },
  { id: "podcast", pattern: /^\/podcast\/(.+)$/, keys: ["id"], view: podcastView, hero: true },
  { id: "settings", pattern: /^\/settings$/, view: settingsView, tab: "settings" },
];

// Lingua: testi fissi della pagina e, nelle app, i pochi testi nativi (avvisi, notifica).
translateDom();
native.ready().then((ok) => ok && native.send("lang", { lang: lang() }));

const cache = new KvCache();
const library = new Library();
applyTextSize(library.settings.textSize);
const lb = new ListenBrainzClient(cache);
const yt = new YouTubeClient({ instances: () => library.settings.invidious || [] });
setProxy(library.settings.proxyUrl);
library.on("change", (t) => t === "settings" && setProxy(library.settings.proxyUrl));
const engine = new YouTubeEngine("yt-player");
const resolver = new TrackResolver({ yt, cache });
const mb = new MusicBrainzClient(cache);
const wiki = new WikiClient(cache);
const images = new ImageResolver({ mb, wiki, yt, cache });

const app = new App({
  router: new Router(ROUTES),
  player: new Player({ yt: engine, audio: new AudioEngine(), resolver, library, lb, toast, streams: new StreamResolver(), alt: new BandcampClient() }),
  library,
  cache,
  engine,
  resolver,
  yt,
  lb,
  mb,
  wiki,
  images,
  lyrics: new LyricsClient(cache),
  pods: new PodcastClient(cache),
  podcastCache: new Map(),
});
// Account Google (libreria sincronizzata tra dispositivi): parte dopo l'interfaccia.
app.account = new AccountSync({ library });
app.start();
app.account.start();
wireAndroidAuto(app);
window.sonic = app; // per le prove dalla console
