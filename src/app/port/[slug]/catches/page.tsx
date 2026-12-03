import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppBar } from "@/components/app-bar";
import { CatchesView } from "@/components/catches/catches-view";
import { portBySlug } from "@/server/ports";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const port = await portBySlug((await params).slug);
  return { title: port ? `Catches at ${port.name}` : "Catches" };
}

// Catch reports (docs/PORT-MAP-REPORTS.md, 5): what anglers who share caught at a port this week.
export default async function PortCatchesPage({ params }: { params: Promise<{ slug: string }> }) {
  const port = await portBySlug((await params).slug);
  if (!port) notFound();
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar logo title="Waypoint" link={{ href: "/log", label: "Log", icon: NotebookPen }} />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col p-4">
        <CatchesView port={port} />
      </main>
    </div>
  );
}
