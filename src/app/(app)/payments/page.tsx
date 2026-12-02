import { redirect } from "next/navigation";
import { requireActiveUser, hasUserPermission, isHeadOrConsultant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PaymentsManager } from "@/components/financials/payments-manager";

export default async function PaymentsPage() {
  const ctx = await requireActiveUser();
  if (!isHeadOrConsultant(ctx)) redirect("/dashboard");
  const supabase = await createClient();

  const [{ data: payments }, { data: admissions }] = await Promise.all([
    supabase
      .from("payments")
      .select(
        "*, students(full_name, student_code), admissions(admission_code)"
      )
      .eq("organization_id", ctx.organization.id)
      .order("payment_date", { ascending: false }),
    supabase
      .from("admissions")
      .select("id, admission_code, pending_amount_paise, students(full_name)")
      .eq("organization_id", ctx.organization.id)
      .gt("pending_amount_paise", 0)
      .order("created_at", { ascending: false }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">Payment Collection</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Immutable payment ledger supporting partial installments, verification, PDF receipts,
          and reversal transactions.
        </p>
      </div>
      <PaymentsManager
        payments={(payments ?? []) as never[]}
        admissions={(admissions ?? []) as never[]}
        canRecord={hasUserPermission(ctx, "can_record_payments")}
        canVerify={hasUserPermission(ctx, "can_verify_payments")}
        canReverse={hasUserPermission(ctx, "can_reverse_payments")}
      />
    </div>
  );
}
