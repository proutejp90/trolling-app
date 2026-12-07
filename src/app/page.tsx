import { NotebookPen } from "lucide-react";
import { AppBar } from "@/components/app-bar";
import { Quiz } from "@/components/quiz/quiz";
import { portsAndLakes } from "@/server/ports";

export const dynamic = "force-dynamic";

// Home, Quick questions, Recommendation and Conditions. The questions shown are
// only the ones the cached buoy and forecast data could not answer.
export default async function Home() {
  // South to north, as the port list has always run.
  const { ports, lakes } = await portsAndLakes();
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar link={{ href: "/log", label: "Log", icon: NotebookPen }} />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col p-4">
        <Quiz ports={[...ports].reverse()} lakes={lakes} />
      </main>
    </div>
  );
}
