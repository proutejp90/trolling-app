/**
 * The fish the setup is for (docs/TROUT-RULES.md). The phone pre-picks one by month: brown trout from
 * November to April, lake trout in May, Chinook from June to October. The angler can change it.
 */
export type Target = "chinook" | "brown_trout" | "lake_trout";

export const TARGETS: readonly { value: Target; label: string }[] = [
  { value: "chinook", label: "Chinook" }, { value: "brown_trout", label: "Brown trout" }, { value: "lake_trout", label: "Lake trout" },
];

/** The target picked for a date (YYYY-MM-DD) until the angler picks one. */
export function defaultTarget(date: string): Target {
  const month = Number(date.slice(5, 7));
  if (month === 5) return "lake_trout";
  if (month >= 6 && month <= 10) return "chinook";
  return "brown_trout";
}
