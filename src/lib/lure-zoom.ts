import type { Picture } from "@/components/ui/lure-picture";
import type { ZoomItem } from "@/components/ui/lure-zoom";
import { typeName } from "./reasons";
import { lureKey } from "./prices";

type Setup = { rank: number; lure_id?: string | null; finish_id: string; finish_name: string; lure_name: string; lure_type: string; body_style?: string | null };
type Trait = Picture & { glow: boolean; uv: boolean; house_brand: boolean };

/**
 * The spread as the lure picture sheet steps through it (docs/LURE-SHEET.md): one item per setup that has a
 * picture, in the spread's order, with the same name, lure line, finish chips and label the rows show.
 */
export function zoomSpread(setups: readonly Setup[], traits: Record<string, Trait | undefined>): ZoomItem[] {
  return setups.flatMap((s, i) => {
    const t = traits[s.finish_id];
    if (!t) return [];
    const type = typeName(s.lure_type, s.body_style);
    return [{
      picture: t, name: s.finish_name, lure: `${s.lure_name} · ${type}`,
      kicker: `${type}${i === 0 ? " · top pick" : ""}`, priceKey: lureKey(s.finish_id, s.lure_id),
      marks: [t.glow ? "Glow" : null, t.uv ? "UV" : null, t.house_brand ? "House brand" : null].filter((m): m is string => Boolean(m)),
    }];
  });
}
