import { useId } from "react";
import { swatchLabel, swatchParts, type Look } from "@/lib/swatch";

export interface Picture { look: Look; photo: { thumb: string; card: string; full?: string; credit: string | null } | null }

/** The marks a colorway's marking is drawn with, over the lure's body. */
function Marking({ kind, ink }: { kind: string; ink: string }) {
  const stroke = { stroke: ink, strokeWidth: 2.5, strokeLinecap: "round" as const, fill: "none" };
  if (kind === "ladder") return <>{[17, 23, 29, 35].map((y) => <line key={y} x1="19" x2="29" y1={y} y2={y} {...stroke} />)}</>;
  if (kind === "lightning") return <polyline points="27,10 20,22 28,24 21,38" {...stroke} strokeLinejoin="round" />;
  if (kind === "stripe") return <line x1="24" x2="24" y1="10" y2="38" {...stroke} />;
  if (kind === "head") return <circle cx="24" cy="12" r="4" fill={ink} />;
  // Spatter, dots and scale: a scatter of marks.
  return <>{[[21, 14], [27, 19], [22, 25], [27, 31], [23, 36]].map(([cx, cy]) => <circle key={cy} cx={cx} cy={cy} r={kind === "scale" ? 2.4 : 1.8} fill={ink} />)}</>;
}

/**
 * A lure's picture: its photo where one may be shown, otherwise a swatch drawn from its
 * colorway record. Every lure shows something. The swatch is labeled as drawn, so it is never
 * taken for a photo, and it sits on a bordered tile so a white or black lure stays visible.
 */
export function LurePicture({ picture, size = 48, large = false }: { picture: Picture; size?: number; large?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const tile = "shrink-0 overflow-hidden rounded-md border border-border-strong bg-surface-3";
  if (picture.photo) {
    // The photo's subject is named in the text beside it, so the image itself is decoration to a screen reader.
    // Fitted whole on a light tile: a maker's photo often holds two views of the lure, and a crop cut them in half.
    return <img src={large ? picture.photo.card : picture.photo.thumb} alt="" width={size} height={size} loading="lazy" className="lure-photo shrink-0 overflow-hidden rounded-md border border-border-strong" style={{ width: size, height: size }} />;
  }
  const p = swatchParts(picture.look);
  const clip = `lure-${id}`;
  return (
    <svg role="img" aria-label={swatchLabel(picture.look)} viewBox="0 0 48 48" width={size} height={size} className={tile}>
      {/* Glow and UV are a ring around the lure. The badge beside it says the same in words. */}
      {p.ringColor ? <ellipse cx="24" cy="24" rx="12" ry="19" fill="none" stroke={p.ringColor} strokeWidth="2" strokeDasharray={p.ring === "uv" ? "2 3" : undefined} /> : null}
      <clipPath id={clip}><ellipse cx="24" cy="24" rx="8" ry="15" /></clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect x="14" y="7" width="20" height="34" fill={p.body} />
        {/* The back is the far side of the lure: drawn as one long edge. */}
        {p.back ? <rect x="14" y="7" width="7" height="34" fill={p.back} /> : null}
        {p.marking ? <Marking kind={p.marking} ink={p.ink} /> : null}
      </g>
      <ellipse cx="24" cy="24" rx="8" ry="15" fill="none" stroke="var(--border-strong)" strokeWidth="1" />
      {/* A color nobody has confirmed is drawn gray with a question mark, not guessed. */}
      {p.known ? null : <text x="24" y="29" textAnchor="middle" fontSize="14" fill="var(--ink)">?</text>}
    </svg>
  );
}
