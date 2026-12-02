import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRazorpayClient, isRazorpayConfigured } from "@/lib/razorpay";
import { logActivity } from "@/lib/audit";

const refundSchema = z.object({
  gateway_transaction_id: z.string().uuid(),
  amount_paise: z.number().int().positive(),
  reason: z.string().trim().min(3).max(400),
});

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_reverse_payments")) {
    return NextResponse.json({ error: "Permission denied: cannot issue refunds" }, { status: 403 });
  }
  if (!isRazorpayConfigured()) {
    return NextResponse.json({ error: "Razorpay credentials not configured" }, { status: 503 });
  }

  const body = await req.json();
  const parsed = refundSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid refund" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: tx } = await admin
    .from("payment_gateway_transactions")
    .select("*")
    .eq("id", parsed.data.gateway_transaction_id)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!tx || !tx.razorpay_payment_id || !tx.payment_id) {
    return NextResponse.json({ error: "Captured Razorpay payment not found" }, { status: 404 });
  }

  if (parsed.data.amount_paise > tx.amount_paise) {
    return NextResponse.json({ error: "Refund amount exceeds captured payment" }, { status: 400 });
  }

  const rzp = getRazorpayClient();
  const rzpRefund = await rzp.payments.refund(tx.razorpay_payment_id, {
    amount: parsed.data.amount_paise,
    notes: { reason: parsed.data.reason },
  });

  // Record negative reversal payment to adjust pending balance accurately
  const { data: reversalPayment } = await admin
    .from("payments")
    .insert({
      organization_id: ctx.organization.id,
      payment_code: "",
      student_id: tx.student_id,
      admission_id: tx.admission_id,
      amount_paise: -Math.abs(parsed.data.amount_paise),
      payment_method: "razorpay",
      transaction_reference: rzpRefund.id,
      collected_by: ctx.userId,
      verification_status: "verified",
      verified_by: ctx.userId,
      verified_at: new Date().toISOString(),
      is_reversal: true,
      reverses_payment_id: tx.payment_id,
      remarks: `Razorpay refund ${rzpRefund.id}: ${parsed.data.reason}`,
    })
    .select()
    .single();

  const { data: refundRow } = await admin
    .from("payment_refunds")
    .insert({
      organization_id: ctx.organization.id,
      gateway_transaction_id: tx.id,
      payment_id: tx.payment_id,
      reversal_payment_id: reversalPayment?.id ?? null,
      razorpay_refund_id: rzpRefund.id,
      amount_paise: parsed.data.amount_paise,
      reason: parsed.data.reason,
      status: rzpRefund.status === "processed" ? "processed" : "pending",
      initiated_by: ctx.userId,
      processed_at: rzpRefund.status === "processed" ? new Date().toISOString() : null,
      gateway_payload: rzpRefund as unknown as Record<string, unknown>,
    })
    .select()
    .single();

  await admin
    .from("payment_gateway_transactions")
    .update({
      status: parsed.data.amount_paise === tx.amount_paise ? "refunded" : "partially_refunded",
    })
    .eq("id", tx.id);

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "razorpay_refund_initiated",
    entityType: "payment_refund",
    entityId: refundRow?.id,
    newValue: { razorpay_refund_id: rzpRefund.id, amount_paise: parsed.data.amount_paise },
  });

  return NextResponse.json({ refund: refundRow });
}
