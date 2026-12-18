import type { Metadata } from "next";
import { AddFish } from "@/components/board/add-fish";

export const metadata: Metadata = { title: "Add your fish" };
export const dynamic = "force-dynamic";

/** Add your fish: a full screen of its own, without the app bar, so the steps and the one button fill it. */
export default async function AddFishPage({ searchParams }: { searchParams: Promise<{ pass?: string }> }) {
  const { pass } = await searchParams;
  return <main className="mx-auto w-full max-w-md"><AddFish passId={pass ?? ""} /></main>;
}
