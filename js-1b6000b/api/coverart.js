/**
 * Cover Art Archive: copertine collegate a MusicBrainz. Solo indirizzi, nessuna richiesta:
 * le immagini le carica il browser (con segnaposto se non c'è la copertina).
 */
const CAA = "https://coverartarchive.org";

/** Copertina di un album (gruppo di uscite). size: 250, 500, 1200. */
export const releaseGroupCover = (mbid, size = 250) => (mbid ? `${CAA}/release-group/${mbid}/front-${size}` : null);

/** Copertina di un'edizione precisa. */
export const releaseCover = (mbid, size = 250) => (mbid ? `${CAA}/release/${mbid}/front-${size}` : null);

/** Copertina dai dati di ListenBrainz (caa_release_mbid + caa_id): indirizzo diretto. */
export const caaCover = (releaseMbid, caaId, size = 250) =>
  releaseMbid && caaId ? `${CAA}/release/${releaseMbid}/${caaId}-${size}.jpg` : releaseCover(releaseMbid, size);

/** Versione più grande di una copertina già nota (per la schermata di ascolto). */
export function largerCover(url, size = 500) {
  if (!url) return url;
  if (url.includes("coverartarchive.org")) return url.replace(/front-\d+$/, `front-${size}`).replace(/-(\d+)\.jpg$/, `-${size}.jpg`);
  // Miniature di YouTube Music: "=w120-h120..." → più grande
  if (/googleusercontent\.com|ggpht\.com/.test(url)) return url.replace(/=w\d+-h\d+/, `=w${size}-h${size}`).replace(/=s\d+/, `=s${size}`);
  if (url.includes("i.ytimg.com")) return url.replace(/\/(default|mqdefault|hqdefault)\.jpg/, "/hqdefault.jpg");
  return url;
}
