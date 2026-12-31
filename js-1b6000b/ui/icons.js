/**
 * Icone dell'app (SVG 24×24 disegnate per Sonika). "f:" = piena, altrimenti a tratto.
 */
const P = {
  play: "f:M8 5.6v12.8a1 1 0 0 0 1.53.85l10.1-6.4a1 1 0 0 0 0-1.7L9.53 4.75A1 1 0 0 0 8 5.6z",
  pause: "f:M7 5.2a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v13.6a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1zM13 5.2a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v13.6a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1z",
  next: "f:M5 6.3v11.4a.9.9 0 0 0 1.4.75l8.3-5.7a.9.9 0 0 0 0-1.5L6.4 5.55A.9.9 0 0 0 5 6.3zM17 5.6a1 1 0 0 1 2 0v12.8a1 1 0 0 1-2 0z",
  prev: "f:M19 6.3v11.4a.9.9 0 0 1-1.4.75l-8.3-5.7a.9.9 0 0 1 0-1.5l8.3-5.7A.9.9 0 0 1 19 6.3zM5 5.6a1 1 0 0 1 2 0v12.8a1 1 0 0 1-2 0z",
  shuffle: "M3 7h3.2c2 0 3.1 1 4.2 2.7l2.6 4.6C14.1 16 15.3 17 17.3 17H21M3 17h3.2c1.4 0 2.4-.5 3.3-1.5M14.4 8.5c.9-1 1.9-1.5 3-1.5H21M18.5 4.5 21 7l-2.5 2.5M18.5 14.5 21 17l-2.5 2.5",
  repeat: "M4 11.5V9.5a3 3 0 0 1 3-3h12.5M16.5 3.5l3 3-3 3M20 12.5v2a3 3 0 0 1-3 3H4.5M7.5 20.5l-3-3 3-3",
  heart: "M12 20.3s-7.6-4.6-9.3-9.4C1.5 7.5 3.8 4.4 7.2 4.4c2 0 3.7 1.1 4.8 2.8 1.1-1.7 2.8-2.8 4.8-2.8 3.4 0 5.7 3.1 4.5 6.5-1.7 4.8-9.3 9.4-9.3 9.4z",
  heartFill: "f:M12 20.3s-7.6-4.6-9.3-9.4C1.5 7.5 3.8 4.4 7.2 4.4c2 0 3.7 1.1 4.8 2.8 1.1-1.7 2.8-2.8 4.8-2.8 3.4 0 5.7 3.1 4.5 6.5-1.7 4.8-9.3 9.4-9.3 9.4z",
  home: "M4 10.6 12 4l8 6.6V19a1 1 0 0 1-1 1h-4.6v-5.6H9.6V20H5a1 1 0 0 1-1-1z",
  search: "M10.8 17.6a6.8 6.8 0 1 0 0-13.6 6.8 6.8 0 0 0 0 13.6zM16 16l4.5 4.5",
  library: "M5 4v16M9.8 4v16M14.4 4.6l5.2 15",
  podcast: "M12 13.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM8.2 14.8a5.3 5.3 0 1 1 7.6 0M5.5 17.5a9 9 0 1 1 13 0M12 13.2V21",
  more: "f:M12 6.6a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zM12 13.7a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zM12 20.8a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z",
  moreH: "f:M5.3 13.7a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zM12 13.7a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zM18.7 13.7a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z",
  plus: "M12 5v14M5 12h14",
  // Viste dei preferiti e dimensione del testo
  viewGrid: "M4.5 4.5h5v5h-5zM14.5 4.5h5v5h-5zM4.5 14.5h5v5h-5zM14.5 14.5h5v5h-5z",
  viewCards: "M7 10.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM17 10.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 14h7M13.5 14h7M4.5 17.5h5M14.5 17.5h5",
  viewList: "M6 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM6 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM6 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM10 6h10M10 12h10M10 18h10",
  viewChips: "M3.5 6.5a2.5 2.5 0 0 1 2.5-2.5h5a2.5 2.5 0 0 1 0 5H6a2.5 2.5 0 0 1-2.5-2.5zM15.5 4h2.5a2.5 2.5 0 0 1 0 5h-2.5a2.5 2.5 0 0 1 0-5zM3.5 13.5A2.5 2.5 0 0 1 6 11h2a2.5 2.5 0 0 1 0 5H6a2.5 2.5 0 0 1-2.5-2.5zM12.5 11H18a2.5 2.5 0 0 1 0 5h-5.5a2.5 2.5 0 0 1 0-5zM3.5 20.5A2.5 2.5 0 0 1 6 18h6",
  textSize: "M3 19l5-13 5 13M4.7 14.5h6.6M14 19l3.5-9 3.5 9M15.2 16h4.6",
  check: "m5 12.5 4.5 4.5L19 7.5",
  back: "m15 5-7 7 7 7",
  down: "m5 9 7 7 7-7",
  right: "m9 5 7 7-7 7",
  close: "M6 6l12 12M18 6 6 18",
  sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  lyrics: "M4 6h12M4 10.5h9M4 15h6M18.5 9v8.2M18.5 17.2a2.3 2.3 0 1 1-2.3-2.3 2.3 2.3 0 0 1 2.3 2.3zM18.5 9l2.5-1",
  video: "M5.5 6h8a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 3 15.5v-7A2.5 2.5 0 0 1 5.5 6zM16 10.5l5-3v9l-5-3",
  queue: "M4 6h16M4 11h16M4 16h8M16 14v6l5-3z",
  addList: "M4 6h12M4 11h12M4 16h7M17.5 13.5v7M14 17h7",
  user: "M12 12.4a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.2c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5",
  disc: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  radio: "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8.1 8.1a5.5 5.5 0 0 0 0 7.8M15.9 8.1a5.5 5.5 0 0 1 0 7.8M5.3 5.3a9.5 9.5 0 0 0 0 13.4M18.7 5.3a9.5 9.5 0 0 1 0 13.4",
  external: "M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4",
  trash: "M4 7h16M9.5 7V4.8h5V7M6.5 7l1 13h9l1-13",
  edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  download: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14",
  upload: "M12 15V4M7.5 8.5 12 4l4.5 4.5M5 20h14",
  clock: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2",
  note: "M9 18V6.2l11-2.2v12M6.5 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 18.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  fullscreen: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  back15: "M4.6 9.5A8 8 0 1 1 4 12.8M4 4.5v5h5",
  fwd30: "M19.4 9.5A8 8 0 1 0 20 12.8M20 4.5v5h-5",
  share: "M12 4v11M7.5 8.5 12 4l4.5 4.5M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5",
  bell: "M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0",
  bellOn: "f:M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0",
  info: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 11v5.5M12 7.6v.2",
  shield: "M12 3.5 5 6.3v5.4c0 4.3 2.9 7.6 7 8.8 4.1-1.2 7-4.5 7-8.8V6.3zM9 12l2.2 2.2L15.5 10",
  up: "m5 15 7-7 7 7",
};

const NS = "http://www.w3.org/2000/svg";

/**
 * Icona come elemento <svg>.
 * @param {keyof typeof P} name
 * @param {string} [cls]
 */
export function icon(name, cls = "") {
  const d = P[name] || P.note;
  const filled = d.startsWith("f:");
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "i" + (cls ? " " + cls : ""));
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", filled ? d.slice(2) : d);
  if (filled) {
    svg.setAttribute("fill", "currentColor");
  } else {
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
  }
  svg.appendChild(path);
  return svg;
}
