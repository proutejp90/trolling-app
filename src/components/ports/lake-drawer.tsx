"use client";
/**
 * A lake's small shape, from the map's shorelines. Used by the lake rows at the top of Port and day
 * (docs/LAKE-DRAWER.md, revised). Decoration: the lake's name always sits beside it.
 */
import { useMemo } from "react";
import { thumbPath } from "@/lib/lake-drawer";
import { MICHIGAN_LAKE, shoreRings } from "@/lib/lake-geo";

export function LakeShape({ lake, size, current = false }: { lake: string; size: [number, number]; current?: boolean }) {
  const d = useMemo(() => thumbPath(shoreRings({ ...MICHIGAN_LAKE, id: lake }), size[0], size[1]), [lake, size]);
  if (!d) return null;
  return (
    <svg className={`ld-shape${current ? " ld-shape-on" : ""}`} width={size[0]} height={size[1]} viewBox={`0 0 ${size[0]} ${size[1]}`} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
