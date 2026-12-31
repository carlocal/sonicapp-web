/**
 * Illustrazioni dei generi (disegnate per Sonika, stile manifesto anni '70): uno strumento per
 * famiglia di generi, scelto dal nome del genere MusicBrainz.
 */
const C = "#fbf1dc"; // crema
const D = "#1a120c"; // inchiostro

const ART = {
  sax: `
    <path d="M64 15 C60 20 58 25 58 31 L58 63 C58 78 50 87 39 87 C28 87 22 79 22 70" fill="none" stroke="${C}" stroke-width="11" stroke-linecap="round"/>
    <path d="M55 9 L66 16" stroke="${C}" stroke-width="5" stroke-linecap="round"/>
    <path d="M50 7 L57 4" stroke="${C}" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="21" cy="66" rx="13" ry="6" fill="${C}"/><ellipse cx="21" cy="66" rx="8" ry="3" fill="${D}"/>
    <g fill="${D}"><circle cx="58" cy="37" r="3"/><circle cx="58" cy="47" r="3"/><circle cx="58" cy="57" r="3"/><circle cx="54" cy="70" r="3"/></g>`,
  guitar: `
    <g transform="rotate(32 50 50)">
      <rect x="46" y="6" width="8" height="42" rx="2" fill="${C}"/>
      <rect x="42.5" y="0" width="15" height="11" rx="3" fill="${C}"/>
      <g fill="${D}"><circle cx="45.5" cy="3.5" r="1.3"/><circle cx="54.5" cy="3.5" r="1.3"/><circle cx="45.5" cy="8" r="1.3"/><circle cx="54.5" cy="8" r="1.3"/></g>
      <path d="M50 44 C38 44 34 52 37 58 C30 60 26 68 28 78 C31 92 44 97 50 97 C56 97 69 92 72 78 C74 68 70 60 63 58 C66 52 62 44 50 44 Z" fill="${C}"/>
      <circle cx="50" cy="65" r="7" fill="${D}"/>
      <rect x="41" y="81" width="18" height="4" rx="1" fill="${D}"/>
      <g stroke="${D}" stroke-width=".8"><path d="M48 10 V82"/><path d="M50 10 V82"/><path d="M52 10 V82"/></g>
    </g>`,
  violin: `
    <g transform="rotate(-24 50 50)">
      <path d="M50 38 C37 38 35 48 39 54 C34 56 34 61 39 63 C32 71 36 93 50 93 C64 93 68 71 61 63 C66 61 66 56 61 54 C65 48 63 38 50 38 Z" fill="${C}"/>
      <rect x="47.5" y="10" width="5" height="30" rx="2" fill="${C}"/>
      <circle cx="50" cy="8" r="5" fill="${C}"/><circle cx="50" cy="8" r="2" fill="${D}"/>
      <path d="M44 60 C41 64 46 68 43 72" fill="none" stroke="${D}" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M56 60 C59 64 54 68 57 72" fill="none" stroke="${D}" stroke-width="1.8" stroke-linecap="round"/>
      <rect x="44" y="76" width="12" height="3" rx="1" fill="${D}"/>
    </g>
    <path d="M12 86 L88 20" stroke="${C}" stroke-width="3" stroke-linecap="round"/>
    <path d="M16 89 L90 24" stroke="${C}" stroke-width="1.2" opacity=".7"/>`,
  mic: `
    <rect x="35" y="6" width="30" height="44" rx="15" fill="${C}"/>
    <g stroke="${D}" stroke-width="2.2"><path d="M38 17 H62"/><path d="M36 24 H64"/><path d="M36 31 H64"/><path d="M36 38 H64"/><path d="M38 45 H62"/></g>
    <path d="M27 32 C27 52 37 61 50 61 C63 61 73 52 73 32" fill="none" stroke="${C}" stroke-width="5" stroke-linecap="round"/>
    <path d="M50 61 V84" stroke="${C}" stroke-width="5"/>
    <rect x="33" y="84" width="34" height="8" rx="3" fill="${C}"/>`,
  synth: `
    <path d="M10 26 C18 8 26 8 34 26 S50 44 58 26 S74 8 82 26 S94 36 94 30" fill="none" stroke="${C}" stroke-width="4" stroke-linecap="round"/>
    <rect x="6" y="44" width="88" height="44" rx="5" fill="${C}"/>
    <g fill="${D}"><circle cx="16" cy="53" r="3.5"/><circle cx="28" cy="53" r="3.5"/><circle cx="40" cy="53" r="3.5"/><rect x="54" y="50" width="34" height="6" rx="2"/></g>
    <rect x="10" y="62" width="80" height="22" fill="${D}"/>
    <g fill="${C}"><rect x="11" y="63" width="9" height="20"/><rect x="21" y="63" width="9" height="20"/><rect x="31" y="63" width="9" height="20"/><rect x="41" y="63" width="9" height="20"/><rect x="51" y="63" width="9" height="20"/><rect x="61" y="63" width="9" height="20"/><rect x="71" y="63" width="9" height="20"/><rect x="81" y="63" width="8" height="20"/></g>
    <g fill="${D}"><rect x="17" y="63" width="6" height="12"/><rect x="27" y="63" width="6" height="12"/><rect x="47" y="63" width="6" height="12"/><rect x="57" y="63" width="6" height="12"/><rect x="67" y="63" width="6" height="12"/></g>`,
  drum: `
    <path d="M28 44 L64 6" stroke="${C}" stroke-width="4" stroke-linecap="round"/><circle cx="64" cy="6" r="4" fill="${C}"/>
    <path d="M72 44 L36 6" stroke="${C}" stroke-width="4" stroke-linecap="round"/><circle cx="36" cy="6" r="4" fill="${C}"/>
    <path d="M14 54 V80 C14 92 86 92 86 80 V54 Z" fill="${C}"/>
    <path d="M16 62 L28 82 L40 64 L52 84 L64 64 L76 82 L84 66" fill="none" stroke="${D}" stroke-width="2.5" stroke-linejoin="round"/>
    <ellipse cx="50" cy="54" rx="36" ry="11" fill="${C}"/><ellipse cx="50" cy="54" rx="31" ry="8" fill="none" stroke="${D}" stroke-width="2"/>`,
  vinyl: `
    <circle cx="50" cy="52" r="40" fill="${D}" stroke="${C}" stroke-width="3"/>
    <g fill="none" stroke="${C}" stroke-opacity=".35" stroke-width="1.2"><circle cx="50" cy="52" r="33"/><circle cx="50" cy="52" r="27"/><circle cx="50" cy="52" r="21"/></g>
    <circle cx="50" cy="52" r="13" fill="${C}"/><circle cx="50" cy="52" r="2.5" fill="${D}"/>
    <path d="M76 10 V30 M76 10 L88 6 V24" fill="none" stroke="${C}" stroke-width="3" stroke-linecap="round"/><circle cx="73" cy="30" r="4" fill="${C}"/><circle cx="85" cy="25" r="4" fill="${C}"/>`,
};

