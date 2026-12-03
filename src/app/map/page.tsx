import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppBar } from "@/components/app-bar";
import { LakeView } from "@/components/lake/lake-view";

export const metadata: Metadata = { title: "Lake map" };

// The lake map and its list (docs/PORT-MAP-REPORTS.md, 3).
export default function MapPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar logo title="Waypoint" link={{ href: "/log", label: "Log", icon: NotebookPen }} />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col p-4">
        <Suspense fallback={<p className="text-ink-2">Loading…</p>}><LakeView /></Suspense>
      </main>
    </div>
  );
}
