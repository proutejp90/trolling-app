import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppBar } from "@/components/app-bar";
import { ReportsView } from "@/components/reports/reports-view";

export const metadata: Metadata = { title: "Fishing reports" };

// The reports screen (docs/REPORTS-SCREEN.md): the digest, then every report from the last 21 days for a port and its neighbors.
export default function ReportsPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar title="Fishing reports" link={{ href: "/", label: "Setups", icon: ArrowLeft }} />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col p-4">
        <Suspense fallback={<p className="text-ink-2">Loading…</p>}><ReportsView /></Suspense>
      </main>
    </div>
  );
}
