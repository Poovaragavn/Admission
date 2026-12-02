import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { getRazorpayClient, isLiveModePermitted, isRazorpayConfigured } from "@/lib/razorpay";
import { logActivity } from "@/lib/audit";

const orderSchema = z.object({
  admission_id: z.string().uuid(),
  amount_paise: z.number().int().positive(),
  idempotency_key: z.string().trim().min(8).max(120),
  payment_type: z.enum(["full", "partial", "pending", "link"]).default("partial"),
});

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_record_payments")) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  const rl = checkRateLimit(`rzp-order:${ctx.userId}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  if (!isRazorpayConfigured()) {
    return NextResponse.json(
      {
        error:
          "Razorpay test credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured in server environment variables.",
      },
      { status: 503 }
    );
  }

  const body = await req.json();
  const parsed = orderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid order" }, { status: 400 });
  }

  const { admission_id, amount_paise, idempotency_key, payment_type } = parsed.data;
  const supabase = await createClient();

  // Check idempotency
  const { data: existingTx } = await supabase
    .from("payment_gateway_transactions")
    .select("*")
    .eq("organization_id", ctx.organization.id)
    .eq("idempotency_key", idempotency_key)
    .maybeSingle();

  if (existingTx) {
    return NextResponse.json({
      transaction: existingTx,
      orderId: existingTx.razorpay_order_id,
      keyId: process.env.RAZORPAY_KEY_ID,
      amountPaise: existingTx.amount_paise,
    });
  }

  const { data: admission } = await supabase
    .from("admissions")
    .select("id, admission_code, student_id, pending_amount_paise, students(full_name, mobile, email)")
    .eq("id", admission_id)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!admission) {
    return NextResponse.json({ error: "Admission not found" }, { status: 404 });
  }

  if (amount_paise > admission.pending_amount_paise) {
    return NextResponse.json(
      { error: "Requested amount exceeds pending admission balance" },
      { status: 400 }
    );
  }

  const gatewaySettings = ctx.organization.payment_gateway_settings;
  if (gatewaySettings?.mode === "live" && !isLiveModePermitted(gatewaySettings)) {
    return NextResponse.json(
      {
        error:
          "Live mode is disabled until production credentials, webhook configuration, and business approval are completed.",
      },
      { status: 403 }
    );
  }

  const mode = isLiveModePermitted(gatewaySettings) ? "live" : "test";
  const rzp = getRazorpayClient();

  const order = await rzp.orders.create({
    amount: amount_paise,
    currency: "INR",
    receipt: admission.admission_code,
    notes: {
      organization_id: ctx.organization.id,
      admission_id: admission.id,
      student_id: admission.student_id,
      payment_type,
    },
  });

  let paymentLinkUrl: string | null = null;
  let paymentLinkId: string | null = null;
  if (payment_type === "link") {
    const studentRel = Array.isArray(admission.students)
      ? admission.students[0]
      : admission.students;
    const link = await rzp.paymentLink.create({
      amount: amount_paise,
      currency: "INR",
      description: `Admission Fee for ${admission.admission_code}`,
      customer: {
        name: studentRel?.full_name || "Student",
        contact: studentRel?.mobile || undefined,
        email: studentRel?.email || undefined,
      },
      notes: {
        organization_id: ctx.organization.id,
        admission_id: admission.id,
        razorpay_order_id: order.id,
      },
    });
    paymentLinkUrl = link.short_url;
    paymentLinkId = link.id;
  }

  const { data: tx, error: insertError } = await supabase
    .from("payment_gateway_transactions")
    .insert({
      organization_id: ctx.organization.id,
      admission_id: admission.id,
      student_id: admission.student_id,
      initiated_by: ctx.userId,
      provider: "razorpay",
      mode,
      razorpay_order_id: order.id,
      razorpay_payment_link_id: paymentLinkId,
      amount_paise,
      currency: "INR",
      status: "created",
      idempotency_key,
      gateway_payload: { order, payment_link_url: paymentLinkUrl },
    })
    .select()
    .single();

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 400 });
  }

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "razorpay_order_created",
    entityType: "payment_gateway_transaction",
    entityId: tx.id,
    newValue: { order_id: order.id, amount_paise, mode },
  });

  return NextResponse.json({
    transaction: tx,
    orderId: order.id,
    amountPaise: amount_paise,
    keyId: process.env.RAZORPAY_KEY_ID,
    paymentLinkUrl,
  });
}
