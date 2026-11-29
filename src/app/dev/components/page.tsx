import { notFound } from "next/navigation";
import { galleryAllowed } from "@/lib/dev-gallery";
import { ComponentGallery } from "./gallery";

export const metadata = { title: "Waterline components" };
// Decided when the page is asked for, not when the app is built, so one build serves the browser tests and the live site.
export const dynamic = "force-dynamic";

// Every Waterline component in the states its README lists, and every chart piece. Linked from nowhere.
export default function DevComponents() {
  if (!galleryAllowed(process.env)) notFound();
  return <ComponentGallery />;
}
