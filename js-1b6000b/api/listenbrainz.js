/**
 * ListenBrainz (progetto gemello di MusicBrainz): ascolti, popolarità, classifiche, nuove uscite.
 * https://listenbrainz.readthedocs.io/en/latest/users/api/
 * Gli identificativi sono quelli di MusicBrainz: i dati si collegano al catalogo senza traduzioni.
 */
import { http } from "../core/net.js";
import { DAY, HOUR } from "../core/kv.js";

const BASE = "https://api.listenbrainz.org/1/";

export class ListenBrainzClient {
  /** @param {import("../core/kv.js").KvCache} cache */
  constructor(cache) {
    this.cache = cache;
  }

  _get(path, ttl) {
    return this.cache.wrap(`lb:${path}`, ttl, () => http(BASE + path, { retries: 1, timeout: 30000 }));
  }

  /**
   * Brani più ascoltati di un artista (già ordinati). La risposta è grande (tutti i brani):
   * ne teniamo solo i primi.
   */
  async topRecordingsForArtist(artistMbid, keep = 50) {
    return this.cache.wrap(`lb:top-rec:${artistMbid}`, 3 * DAY, async () => {
      const all = await http(`${BASE}popularity/top-recordings-for-artist/${artistMbid}`, { timeout: 30000 });
      return (all || []).slice(0, keep).map((r) => ({
        recording_mbid: r.recording_mbid,
        recording_name: r.recording_name,
        release_mbid: r.release_mbid,
        release_name: r.release_name,
        caa_id: r.caa_id,
        caa_release_mbid: r.caa_release_mbid,
        length: r.length,
        artists: r.artists,
        artist_name: r.artist_name,
        total_listen_count: r.total_listen_count,
      }));
    });
  }

  /** Uscite degli ultimi `days` giorni (con copertina quando c'è): in Home solo quelle degli artisti seguiti. */
  async freshReleases(days = 7) {
    return this.cache.wrap(`lb:fresh:${days}`, 6 * HOUR, async () => {
      const r = await http(`${BASE}explore/fresh-releases/?days=${days}&past=true&future=false`, { timeout: 30000 });
      return (r.payload.releases || []).map((x) => ({
        release_group_mbid: x.release_group_mbid,
        release_mbid: x.release_mbid,
        release_name: x.release_name,
        artist_credit_name: x.artist_credit_name,
        artist_mbids: x.artist_mbids || [],
        caa_id: x.caa_id,
        caa_release_mbid: x.caa_release_mbid,
        release_date: x.release_date,
        type: x.release_group_primary_type,
        listen_count: x.listen_count || 0,
      }));
    });
  }

  /**
   * "Radio" di un artista: brani di artisti simili.
   * @returns {Promise<Array<{recording_mbid, similar_artist_mbid, similar_artist_name}>>}
   */
  async artistRadio(artistMbid, { similar = 12, perArtist = 3 } = {}) {
    const path =
      `lb-radio/artist/${artistMbid}?mode=easy&max_similar_artists=${similar}` +
      `&max_recordings_per_artist=${perArtist}&pop_begin=0&pop_end=100`;
    const r = await this._get(path, DAY);
    return Object.values(r || {}).flat();
  }

  /**
   * "Radio" di un genere: brani etichettati con quel genere su MusicBrainz (tag di brano,
   * album o artista), scelti a caso in una fascia di notorietà ampia (non solo i più ascoltati).
   * @param {string} tag  nome del genere MusicBrainz (es. "jazz")
   * @param {{count?: number, popBegin?: number, popEnd?: number, fresh?: boolean}} [o]
   * @returns {Promise<Array<{recording_mbid: string}>>}
   */
  async tagRadio(tag, { count = 100, popBegin = 10, popEnd = 100, fresh = false } = {}) {
    const path = `lb-radio/tags?tag=${encodeURIComponent(tag)}&operator=or&pop_begin=${popBegin}&pop_end=${popEnd}&count=${count}`;
    if (fresh) await this.cache.delete(`lb:${path}`);
    return this._get(path, DAY);
  }

  /** Numero di ascolti di molti brani in una sola richiesta (per ordinare i risultati di ricerca). */
  async recordingPopularity(mbids) {
    if (!mbids.length) return {};
    const key = `lb:pop:${mbids.slice().sort().join(",")}`;
    return this.cache.wrap(key, 3 * DAY, async () => {
      const r = await http(`${BASE}popularity/recording`, { method: "POST", body: { recording_mbids: mbids }, timeout: 15000 });
      const out = {};
      for (const x of r || []) out[x.recording_mbid] = x.total_listen_count || 0;
      return out;
    });
  }

  /**
   * Titoli, artisti e uscita di molti brani. A blocchi di 40: con indirizzi più lunghi il
   * servizio rifiuta la richiesta fatta dal browser.
   */
  async recordingMetadata(mbids) {
    const CHUNK = 40;
    const parts = [];
    for (let i = 0; i < mbids.length; i += CHUNK) {
      const qs = `recording_mbids=${mbids.slice(i, i + CHUNK).join(",")}&inc=artist%20release`;
      parts.push(this._get(`metadata/recording/?${qs}`, 7 * DAY));
    }
    return Object.assign({}, ...(await Promise.all(parts)));
  }
}
