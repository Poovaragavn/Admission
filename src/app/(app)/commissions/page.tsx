import { requireActiveUser, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CommissionsManager } from "@/components/financials/commissions-manager";

export default async function CommissionsPage() {
  const ctx = await requireActiveUser();
  const supabase = await createClient();

  const [{ data: commissions }, { data: rules }, { data: colleges }, { data: courses }] =
    await Promise.all([
      supabase
        .from("commissions")
        .select(
          "*, admissions(admission_code), students(full_name), profiles!commissions_beneficiary_user_id_fkey(full_name, user_code)"
        )
        .eq("organization_id", ctx.organization.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("commission_rules")
        .select("*, colleges(name), courses(name)")
        .eq("organization_id", ctx.organization.id)
        .order("priority"),
      supabase
        .from("colleges")
        .select("id, name")
        .eq("organization_id", ctx.organization.id),
      supabase
        .from("courses")
        .select("id, name")
        .eq("organization_id", ctx.organization.id),
    ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">Commission Management</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Configure multi-level fixed/percentage rules, approve earned commissions, and track
          payout settlements independently from student fees.
        </p>
      </div>
      <CommissionsManager
        commissions={(commissions ?? []) as never[]}
        rules={(rules ?? []) as never[]}
        colleges={colleges ?? []}
        courses={courses ?? []}
        canManageRules={hasUserPermission(ctx, "can_manage_commissions")}
        canApprove={hasUserPermission(ctx, "can_approve_commissions")}
        canPay={hasUserPermission(ctx, "can_pay_commissions")}
      />
    </div>
  );
}
