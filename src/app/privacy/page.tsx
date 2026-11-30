import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { AppBar } from "@/components/app-bar";
import { contactEmail, PRIVACY_DATE, PRIVACY_SECTIONS, PRIVACY_VERSION } from "@/lib/privacy";

export const metadata: Metadata = { title: "Privacy" };

/** The privacy page, in plain words (docs/ACCOUNTS-PRIVACY.md). The words live in src/lib/privacy.ts. */
export default function PrivacyPage() {
  const contact = contactEmail();
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar title="Privacy" link={{ href: "/", label: "Setups", icon: ArrowLeft }} />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 p-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-1">Privacy</h1>
          <p className="text-small text-ink-2" data-privacy-version={PRIVACY_VERSION}>Version {PRIVACY_VERSION} · {PRIVACY_DATE}</p>
        </div>
        {PRIVACY_SECTIONS.map((s) => (
          <section key={s.heading} className="flex flex-col gap-1">
            <h2 className="text-body font-semibold text-ink">{s.heading}</h2>
            {s.body.map((b) => <p key={b} className="text-body text-ink">{b}</p>)}
          </section>
        ))}
        <section className="flex flex-col gap-1">
          <h2 className="text-body font-semibold text-ink">Questions</h2>
          {contact
            ? <p className="text-body text-ink">Write to <a href={`mailto:${contact}`} className="text-lume-text underline underline-offset-2">{contact}</a>.</p>
            : <p className="text-body text-ink">Ask the person who invited you to the app. A contact email will be added here.</p>}
        </section>
      </main>
    </div>
  );
}
