import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { AppBar } from "@/components/app-bar";
import { BOT_NAME, BOT_ROBOTS_RULE, BOT_SECTIONS, BOT_USER_AGENT } from "@/lib/bot-page";
import { contactEmail } from "@/lib/privacy";

export const metadata: Metadata = { title: BOT_NAME };

/** The page the price robot's User-Agent points to, for a shop owner who finds it in their logs. The words live in src/lib/bot-page.ts. */
export default function BotPage() {
  const contact = contactEmail();
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar link={{ href: "/", label: "Setups", icon: ArrowLeft }} />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 p-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-1">{BOT_NAME}</h1>
          <p className="text-small text-ink-2">It announces itself as</p>
          <pre className="whitespace-pre-wrap break-all rounded-md bg-surface-2 p-3 text-small text-ink"><code>{BOT_USER_AGENT}</code></pre>
        </div>
        {BOT_SECTIONS.map((s) => (
          <section key={s.heading} className="flex flex-col gap-1">
            <h2 className="text-body font-semibold text-ink">{s.heading}</h2>
            {s.body.map((b) => <p key={b} className="text-body text-ink">{b}</p>)}
            {s.heading === "How to stop it" ? <pre className="overflow-x-auto rounded-md bg-surface-2 p-3 text-small text-ink"><code>{BOT_ROBOTS_RULE}</code></pre> : null}
          </section>
        ))}
        <section className="flex flex-col gap-1">
          <h2 className="text-body font-semibold text-ink">Questions</h2>
          {contact
            ? <p className="text-body text-ink">Write to <a href={`mailto:${contact}`} className="text-lume-text underline underline-offset-2">{contact}</a>.</p>
            : <p className="text-body text-ink">A contact email will be added here. Until then, the robots.txt lines above are the way to turn it away.</p>}
        </section>
      </main>
    </div>
  );
}
