/** Sezione Podcast: podcast attivati e nuovi episodi. */
import { h, mount, fmtDate, fmtLong } from "../../core/dom.js";
import { t } from "../../core/i18n.js";
import { canBypassCors } from "../../core/net.js";
import { icon } from "../icons.js";
import { card, emptyState, grid, section, skeletonRows, trackRow } from "../components.js";
import { latestEpisodes } from "../podcast-data.js";
import { shareProfile } from "./library.js";

export async function podcastsView(app, ctx, root) {
  const lib = app.library;
  const pods = lib.podcasts;
  root.append(
    h("div.page-head", null, h("h1.page-title", null, t("Podcasts"))),
    h("a.search-field", { href: "#/search?f=podcasts", style: { marginTop: "8px" } }, icon("search"), h("span.muted", null, t("Search for a podcast or YouTube channel"))),
  );
  if (!canBypassCors()) {
    root.append(h("div.notice", null, t("On iPhone and computers some podcasts don't let you read episodes without the Android app: in that case you need a personal proxy (Settings).")));
  }
  if (!pods.length) {
    root.append(emptyState("podcast", t("No subscribed podcasts"), t("Search for your podcasts (YouTube channels too) and tap \"Subscribe\": new episodes will show up here."), h("a.btn.primary", { href: "#/search?f=podcasts" }, t("Search podcasts"))));
    return;
  }
  const shareBtn = h("button.link", { onclick: () => shareProfile(app, { artists: false, podcasts: true }) }, t("Share"));
  const mine = section(t("Your podcasts"), grid(pods.map((p) => card({ href: `/podcast/${encodeURIComponent(p.id)}`, img: p.art, title: p.title, sub: p.kind === "yt" ? t("YouTube channel") : p.author || t("Podcast"), kind: "podcast" }))));
  mine.querySelector(".section-head").appendChild(shareBtn);
  root.append(mine);
  const box = h("div", null, skeletonRows(5));
  root.append(section(t("New episodes"), box));
  const eps = await latestEpisodes(app, pods);
  if (!ctx.isCurrent()) return;
  if (!eps.length) return mount(box, h("div.empty", null, t("No episodes in the last three weeks.")));
  mount(box, h("div.tracklist", null, eps.map((ep) => episodeRow(app, ep, [ep]))));
}

/** Riga di un episodio con data, durata e avanzamento d'ascolto. */
export function episodeRow(app, ep, list, index = 0, showPodcast = true) {
  const prog = app.library.episodeProgress(ep.id);
  const sub = [showPodcast ? ep.podcastTitle : null, ep.published ? fmtDate(ep.published) : null, ep.duration ? fmtLong(ep.duration) : null].filter(Boolean).join(" · ");
  const extra = prog && !prog.done && prog.pos > 0 && prog.dur ? h("div.progress-mini", null, h("div", { style: { width: Math.min(100, (prog.pos / prog.dur) * 100) + "%" } })) : null;
  const row = trackRow(app, ep, {
    showCover: true,
    sub: (prog && prog.done ? "✓ " : "") + sub,
    extra,
    onPlay: () => app.playTracks(list, index, { type: "podcast", title: ep.podcastTitle, href: `/podcast/${encodeURIComponent(ep.podcastId)}`, cover: ep.cover }),
  });
  if (prog && prog.done) row.classList.add("done");
  return row;
}
