const drawings: Record<string, string> = {
  "Artificial intelligence": '<rect x="38" y="15" width="84" height="66" rx="14" fill="#83c8c3"/><rect x="51" y="30" width="58" height="29" rx="8"/><path d="M80 15V6M63 69h34M29 32v31m102-31v31" stroke-width="6"/><circle cx="68" cy="44" r="6" fill="#fff"/><circle cx="92" cy="44" r="6" fill="#fff"/>',
  Democracy: '<path d="M23 39h114v46H23z" fill="#386594"/><path d="M23 39l16-17h84l14 17z" fill="#afd1d7"/><path d="M55 31h50" stroke-width="6"/><path d="M59 31L53 8l44-6 5 29" fill="#fffdf7"/><path d="M65 16l10 9L90 9" fill="none" stroke="#c33d2e" stroke-width="5"/><path d="M55 60h50" stroke="white" stroke-width="6"/>',
  Aristotle: '<path fill="#d0af7f" d="M34 88l30-21 3-14q-27-36 11-44 33-4 31 22l7 10-8 5-4 21-14 4 18 17z"/><path fill="#faf2db" d="M58 44Q37 23 59 13 72-5 92 7q22 0 16 19L87 22l-13 21-6-9-3 13zM78 45l27 3 5 13-11 16-24-10z"/><circle cx="96" cy="33" r="2"/>',
  "Formula One":
    '<path fill="#df392d" d="M8 61l52-10 21-22h23l16 17 27-4 4 24H8z"/><path d="M15 51v17M130 42V22h22v5h-22M62 50l30-7 25 5M49 58l53-3"/><path fill="#182127" d="M68 44q0-21 16-8v8z"/><circle cx="40" cy="62" r="16"/><circle cx="126" cy="60" r="20"/><g stroke="#fff1d9" fill="#777"><circle cx="40" cy="62" r="7"/><circle cx="126" cy="60" r="9"/></g>',
  Coffee:
    '<ellipse cx="79" cy="77" rx="65" ry="9" fill="#cca376"/><path d="M119 38q38-6 17 18l-24 9" fill="none" stroke-width="8"/><path fill="#fff4dc" d="M30 33q4 48 46 44t46-44z"/><ellipse cx="76" cy="33" rx="46" ry="11" fill="#773d29"/><path d="M68 21q-12-8 0-17m19 16q12-7 1-17M39 48q14 21 34 21" fill="none"/>',
  Penguin:
    '<path d="M42 80Q20 61 49 43Q50 4 76 5q21 0 25 17l22 8-21 6q31 59-60 44"/><ellipse fill="#fff9e7" cx="81" cy="57" rx="21" ry="25"/><circle cx="83" cy="19" r="4" fill="white"/><path stroke="#e69733" stroke-width="7" d="M54 85h19m12 0h20"/>',
  Volcano:
    '<path fill="#675f53" d="M5 82l50-52 43-2 57 54z"/><path fill="#ea432a" d="M55 30l-25 30 34-17 12 19 11-22 33 10-22-22z"/><path d="M69 26Q36 9 69 5t18 22M41 22l-14-9m81 8 16-13"/>',
  Chocolate:
    '<g transform="rotate(-18 80 45)" fill="#985435"><rect x="21" y="18" width="118" height="58"/>' +
    Array.from(
      { length: 8 },
      (_, i) =>
        '<rect width="22" height="20" x="' +
        (27 + (i % 4) * 28) +
        '" y="' +
        (23 + Math.floor(i / 4) * 26) +
        '"/>',
    ).join("") +
    "</g>",
  "Ice cream":
    '<path fill="#e6ac61" d="M51 38h59L79 89z"/><path fill="#93bda3" d="M44 40Q47-7 80 5q32-4 36 36l-12 7-13-7-14 6-13-6-10 5z"/><path d="M68 55l14 19m9-20L78 66M66 20l6 4m21 4 6-5"/>',
  Chess:
    '<path d="M48 81l5-13q26-11 24-35L53 48 42 35 73 7l5 7 9-9q38 23 19 61l10 15z"/><path stroke="white" d="M70 24h5m-19 46h48"/>',
  Banana:
    '<path fill="#f2c441" d="M15 25Q94 99 134 6l8 3Q121 126 15 25Z"/><path fill="none" d="M29 39q67 62 109-21"/>',
  Pizza:
    '<path fill="#f4bd5b" d="M28 19q50-27 104 0L75 86z"/><path fill="none" stroke-width="9" d="M28 19q50-27 104 0"/><g fill="#ce3526"><circle cx="62" cy="31" r="10"/><circle cx="99" cy="28" r="9"/><circle cx="78" cy="58" r="9"/></g>',
  Brazil:
    '<path fill="#33775b" d="M18 8h124v74H18z"/><path fill="#f6c95d" d="M29 45l51-29 51 29-51 29z"/><circle cx="80" cy="45" r="17" fill="#204676"/>',
};
export function Art({ name }: { name: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 160 94"
      fill="#172127"
      stroke="#172127"
      strokeWidth="3"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{
        __html:
          drawings[name] ??
          '<circle cx="75" cy="39" r="31" fill="none" stroke-width="7"/><path stroke-width="12" d="M99 61l28 26"/><path fill="none" d="M45 39h60M75 8q-34 31 0 62 34-30 0-62"/>',
      }}
    />
  );
}
