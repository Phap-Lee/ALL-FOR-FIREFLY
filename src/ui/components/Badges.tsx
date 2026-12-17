/**
 * Small visual pieces shared by the pickers and the team slots:
 *   <Thumb>      picture on a rarity-coloured card (falls back to the first letter offline)
 *   <Stars>      "★★★★★" in the rarity colour
 *   <ElementTag> Element icon + name in the Element colour
 *   <PathTag>    Path icon + name
 *
 * Colours come from ../theme.ts, picture URLs from ../images.ts.
 */
import { useState, type CSSProperties } from "react";
import { elementIcon, pathIcon } from "../images";
import { elementColor, rarityColor } from "../theme";

export type ThumbShape = "portrait" | "cone" | "square";

/**
 * A picture on a rarity card.
 * - portrait: character half-body art, cropped to the face (object-position top).
 * - cone: light cone card, shown whole.
 * - square: relic/planar set picture, shown whole.
 */
export function Thumb({
  src,
  alt,
  shape,
  rarity,
  size = 36,
}: {
  src?: string;
  alt: string;
  shape: ThumbShape;
  rarity?: number;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const style: CSSProperties = {
    width: size,
    height: shape === "cone" ? Math.round(size * 1.17) : size,
    // Sets have no rarity in the catalog: they get a neutral card.
    background: rarity ? rarityColor(rarity).card : "var(--thumb-bg)",
  };
  // The name is always written next to the picture, so the picture itself is decorative (aria-hidden).
  return (
    <span className={`thumb thumb-${shape}`} style={style} aria-hidden>
      {src && !failed ? (
        <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span className="thumb-letter">{alt.charAt(0)}</span>
      )}
    </span>
  );
}

export function Stars({ rarity }: { rarity: number }) {
  return (
    <span className="stars" style={{ color: rarityColor(rarity).star }} title={`${rarity}-star`}>
      {"★".repeat(rarity)}
    </span>
  );
}

export function ElementTag({ element, iconOnly = false }: { element: string; iconOnly?: boolean }) {
  const c = elementColor(element);
  // The two colours go in as CSS variables; styles.css picks `text` on light backgrounds and `main` on dark.
  const style = { "--el-main": c.main, "--el-text": c.text } as CSSProperties;
  return (
    <span className="el-tag" style={style} title={element}>
      <img className={`el-icon el-${element.toLowerCase()}`} src={elementIcon(element)} alt="" onError={(e) => (e.currentTarget.style.display = "none")} />
      {!iconOnly && <span className="el-name">{element}</span>}
    </span>
  );
}

export function PathTag({ path, iconOnly = false }: { path: string; iconOnly?: boolean }) {
  const src = pathIcon(path);
  return (
    <span className="path-tag" title={path}>
      {src && <img className="path-icon" src={src} alt="" onError={(e) => (e.currentTarget.style.display = "none")} />}
      {!iconOnly && <span>{path}</span>}
    </span>
  );
}
