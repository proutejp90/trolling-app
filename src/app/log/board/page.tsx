import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { AppBar } from "@/components/app-bar";
import { MyEntries } from "@/components/board/my-entries";

export const metadata: Metadata = { title: "My board entries" };

export default function MyBoardPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar link={{ href: "/log", label: "Log", icon: NotebookPen }} current="log" />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4"><MyEntries /></main>
    </div>
  );
}
