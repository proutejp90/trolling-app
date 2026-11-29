import { AdminApp } from "@/components/admin/admin-app";

export const dynamic = "force-dynamic";

// Rules, thresholds and rule conflicts. The page itself holds nothing: everything it shows comes from owner-only API routes.
export default function AdminPage() {
  return <AdminApp />;
}
