import { redirect } from "next/navigation";
import { requireActiveUser, hasUserPermission, isHeadOrConsultant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Profile, UserPermissions } from "@/types/database";
import { UsersManager } from "@/components/users/users-manager";

export default async function UsersPage() {
  const ctx = await requireActiveUser();
  if (!isHeadOrConsultant(ctx)) redirect("/dashboard");
  const supabase = await createClient();

  const { data: profiles } = await supabase
    .from("profiles")
    .select("*")
    .eq("organization_id", ctx.organization.id)
    .order("created_at", { ascending: true });

  const permsMap = new Map<string, UserPermissions>();
  if (ctx.profile.role === "main_consultant") {
    const { data: perms } = await supabase
      .from("user_permissions")
      .select("*")
      .eq("organization_id", ctx.organization.id);
    (perms ?? []).forEach((p) => permsMap.set(p.user_id, p as UserPermissions));
  }

  const users = ((profiles ?? []) as Profile[]).map((u) => ({
    ...u,
    permissions: permsMap.get(u.id) ?? null,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">User Management</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Create logins for heads, managers, agents, and sub-agents, manage active status, and
          assign granular permissions.
        </p>
      </div>
      <UsersManager
        users={users}
        currentUserId={ctx.userId}
        isMainConsultant={ctx.profile.role === "main_consultant"}
        canCreate={hasUserPermission(ctx, "can_create_subordinates")}
      />
    </div>
  );
}
