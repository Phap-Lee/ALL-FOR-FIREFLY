/**
 * theme.ts — the colours for Elements and rarity, in one place so they are easy to tweak.
 *
 * Element colours follow the in-game ones. Each has a `text` shade that stays
 * readable on a white background (the bright Imaginary yellow is not), and a
 * `main` shade used for icons, dots and chip borders.
 */
export const ELEMENT_COLOR: Record<string, { main: string; text: string }> = {
  Physical: { main: "#a9a9a9", text: "#707070" },
  Fire: { main: "#f0533b", text: "#d23a22" },
  Ice: { main: "#47c7fd", text: "#1592c9" },
  Lightning: { main: "#c75cff", text: "#a33fe0" },
  Wind: { main: "#3fd29a", text: "#14996a" },
  Quantum: { main: "#7a6cf4", text: "#5a4ce0" },
  Imaginary: { main: "#f4d258", text: "#b38f0b" },
};
export const elementColor = (element: string) => ELEMENT_COLOR[element] ?? { main: "#999999", text: "#777777" };

/** Star colour per rarity, and the card background behind pictures (like the in-game item cards). */
export const RARITY_COLOR: Record<number, { star: string; card: string }> = {
  5: { star: "#e0a030", card: "linear-gradient(160deg, #a86b2d 0%, #d9a24f 55%, #f0c878 100%)" },
  4: { star: "#a46ee0", card: "linear-gradient(160deg, #5b3f9a 0%, #8f6bd1 55%, #b89cf0 100%)" },
  3: { star: "#4f8fe0", card: "linear-gradient(160deg, #2f4f8a 0%, #4f7fc4 55%, #82aee8 100%)" },
};
export const rarityColor = (rarity: number | undefined) =>
  (rarity !== undefined ? RARITY_COLOR[rarity] : undefined) ?? { star: "#999999", card: "linear-gradient(160deg, #555, #888)" };
