import { notFound } from "next/navigation";
import { ComponentGallery } from "./gallery";

export const metadata = { title: "Waterline components" };

// Every Waterline component in the states its README lists. Development builds only, and linked from nowhere.
export default function DevComponents() {
  if (process.env.NODE_ENV === "production") notFound();
  return <ComponentGallery />;
}
