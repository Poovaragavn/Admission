import { redirect } from "next/navigation";
import { requireActiveUser, hasUserPermission, isHeadOrConsultant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isRazorpayConfigured } from "@/lib/razorpay";
import { PaymentGatewayClient } from "@/components/gateway/payment-gateway-client";

export default async function PaymentGatewayPage({
  searchParams,
}: {
  searchParams: Promise<{ admissionId?: string }>;
}) {
  const ctx = await requireActiveUser();
  if (!isHeadOrConsultant(ctx)) redirect("/dashboard");
  const sp = await searchParams;
  const supabase = await createClient();

  const [{ data: admissions }, { data: transactions }, { data: refunds }] = await Promise.all([
    supabase
      .from("admissions")
      .select(
        "id, admission_code, total_amount_paise, received_amount_paise, pending_amount_paise, students(full_name, mobile, email)"
      )
      .eq("organization_id", ctx.organization.id)
      .gt("pending_amount_paise", 0)
      .order("created_at", { ascending: false }),
    supabase
      .from("payment_gateway_transactions")
      .select("*, students(full_name), admissions(admission_code)")
      .eq("organization_id", ctx.organization.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("payment_refunds")
      .select("*")
      .eq("organization_id", ctx.organization.id)
      .order("created_at", { ascending: false }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">
          Razorpay Payment Gateway
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Collect online full or partial fee payments via UPI, cards, net banking, and payment
          links with cryptographic signature & webhook verification.
        </p>
      </div>

      <PaymentGatewayClient
        admissions={(admissions ?? []) as never[]}
        transactions={(transactions ?? []) as never[]}
        refunds={refunds ?? []}
        organization={ctx.organization}
        initialAdmissionId={sp.admissionId}
        serverConfigured={isRazorpayConfigured()}
        canManageGateway={
          ctx.profile.role === "main_consultant" || hasUserPermission(ctx, "can_manage_gateway")
        }
        canRefund={hasUserPermission(ctx, "can_reverse_payments")}
      />
    </div>
  );
}