const FAMILIES = [
  ["sax", /jazz|swing|bebop|big band|bossa|bop|dixieland|ragtime|lounge|exotica/],
  ["violin", /classical|baroque|opera|romantic|chamber|symphon|orchestr|minimal|renaissance|medieval|choral|contemporary classical|lirica/],
  ["synth", /electro|house|techno|ambient|synth|wave|disco|trance|drum and bass|trip hop|lo-fi|chill|edm|idm|dance|dub|garage|breakbeat|downtempo|vaporwave|industrial/],
  ["drum", /funk|latin|salsa|afro|reggae|ska|samba|cumbia|percussion|mambo|merengue|bachata|calypso|world|tropical/],
  ["guitar", /rock|blues|metal|punk|grunge|britpop|indie|folk|country|flamenco|surf|bluegrass|americana|emo|shoegaze|garage/],
  ["mic", /pop|soul|hip hop|rap|r&b|gospel|canzone|singer|cantaut|motown|k-pop|trap|vocal|crooner|chanson|neomelodic/],
];

/** Nome dell'illustrazione per un genere MusicBrainz. */
export function genreArtKind(name) {
  const n = String(name || "").toLowerCase();
  for (const [kind, rx] of FAMILIES) if (rx.test(n)) return kind;
  return "vinyl";
}

/** Illustrazione di un genere come elemento <svg>. */
export function genreArt(name, cls = "genre-art") {
  const wrap = document.createElement("i");
  wrap.className = cls;
  wrap.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">${ART[genreArtKind(name)]}</svg>`;
  return wrap;
}
