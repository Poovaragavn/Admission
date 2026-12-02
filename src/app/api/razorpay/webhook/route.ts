import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyRazorpayWebhookSignature } from "@/lib/razorpay";
import { allocateCommissionsForAdmission } from "@/lib/commissions";

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return NextResponse.json({ error: "Webhook secret not configured" }, { status: 503 });
  }

  const signature = req.headers.get("x-razorpay-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing webhook signature" }, { status: 400 });
  }

  const rawBody = await req.text();
  if (!verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret)) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  const payload = JSON.parse(rawBody);
  const event = payload.event as string;
  const admin = createAdminClient();

  if (event === "payment.captured") {
    const entity = payload.payload?.payment?.entity;
    const orderId = entity?.order_id as string | undefined;
    const paymentId = entity?.id as string | undefined;
    const method = entity?.method as string | undefined;

    if (orderId) {
      const { data: tx } = await admin
        .from("payment_gateway_transactions")
        .select("*")
        .eq("razorpay_order_id", orderId)
        .maybeSingle();

      if (tx) {
        let linkedPaymentId = tx.payment_id;
        if (!linkedPaymentId) {
          const { data: student } = await admin
            .from("students")
            .select("assigned_agent_id")
            .eq("id", tx.student_id)
            .single();

          const { data: createdPay } = await admin
            .from("payments")
            .insert({
              organization_id: tx.organization_id,
              payment_code: "",
              student_id: tx.student_id,
              admission_id: tx.admission_id,
              amount_paise: tx.amount_paise,
              payment_method: "razorpay",
              transaction_reference: paymentId || orderId,
              collected_by: tx.initiated_by || student?.assigned_agent_id,
              verification_status: "verified",
              verified_at: new Date().toISOString(),
              remarks: `Verified via Razorpay Webhook (${event})`,
            })
            .select("id")
            .single();
          linkedPaymentId = createdPay?.id ?? null;
          await allocateCommissionsForAdmission(tx.admission_id, tx.organization_id);
        }

        await admin
          .from("payment_gateway_transactions")
          .update({
            razorpay_payment_id: paymentId ?? tx.razorpay_payment_id,
            method: method ?? tx.method,
            status: "captured",
            webhook_verified: true,
            payment_id: linkedPaymentId,
            gateway_payload: payload,
            reconciled_at: new Date().toISOString(),
          })
          .eq("id", tx.id);
      }
    }
  } else if (event === "payment.failed") {
    const entity = payload.payload?.payment?.entity;
    const orderId = entity?.order_id as string | undefined;
    if (orderId) {
      const { data: tx } = await admin
        .from("payment_gateway_transactions")
        .select("*")
        .eq("razorpay_order_id", orderId)
        .maybeSingle();
      if (tx) {
        await admin
          .from("payment_gateway_transactions")
          .update({
            status: "failed",
            webhook_verified: true,
            failure_reason: entity?.error_description || "Payment failed at gateway",
            gateway_payload: payload,
          })
          .eq("id", tx.id);

        if (tx.initiated_by) {
          await admin.from("notifications").insert({
            organization_id: tx.organization_id,
            user_id: tx.initiated_by,
            type: "payment_failed",
            title: "Online Payment Failed",
            message: `Razorpay order ${orderId} failed: ${entity?.error_description || "Unknown reason"}`,
            entity_type: "admission",
            entity_id: tx.admission_id,
            action_url: `/admissions/${tx.admission_id}`,
          });
        }
      }
    }
  } else if (event === "refund.processed") {
    const refundEntity = payload.payload?.refund?.entity;
    const rzpRefundId = refundEntity?.id as string | undefined;
    if (rzpRefundId) {
      await admin
        .from("payment_refunds")
        .update({
          status: "processed",
          processed_at: new Date().toISOString(),
          gateway_payload: payload,
        })
        .eq("razorpay_refund_id", rzpRefundId);
    }
  }

  return NextResponse.json({ received: true });
}
