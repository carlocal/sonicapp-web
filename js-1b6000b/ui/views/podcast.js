/** Pagina di un podcast (feed RSS o canale YouTube): attivazione ed elenco episodi. */
import { h, mount } from "../../core/dom.js";
import { t } from "../../core/i18n.js";
import { icon } from "../icons.js";
import { cover, emptyState, errorState, skeletonRows } from "../components.js";
import { loadEpisodes } from "../podcast-data.js";
import { episodeRow } from "./podcasts.js";
import { openExternal } from "./artist.js";

const PAGE = 30;

export async function podcastView(app, ctx, root) {
  const id = ctx.params.id;
  const lib = app.library;
  let pod = lib.podcast(id) || app.podcastCache.get(id);
  if (!pod && id.startsWith("yt:")) pod = { id, kind: "yt", channelId: id.slice(3), title: "", art: null };
  if (!pod) {
    return mount(root, h("div", { style: { paddingTop: "90px" } }, emptyState("podcast", t("Podcast not found"), t("Search for it again in the Podcasts section."), h("a.btn", { href: "#/search?f=podcasts" }, t("Search podcasts")))));
  }
  mount(root, h("div.hero", null, cover(pod.art, pod.title || "Podcast", { cls: "big", kind: "podcast" }), h("h1.hero-title", null, pod.title || "")), skeletonRows(6));

  let data;
  try {
    data = await loadEpisodes(app, pod);
  } catch (e) {
    if (!ctx.isCurrent()) return;
    return mount(root, h("div.hero", null, cover(pod.art, pod.title || "Podcast", { cls: "big", kind: "podcast" }), h("h1.hero-title", null, pod.title || "")), errorState(e, () => app.router.replace(`/podcast/${encodeURIComponent(id)}`)));
  }
  if (!ctx.isCurrent()) return;
  const info = data.info;
  ctx.setTitle(info.title);
  const episodes = data.episodes.slice();
  let shown = 0;

  const subBtn = h("button.btn");
  const renderSub = () => {
    const on = lib.isSubscribed(id);
    subBtn.classList.toggle("on", on);
    mount(subBtn, icon(on ? "bellOn" : "bell"), on ? t("Subscribed") : t("Subscribe"));
  };
  subBtn.onclick = () => {
    const on = lib.toggleSubscribe(info);
    app.toast(on ? t("Podcast subscribed: new episodes will appear in the Podcasts section") : t("Podcast unsubscribed"));
    renderSub();
  };
  renderSub();

  const list = h("div.tracklist");
  const moreBtn = h("button.btn.ghost", { style: { margin: "10px auto 0", display: "flex" } }, t("Load more episodes"));
  const showMore = async () => {
    if (shown >= episodes.length && data.more) {
      moreBtn.disabled = true;
      try {
        const extra = await data.more();
        if (!extra.length) data.more = null;
        const have = new Set(episodes.map((e) => e.id));
        episodes.push(...extra.filter((e) => !have.has(e.id)));
      } catch (e) {
        app.toast(t("Couldn't load more episodes"));
      }
      moreBtn.disabled = false;
    }
    const next = episodes.slice(shown, shown + PAGE);
    next.forEach((ep, k) => list.appendChild(episodeRow(app, ep, [ep], 0, false)));
    shown += next.length;
    moreBtn.hidden = shown >= episodes.length && !data.more;
    app.refreshActive();
  };

  mount(
    root,
    h(
      "div.hero",
      null,
      info.art ? h("div.hero-bg", { style: { backgroundImage: `url("${info.art}")` } }) : null,
      cover(info.art, info.title, { cls: "big", kind: "podcast" }),
      h("div.hero-kicker", null, pod.kind === "yt" ? t("YouTube channel") : t("Podcast")),
      h("h1.hero-title", null, info.title),
      info.author ? h("div.hero-meta", null, info.author) : null,
      h(
        "div.hero-actions",
        null,
        episodes.length ? h("button.play-fab", { "aria-label": t("Latest episode"), onclick: () => list.querySelector(".track")?.click() }, icon("play")) : null,
        subBtn,
        h("div.grow"),
        pod.kind === "yt"
          ? h("button.icon-btn", { "aria-label": t("Open on YouTube"), onclick: () => openExternal(`https://www.youtube.com/channel/${pod.channelId}`) }, icon("external"))
          : null,
      ),
    ),
    info.description ? h("div.bio", { style: { marginTop: "6px" }, onclick: (e) => e.currentTarget.classList.toggle("open") }, info.description) : null,
    h("div.section-head", { style: { marginTop: "22px" } }, h("h2", null, t("Episodes"))),
    episodes.length || data.more ? list : emptyState("podcast", t("No episodes"), ""),
    moreBtn,
  );
  moreBtn.onclick = showMore;
  await showMore();
}
