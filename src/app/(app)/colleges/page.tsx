import { redirect } from "next/navigation";
import { requireActiveUser, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CollegesManager } from "@/components/colleges/colleges-manager";

export default async function CollegesPage() {
  const ctx = await requireActiveUser();
  if (ctx.profile.role !== "main_consultant" && !hasUserPermission(ctx, "can_manage_colleges")) {
    redirect("/dashboard");
  }
  const supabase = await createClient();

  const { data } = await supabase
    .from("colleges")
    .select("*, courses(count)")
    .eq("organization_id", ctx.organization.id)
    .order("name");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">College Management</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Manage partner colleges, campus contacts, and admission availability.
        </p>
      </div>
      <CollegesManager
        colleges={data ?? []}
        canManage={hasUserPermission(ctx, "can_manage_colleges")}
      />
    </div>
  );
}
