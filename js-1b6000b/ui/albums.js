/** Caricamento di un album (gruppo di uscite o edizione precisa) con i suoi brani. */
import { pickBestRelease } from "../api/musicbrainz.js";
import { releaseCover, releaseGroupCover } from "../api/coverart.js";
import { fromReleaseTrack } from "../library/tracks.js";
import { t } from "../core/i18n.js";

/**
 * @param {object} app
 * @param {{rgMbid?: string, releaseMbid?: string}} ids
 * @returns {Promise<{rg: object|null, release: object, tracks: object[], cover: string, context: object}>}
 */
export async function loadAlbum(app, { rgMbid = null, releaseMbid = null }) {
  let rg = null;
  let release;
  if (releaseMbid) {
    release = await app.mb.release(releaseMbid);
    rg = release["release-group"] || null;
  } else {
    rg = await app.mb.releaseGroup(rgMbid);
    const best = pickBestRelease(rg.releases || []);
    if (!best) throw new Error(t("No edition available for this album"));
    release = await app.mb.release(best.id);
  }
  const rgId = rg ? rg.id : null;
  // La copertina del gruppo di uscite c'è quasi sempre; quella della singola edizione non sempre.
  const small = rgId ? releaseGroupCover(rgId, 250) : releaseCover(release.id, 250);
  const tracks = [];
  for (const m of release.media || []) {
    for (const t of m.tracks || []) {
      const tr = fromReleaseTrack(t, release);
      tr.albumMbid = rgId;
      tr.cover = small;
      tr.disc = m.position || 1;
      tracks.push(tr);
    }
  }
  return {
    rg,
    release,
    tracks,
    cover: rgId ? releaseGroupCover(rgId, 500) : releaseCover(release.id, 500),
    context: { type: "album", title: release.title, href: rgId ? `/album/${rgId}` : `/release/${release.id}`, cover: small },
  };
}
