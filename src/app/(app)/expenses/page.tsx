import { redirect } from "next/navigation";
import { requireActiveUser, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ExpensesManager } from "@/components/financials/expenses-manager";

export default async function ExpensesPage() {
  const ctx = await requireActiveUser();
  if (
    ctx.profile.role !== "main_consultant" &&
    !hasUserPermission(ctx, "can_manage_expenses") &&
    !hasUserPermission(ctx, "can_approve_expenses")
  ) {
    redirect("/dashboard");
  }
  const supabase = await createClient();

  const { data: expenses } = await supabase
    .from("expenses")
    .select("*")
    .eq("organization_id", ctx.organization.id)
    .order("expense_date", { ascending: false });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">Expense Management</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Track operational consultancy expenses with daily, monthly, and yearly summaries.
        </p>
      </div>
      <ExpensesManager
        expenses={(expenses ?? []) as never[]}
        canManage={hasUserPermission(ctx, "can_manage_expenses")}
        canApprove={hasUserPermission(ctx, "can_approve_expenses")}
      />
    </div>
  );
}
