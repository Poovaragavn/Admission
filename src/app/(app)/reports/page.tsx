import { redirect } from "next/navigation";
import { requireActiveUser, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ReportsClient } from "@/components/reports/reports-client";

export default async function ReportsPage() {
  const ctx = await requireActiveUser();
  if (
    ctx.profile.role !== "main_consultant" &&
    !hasUserPermission(ctx, "can_export_reports") &&
    !hasUserPermission(ctx, "can_view_team_financials")
  ) {
    redirect("/dashboard");
  }
  const supabase = await createClient();

  const [
    { data: admissions },
    { data: colleges },
    { data: courses },
    { data: team },
    { data: expenses },
    { data: commissions },
    { data: docs },
  ] = await Promise.all([
    supabase
      .from("admissions")
      .select(
        "*, students(full_name, student_code), colleges(name), courses(name)"
      )
      .eq("organization_id", ctx.organization.id)
      .order("application_date", { ascending: false }),
    supabase.from("colleges").select("id, name").eq("organization_id", ctx.organization.id),
    supabase.from("courses").select("id, name").eq("organization_id", ctx.organization.id),
    supabase.from("profiles").select("id, full_name, role").eq("organization_id", ctx.organization.id),
    supabase
      .from("expenses")
      .select("amount_paise")
      .eq("organization_id", ctx.organization.id)
      .eq("approval_status", "approved"),
    supabase
      .from("commissions")
      .select("commission_amount_paise")
      .eq("organization_id", ctx.organization.id)
      .neq("status", "cancelled"),
    supabase
      .from("student_documents")
      .select("verification_status")
      .eq("organization_id", ctx.organization.id),
  ]);

  const totalExpensesPaise = (expenses ?? []).reduce((s, e) => s + Number(e.amount_paise), 0);
  const totalCommissionsPaise = (commissions ?? []).reduce(
    (s, c) => s + Number(c.commission_amount_paise),
    0
  );
  const docVerifiedCount = (docs ?? []).filter((d) => d.verification_status === "verified").length;
  const docPendingCount = (docs ?? []).filter((d) => d.verification_status === "pending").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">Reports & Analytics</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Interactive reports across students, colleges, courses, heads, agents, payments,
          commissions, and net profit with Excel and PDF exports.
        </p>
      </div>
      <ReportsClient
        admissions={(admissions ?? []) as never[]}
        colleges={colleges ?? []}
        courses={courses ?? []}
        team={team ?? []}
        organizationName={ctx.organization.name}
        totalExpensesPaise={totalExpensesPaise}
        totalCommissionsPaise={totalCommissionsPaise}
        docVerifiedCount={docVerifiedCount}
        docPendingCount={docPendingCount}
      />
    </div>
  );
}
