import { NotebookPen } from "lucide-react";
import { AppBar } from "@/components/app-bar";
import { Quiz } from "@/components/quiz/quiz";
import { portsAndLakes } from "@/server/ports";

// Built ahead and kept for five minutes, so a visitor gets Home from the cache instead of waiting for the server to
// wake and read the port list. The lake switch refreshes it at once (`/api/admin/lakes`); an admin's lakes in testing
// come through `/api/ports` on the phone, and the port in the address is read on the phone too.
export const revalidate = 300;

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
