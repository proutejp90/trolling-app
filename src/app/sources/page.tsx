import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { AppBar } from "@/components/app-bar";
import { DNR_CREDIT, DNR_STATEMENT, DNR_USES, OFFICIAL_LINK } from "@/lib/sources";

export const metadata: Metadata = { title: "Sources" };

/** Where Waypoint's data comes from, with the DNR's credit and statement (docs/CHARTER-MONTHS.md). */
export default function SourcesPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar link={{ href: "/", label: "Setups", icon: ArrowLeft }} />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 p-4">
        <h1 className="text-title-1">Sources</h1>
        <section className="flex flex-col gap-2" aria-labelledby="dnr" data-dnr-sources>
          <h2 id="dnr" className="text-body font-semibold text-ink">Michigan Department of Natural Resources</h2>
          <p className="text-body text-ink" data-dnr-credit>{DNR_CREDIT}</p>
          {DNR_USES.map((u) => (
            <p key={u.name} className="text-body text-ink"><span className="font-semibold">{u.name}.</span> {u.what}</p>
          ))}
          <div className="flex flex-col gap-2" data-dnr-statement>
            {DNR_STATEMENT.map((p) => <p key={p} className="text-small text-ink-2">{p}</p>)}
          </div>
          <p className="text-small"><a href={OFFICIAL_LINK.href} className="inline-flex h-touch items-center text-lume-text underline underline-offset-2" rel="noopener noreferrer">{OFFICIAL_LINK.label}</a></p>
        </section>
      </main>
    </div>
  );
}
