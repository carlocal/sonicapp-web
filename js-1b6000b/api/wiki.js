/**
 * Wikidata e Wikipedia: foto e biografia degli artisti.
 * MusicBrainz collega ogni artista alla sua voce Wikidata; da lì prendiamo la foto (Wikimedia
 * Commons) e il riassunto della pagina Wikipedia, in italiano se c'è, altrimenti in inglese.
 */
import { http } from "../core/net.js";
import { DAY } from "../core/kv.js";
import { lang } from "../core/i18n.js";

export class WikiClient {
  /** @param {import("../core/kv.js").KvCache} cache */
  constructor(cache) {
    this.cache = cache;
  }

  /**
   * Foto e biografia di un artista dalle sue relazioni MusicBrainz.
   * @param {object} mbArtist  risposta di MusicBrainzClient.artist (con url-rels)
   * @returns {Promise<{image: string|null, bio: string|null, bioUrl: string|null}>}
   */
  async artistInfo(mbArtist) {
    const rels = mbArtist.relations || [];
    const wd = rels.find((r) => r.type === "wikidata");
    const qid = wd && wd.url && (wd.url.resource.match(/(Q\d+)/) || [])[1];
    if (!qid) return { image: null, bio: null, bioUrl: null };
    // Biografia nella lingua dell'interfaccia: italiano → it.wikipedia (se manca, en); inglese → solo en.
    const uiLang = lang();
    return this.cache.wrap(`wiki:${uiLang}:${qid}`, 14 * DAY, async () => {
      const data = await http(`https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`, { retries: 1 });
      const ent = data.entities[qid] || Object.values(data.entities)[0];
      const p18 = ent.claims && ent.claims.P18 && ent.claims.P18[0].mainsnak.datavalue;
      const image = p18 ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(p18.value)}?width=640` : null;
      const site = ent.sitelinks || {};
      const itLink = uiLang === "it" && site.itwiki ? ["it", site.itwiki.title] : null;
      const link = itLink || (site.enwiki ? ["en", site.enwiki.title] : null);
      let bio = null;
      let bioUrl = null;
      if (link) {
        try {
          const s = await http(`https://${link[0]}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(link[1])}`);
          bio = s.extract || null;
          bioUrl = s.content_urls && s.content_urls.mobile ? s.content_urls.mobile.page : null;
        } catch (e) {
          console.warn("[wiki] riassunto non disponibile", e);
        }
      }
      return { image, bio, bioUrl };
    });
  }
}
