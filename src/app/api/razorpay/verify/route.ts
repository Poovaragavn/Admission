import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyRazorpayPaymentSignature } from "@/lib/razorpay";
import { allocateCommissionsForAdmission } from "@/lib/commissions";
import { logActivity } from "@/lib/audit";

const verifySchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Razorpay secret not configured" }, { status: 503 });
  }

  const body = await req.json();
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid verification payload" }, { status: 400 });
  }

  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;
  const isValid = verifyRazorpayPaymentSignature(
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    secret
  );

  const admin = createAdminClient();
  const { data: tx } = await admin
    .from("payment_gateway_transactions")
    .select("*")
    .eq("razorpay_order_id", razorpay_order_id)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!tx) {
    return NextResponse.json({ error: "Gateway transaction not found" }, { status: 404 });
  }

  if (!isValid) {
    await admin
      .from("payment_gateway_transactions")
      .update({
        status: "failed",
        failure_reason: "Invalid server-side payment signature",
      })
      .eq("id", tx.id);

    return NextResponse.json({ error: "Signature verification failed" }, { status: 400 });
  }

  // Prevent duplicate payment creation if webhook or prior verify already recorded it
  if (tx.payment_id) {
    return NextResponse.json({ verified: true, paymentId: tx.payment_id });
  }

  const { data: payment, error: payErr } = await admin
    .from("payments")
    .insert({
      organization_id: tx.organization_id,
      payment_code: "",
      student_id: tx.student_id,
      admission_id: tx.admission_id,
      amount_paise: tx.amount_paise,
      payment_method: "razorpay",
      transaction_reference: razorpay_payment_id,
      collected_by: ctx.userId,
      verification_status: "verified",
      verified_by: ctx.userId,
      verified_at: new Date().toISOString(),
      remarks: `Razorpay order ${razorpay_order_id} verified server-side`,
    })
    .select()
    .single();

  if (payErr || !payment) {
    return NextResponse.json({ error: payErr?.message || "Failed to post payment" }, { status: 400 });
  }

  await admin
    .from("payment_gateway_transactions")
    .update({
      razorpay_payment_id,
      razorpay_signature,
      signature_verified: true,
      status: "captured",
      payment_id: payment.id,
      reconciled_at: new Date().toISOString(),
    })
    .eq("id", tx.id);

  await allocateCommissionsForAdmission(tx.admission_id, tx.organization_id);

  const { data: student } = await admin
    .from("students")
    .select("full_name, assigned_agent_id, assigned_head_id, main_consultant_id")
    .eq("id", tx.student_id)
    .single();

  if (student) {
    const targets = Array.from(
      new Set([student.assigned_agent_id, student.assigned_head_id, student.main_consultant_id].filter(Boolean))
    ) as string[];
    await admin.from("notifications").insert(
      targets.map((uid) => ({
        organization_id: tx.organization_id,
        user_id: uid,
        type: "payment_received",
        title: `Online Payment Verified — ${student.full_name}`,
        message: `Razorpay payment ${razorpay_payment_id} for ₹${(tx.amount_paise / 100).toLocaleString("en-IN")} was verified.`,
        entity_type: "admission",
        entity_id: tx.admission_id,
        action_url: `/admissions/${tx.admission_id}`,
      }))
    );
  }

  await logActivity({
    organizationId: tx.organization_id,
    userId: ctx.userId,
    action: "razorpay_payment_verified",
    entityType: "payment_gateway_transaction",
    entityId: tx.id,
    newValue: { razorpay_payment_id, payment_id: payment.id },
  });

  return NextResponse.json({ verified: true, paymentId: payment.id });
}
