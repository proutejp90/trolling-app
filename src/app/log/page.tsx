import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { AppBar } from "@/components/app-bar";
import { LogHome } from "@/components/log/log-home";

export const metadata: Metadata = { title: "Your log" };

// The trolling log. Recommendations need no sign-in; the log does, because it belongs to one angler.
export default function LogPage() {
  return (
    <div className="on-water flex min-h-screen flex-col">
      <AppBar title="Your log" link={{ href: "/", label: "Setups", icon: ArrowLeft }} />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
        <LogHome />
      </main>
    </div>
  );
}
