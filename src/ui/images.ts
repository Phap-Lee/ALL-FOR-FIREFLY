/**
 * images.ts — picture URLs for characters, light cones, relic/planar sets, Elements and Paths.
 *
 * The pictures are not stored in this repo. They are loaded straight from
 * nanoka.cc's image server (the same files as the examples lee sent), so a new
 * or unreleased character gets its picture as soon as nanoka has it. The page
 * needs internet for the pictures; without it, <Thumb> shows the first letter
 * instead (see components/Badges.tsx).
 *
 * Which picture goes with which item comes from the game id, which every kit
 * already has in its nanoka link in `meta.sources`:
 *   character  https://hsr.nanoka.cc/character/1002           → 1002
 *   light cone https://static.nanoka.cc/hsr/4.7/en/lightcone/24001.json → 24001
 *   relic set  https://static.nanoka.cc/hsr/4.7/relicset.json#102     → set 102
 * Relic sets then need one more step: their picture id is not the set id
 * (set 102 Musketeer → picture 71001), so SET_ICON below lists them, copied
 * from the "icon" field of nanoka's relicset.json.
 */

const ASSETS = "https://static.nanoka.cc/assets/hsr";

/** Half-body character art (the Dan Heng example, 376×512). */
export const characterArt = (gameId: number) => `${ASSETS}/avatarshopicon/${gameId}.webp`;
/** Light cone card art (the Cruising in the Stellar Sea example). */
export const lightConeArt = (gameId: number) => `${ASSETS}/lightconemediumicon/${gameId}.webp`;
/** Relic / planar set picture (the Musketeer of Wild Wheat example). */
export const setArt = (iconId: number) => `${ASSETS}/itemfigures/${iconId}.webp`;
/** Small coloured Element icon. Files use the game's internal names, which match the display name except Lightning. */
const ELEMENT_FILE: Record<string, string> = { Lightning: "thunder" };
export const elementIcon = (element: string) =>
  `${ASSETS}/element/${ELEMENT_FILE[element] ?? element.toLowerCase()}.webp`;

/** Path icons use the game's internal Path names. They are white, so CSS darkens them on light backgrounds. */
const PATH_FILE: Record<string, string> = {
  Destruction: "warrior",
  "The Hunt": "rogue",
  Erudition: "mage",
  Harmony: "shaman",
  Nihility: "warlock",
  Preservation: "knight",
  Abundance: "priest",
  Remembrance: "memory",
  Elation: "elation",
  // Finality (5.0 beta): nanoka has no icon yet, so the Path shows its name only.
};
export const pathIcon = (path: string): string | undefined =>
  PATH_FILE[path] ? `${ASSETS}/pathicon/${PATH_FILE[path]}.webp` : undefined;

/** Relic set id → picture id (nanoka relicset.json "icon"). Add a line when a new set comes out. */
export const SET_ICON: Record<number, number> = {
  // Cavern relics
  101: 71000, 102: 71001, 103: 71002, 104: 71003, 105: 71004, 106: 71005, 107: 71006, 108: 71007,
  109: 71008, 110: 71009, 111: 71010, 112: 71011, 113: 71020, 114: 71021, 115: 71024, 116: 71025,
  117: 71028, 118: 71029, 119: 71032, 120: 71033, 121: 71038, 122: 71039, 123: 71040, 124: 71041,
  125: 71044, 126: 71045, 127: 71048, 128: 71049, 129: 71052, 130: 71053, 131: 71056, 132: 71057,
  133: 71060, 134: 71061, 135: 71064, 136: 71065,
  // Planar ornaments
  301: 71012, 302: 71013, 303: 71014, 304: 71015, 305: 71016, 306: 71017, 307: 71018, 308: 71019,
  309: 71022, 310: 71023, 311: 71026, 312: 71027, 313: 71030, 314: 71031, 315: 71034, 316: 71035,
  317: 71036, 318: 71037, 319: 71042, 320: 71043, 321: 71046, 322: 71047, 323: 71050, 324: 71051,
  325: 71054, 326: 71055, 327: 71058, 328: 71059, 329: 71062, 330: 71063,
  // 5.0 beta: nanoka still uses the pictures of 329 and 330 as placeholders for these two.
  331: 71062, 332: 71063,
};

/** Finds the game id in a kit's source links. `undefined` if none matches. */
function idFrom(sources: string[], pattern: RegExp): number | undefined {
  for (const s of sources) {
    const m = pattern.exec(s);
    if (m?.[1]) return Number(m[1]);
  }
  return undefined;
}

export const characterImage = (sources: string[]) => {
  const id = idFrom(sources, /nanoka\.cc\/character\/(\d+)/);
  return id === undefined ? undefined : characterArt(id);
};
export const lightConeImage = (sources: string[]) => {
  const id = idFrom(sources, /\/lightcone\/(\d+)\.json/);
  return id === undefined ? undefined : lightConeArt(id);
};
export const setImage = (sources: string[]) => {
  const id = idFrom(sources, /relicset\.json#(\d+)/);
  const icon = id === undefined ? undefined : SET_ICON[id];
  return icon === undefined ? undefined : setArt(icon);
};
