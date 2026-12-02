import { redirect } from "next/navigation";
import { requireActiveUser, hasUserPermission, isHeadOrConsultant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { HierarchyNode } from "@/types/database";
import { HierarchyBrowser } from "@/components/hierarchy/hierarchy-browser";

export default async function HierarchyPage() {
  const ctx = await requireActiveUser();
  if (!isHeadOrConsultant(ctx)) redirect("/dashboard");
  const supabase = await createClient();

  const rootId = isHeadOrConsultant(ctx) ? null : ctx.userId;
  const { data } = await supabase.rpc("fn_get_hierarchy_subtree", {
    p_org_id: ctx.organization.id,
    p_root_user_id: rootId,
  });

  const nodes = (data ?? []) as HierarchyNode[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">
          Organization Hierarchy
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Unlimited multi-level tree across heads, managers, admission agents, sub-agents, and
          referral partners.
        </p>
      </div>

      <HierarchyBrowser
        nodes={nodes}
        canCreate={hasUserPermission(ctx, "can_create_subordinates")}
        canReassign={hasUserPermission(ctx, "can_reassign_users")}
        isMainConsultant={ctx.profile.role === "main_consultant"}
      />
    </div>
  );
}
