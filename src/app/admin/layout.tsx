import type { Metadata } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@/styles/meridian.css";
import "@/styles/admin.css";

export const metadata: Metadata = { title: "Admin · Conditions recommender", robots: { index: false, follow: false } };

// The owner's screens. They are built on Meridian, not Waterline, and Meridian's tokens are scoped to the .mr wrapper the shell renders.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
