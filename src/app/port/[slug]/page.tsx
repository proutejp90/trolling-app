import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppBar } from "@/components/app-bar";
import { PortView } from "@/components/port/port-view";
import { portBySlug } from "@/server/ports";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const port = await portBySlug((await params).slug);
  return { title: port ? port.name : "Port" };
}

// The port page (docs/PORT-MAP-REPORTS.md, 2): Today and Stations; Reports is its own address.
export default async function PortPage({ params }: { params: Promise<{ slug: string }> }) {
  const port = await portBySlug((await params).slug);
  if (!port) notFound();
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar logo title="Waypoint" link={{ href: "/log", label: "Log", icon: NotebookPen }} />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col p-4">
        <PortView port={port} />
      </main>
    </div>
  );
}
