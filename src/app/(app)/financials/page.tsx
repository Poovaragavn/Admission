import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, IndianRupee, TrendingUp, Wallet } from "lucide-react";
import { requireActiveUser, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatINRFromPaise } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function FinancialsPage() {
  const ctx = await requireActiveUser();
  if (ctx.profile.role !== "main_consultant" && !hasUserPermission(ctx, "can_view_team_financials")) {
    redirect("/dashboard");
  }
  const supabase = await createClient();

  const [{ data: admissions }, { data: commissions }, { data: expenses }, { data: payments }] =
    await Promise.all([
      supabase
        .from("admissions")
        .select("total_amount_paise, received_amount_paise, pending_amount_paise, status")
        .eq("organization_id", ctx.organization.id)
        .not("status", "in", "(cancelled,rejected)"),
      supabase
        .from("commissions")
        .select("commission_amount_paise, status")
        .eq("organization_id", ctx.organization.id)
        .neq("status", "cancelled"),
      supabase
        .from("expenses")
        .select("amount_paise, approval_status")
        .eq("organization_id", ctx.organization.id)
        .eq("approval_status", "approved"),
      supabase
        .from("payments")
        .select("id, payment_code, amount_paise, payment_method, verification_status, payment_date, students(full_name)")
        .eq("organization_id", ctx.organization.id)
        .order("payment_date", { ascending: false })
        .limit(8),
    ]);

  const totalAdmissionPaise = (admissions ?? []).reduce((s, a) => s + Number(a.total_amount_paise), 0);
  const collectedPaise = (admissions ?? []).reduce((s, a) => s + Number(a.received_amount_paise), 0);
  const pendingPaise = (admissions ?? []).reduce((s, a) => s + Number(a.pending_amount_paise), 0);
  const totalCommissionPaise = (commissions ?? []).reduce(
    (s, c) => s + Number(c.commission_amount_paise),
    0
  );
  const totalExpensesPaise = (expenses ?? []).reduce((s, e) => s + Number(e.amount_paise), 0);
  // Net profit = Earned (collected) consultancy revenue - commission expense - other approved expenses
  const netProfitPaise = collectedPaise - totalCommissionPaise - totalExpensesPaise;
  const collectionPct =
    totalAdmissionPaise > 0 ? Math.round((collectedPaise / totalAdmissionPaise) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight">Financial Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Real-time cash collections, pending receivables, commission liabilities, and net profit
            in integer paise precision.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/pending-payments">Pending Receivables</Link>
          </Button>
          <Button asChild variant="accent">
            <Link href="/payments">Record Payment</Link>
          </Button>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-muted-foreground text-xs">
              <span>Total Admission Value</span>
              <IndianRupee className="h-4 w-4 text-accent" />
            </div>
            <p className="font-heading text-2xl font-bold mt-2">
              {formatINRFromPaise(totalAdmissionPaise)}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Collection Rate: {collectionPct}%
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-muted-foreground text-xs">
              <span>Collected Cash (Verified)</span>
              <Wallet className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="font-heading text-2xl font-bold text-emerald-600 mt-2">
              {formatINRFromPaise(collectedPaise)}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Only verified transactions & gateway captures
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-muted-foreground text-xs">
              <span>Pending Receivables</span>
              <ArrowUpRight className="h-4 w-4 text-orange-600" />
            </div>
            <p className="font-heading text-2xl font-bold text-orange-600 mt-2">
              {formatINRFromPaise(pendingPaise)}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Tracked separately from collected cash
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Commission Expense</p>
            <p className="font-heading text-2xl font-bold mt-2">
              {formatINRFromPaise(totalCommissionPaise)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Approved Operating Expenses</p>
            <p className="font-heading text-2xl font-bold mt-2">
              {formatINRFromPaise(totalExpensesPaise)}
            </p>
          </CardContent>
        </Card>

        <Card className="border-purple-200 dark:border-purple-900">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Net Profit (Collected − Commissions − Expenses)</span>
              <TrendingUp className="h-4 w-4 text-accent" />
            </div>
            <p
              className={`font-heading text-2xl font-bold mt-2 ${
                netProfitPaise >= 0 ? "text-emerald-600" : "text-red-600"
              }`}
            >
              {formatINRFromPaise(netProfitPaise)}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Payment Transactions</CardTitle>
        </CardHeader>
        <CardContent>
          {(payments ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {(payments ?? []).map((p) => {
                const studentRel = Array.isArray(p.students) ? p.students[0] : p.students;
                return (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium">
                        {studentRel?.full_name || "Student"} •{" "}
                        <span className="font-mono text-xs">{p.payment_code}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {p.payment_method.toUpperCase()} • {formatDateTime(p.payment_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold">{formatINRFromPaise(p.amount_paise)}</span>
                      <Badge
                        variant={
                          p.verification_status === "verified"
                            ? "success"
                            : p.verification_status === "pending"
                            ? "warning"
                            : "destructive"
                        }
                      >
                        {p.verification_status}
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
