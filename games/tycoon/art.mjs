export const colors = ["#e14a35", "#2779ce", "#e29a11", "#9053bb"];
export const districts = ["#368466", "#c4583f", "#487dad", "#299897", "#8b66ad", "#bf852d"];
const paths = {
  book: "M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21",
  map: "M3 6L9 3L15 6L21 3V18L15 21L9 18L3 21ZM9 3V18M15 6V21",
  sound: "M11 4L6 9H2V15H6L11 20ZM15 9Q18 12 15 15M18 5Q25 12 18 19",
  mute: "M11 4L6 9H2V15H6L11 20ZM16 9L22 15M22 9L16 15",
  out: "M11 5H4V20H11M8 12H22M17 7L22 12L17 17",
  zoom: "M10 3A7 7 0 1 0 10 17A7 7 0 1 0 10 3M15 15L22 22M7 10H13M10 7V13",
  flag: "M5 22V3Q9 1 13 4T21 4V15Q17 17 13 14T5 14",
  arrow: "M3 12H21M14 5L21 12L14 19",
  back: "M21 12H3M10 5L3 12L10 19",
  time: "M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3M12 7V12L16 14",
  money: "M12 2A10 10 0 1 0 12 22A10 10 0 1 0 12 2M8 7L12 12L16 7M8 12H16M8 15H16M12 12V18",
  bank: "M2 9L12 3L22 9ZM3 21H21M4 18H20M6 12V16M10 12V16M14 12V16M18 12V16",
  die: "M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3M8 8H8.2M16 8H16.2M8 16H8.2M16 16H16.2M12 12H12.2",
};
export const icon = (k) =>
  '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[k] + '"/></svg>';
const svg = (body) => '<svg viewBox="0 0 48 42" aria-hidden="true">' + body + "</svg>";
export const seal = svg(
  '<path fill="#f9ce78" d="M2 14L24 2L46 14V17H2ZM4 33H44V36H4ZM1 37H47V40H1ZM7 19H13V31H7ZM17 19H22V31H17ZM26 19H31V31H26ZM35 19H41V31H35Z"/><circle cx="24" cy="11" r="3" fill="#16453c"/>',
);
export function car(i) {
  return svg(
    '<ellipse cx="24" cy="34" rx="22" ry="5" fill="#132e3280"/><g stroke="#18363a" stroke-width="2" stroke-linejoin="round"><path d="M3 31V20Q4 17 10 16L15 9Q19 6 32 8L39 17Q45 18 46 24V31Z" fill="' +
      colors[i] +
      '"/><path d="M14 17L18 10H23V17ZM26 10H31L36 17H26Z" fill="#c8f2ec"/><path d="M3 28H46V31H3Z" fill="#ffedc5"/><circle cx="12" cy="31" r="6" fill="#25383d"/><circle cx="37" cy="31" r="6" fill="#25383d"/></g><path d="M5 20H36" stroke="#fff" opacity=".55" stroke-width="2"/><path d="M40 22H45V26H40Z" fill="#fff4af"/><g fill="#fdf2cd"><circle cx="12" cy="31" r="2.6"/><circle cx="37" cy="31" r="2.6"/></g>',
  );
}
export function house(color, level = 0, grey = false) {
  const y = level > 1 ? 26 - level * 5 : 17;
  const body = grey ? "#495166" : "#fff4cf",
    win = grey ? "#ffda83" : "#417476";
  let windows = "";
  for (let j = y + 3; j < 34; j += 7)
    windows += '<path fill="' + win + '" d="M14 ' + j + 'h4v4h-4z m7 0h4v4h-4z m7 0h4v4h-4z"/>';
  return svg(
    '<path d="M4 35L12 30L45 33L38 39H6Z" fill="#23392d33"/><g stroke="#263e3c" stroke-width="1.5" stroke-linejoin="round"><path fill="' +
      body +
      '" d="M10 35V' +
      y +
      'H38V35Z"/><path fill="#283c4350" d="M33 35V' +
      y +
      'H38V35Z"/><path fill="' +
      color +
      '" d="M5 ' +
      (y + 1) +
      "L12 " +
      (y - 6) +
      "H35L43 " +
      (y + 1) +
      'Z"/></g>' +
      windows +
      '<path fill="#335050" d="M20 28H26V36H20Z"/>' +
      (level
        ? '<path d="M8 23V3" stroke="#243733" stroke-width="2"/><path fill="' +
          color +
          '" d="M8 2L22 6L8 10Z"/>'
        : ""),
  );
}
const symbols = {
  start: '<path fill="#ffdf91" d="M5 20L24 2L43 20H32V37H16V20Z"/>',
  rail: '<rect x="10" y="3" width="28" height="30" rx="8" fill="#fff"/><rect x="14" y="8" width="20" height="11" rx="3" fill="#33617e"/><path stroke="#32627c" stroke-width="4" d="M14 26H19M29 26H34"/><path stroke="#fff" stroke-width="3" d="M11 40L17 32M37 40L31 32M14 37H34"/>',
  air: '<path fill="#fff" d="M4 20L18 15L21 1Q24 -2 27 1L30 15L44 20V25L28 23L27 32L33 37V40L24 38L15 40V37L21 32L20 23L4 25Z" transform="rotate(38 24 21)"/>',
  road: '<path fill="#fff" d="M4 39L16 3H22L12 39ZM44 39L32 3H26L36 39ZM22 37L23 24H25L26 37ZM23 18V9H25V18Z"/>',
  jail: '<path stroke="#fff1ce" stroke-width="5" d="M14 21V14A10 10 0 0 1 34 14V21" fill="none"/><rect x="7" y="17" width="34" height="21" rx="4" fill="#fff1ce"/><path stroke="#434054" stroke-width="5" d="M24 23V32"/>',
  income:
    '<circle cx="24" cy="21" r="18" fill="#ffdc6a" stroke="#aa661d" stroke-width="3"/><path d="M16 11L24 21L32 11M15 21H33M15 26H33M24 21V33" fill="none" stroke="#9a5518" stroke-width="3"/>',
  good: '<path fill="#fff8d8" d="M24 1L30 14L45 16L34 26L37 40L24 33L11 40L14 26L3 16L18 14Z"/>',
  fate: '<path fill="none" stroke="#fff1d9" stroke-width="7" stroke-linecap="round" d="M14 12Q14 4 24 4C37 4 37 16 29 19Q24 21 24 26M24 36V36.5"/>',
};
export const special = (k) => svg(symbols[k]);
export function die(n) {
  const marks = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]][n - 1];
  return (
    '<span class="die" aria-label="' +
    n +
    ' 点">' +
    marks
      .map((i) => '<b style="grid-area:' + (1 + Math.floor(i / 3)) + "/" + (1 + (i % 3)) + '"></b>')
      .join("") +
    "</span>"
  );
}
