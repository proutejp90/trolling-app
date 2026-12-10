import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { AppBar } from "@/components/app-bar";
import { LogHome } from "@/components/log/log-home";

export const metadata: Metadata = { title: "Your log" };

// The trolling log. Recommendations need no sign-in; the log does, because it belongs to one angler.
export default function LogPage() {
  return (
    <div className="flex min-h-screen flex-col">
      {/* The same top bar as every screen, with Log marked as where you are (docs/TRIP-LINES-FIRST.md, 7). */}
      <AppBar link={{ href: "/log", label: "Log", icon: NotebookPen }} current="log" />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
        {/* The page's one h1, for screen readers: the top bar shows the logo, and the page's own headings follow. */}
        <h1 className="sr-only">Your log</h1>
        <LogHome />
      </main>
    </div>
  );
}
