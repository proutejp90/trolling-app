import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { AppBar } from "@/components/app-bar";
import { ShopView } from "@/components/shop/shop-view";
import { shopEach } from "@/lib/shop";
import { parseShopItems } from "@/server/prices/shop";

export const metadata: Metadata = { title: "Shop this setup" };

// Shop this setup (docs/PRICES.md, C2): opened from a planned day on Home and from a trip recap. The lures come in
// the address; prices are read by the screen from /api/prices/shop, so the page itself never waits on them.
export default async function ShopPage({ searchParams }: { searchParams: Promise<{ i?: string; d?: string }> }) {
  const sp = await searchParams;
  const items = parseShopItems(sp.i);
  const query = items.map((x) => `${x.size}.${x.colorway}.${x.qty}`).join(",");
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar link={{ href: "/log", label: "Log", icon: NotebookPen }} />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col p-4">
        {items.length
          ? <ShopView query={query} day={sp.d ?? null} count={{ lures: items.length, each: shopEach(items) }} />
          : <p className="text-ink-2">No lures to shop for. Open Shop this setup from a planned day on Home.</p>}
      </main>
    </div>
  );
}
