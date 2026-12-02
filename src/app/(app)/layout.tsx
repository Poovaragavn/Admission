import { requireActiveUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function ProtectedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireActiveUser();
  const supabase = await createClient();

  const { count } = await supabase
    .from("notifications")
    .select("*", { count: "exact", head: true })
    .eq("user_id", ctx.userId)
    .eq("is_read", false);

  return (
    <AppShell
      profile={ctx.profile}
      organization={ctx.organization}
      permissions={ctx.permissions}
      initialUnreadCount={count ?? 0}
    >
      {children}
    </AppShell>
  );
}
