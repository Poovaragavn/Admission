import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";
import { allocateCommissionsForAdmission } from "@/lib/commissions";

const paymentSchema = z.object({
  admission_id: z.string().uuid(),
  amount_paise: z.number().int().positive(),
  payment_method: z.enum([
    "cash",
    "upi",
    "bank_transfer",
    "card",
    "cheque",
    "razorpay",
    "wallet",
    "netbanking",
  ]),
  transaction_reference: z.string().trim().max(120).optional().nullable(),
  remarks: z.string().trim().max(500).optional().nullable(),
  authorized_overpayment: z.boolean().default(false),
  auto_verify: z.boolean().default(false),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select(
      "*, students(full_name, student_code), admissions(admission_code, total_amount_paise, pending_amount_paise)"
    )
    .eq("organization_id", ctx.organization.id)
    .order("payment_date", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ payments: data ?? [] });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_record_payments")) {
    return NextResponse.json({ error: "Permission denied: cannot record payments" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = paymentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid payment payload" },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const canVerify = hasUserPermission(ctx, "can_verify_payments");

  if (input.authorized_overpayment && !canVerify) {
    return NextResponse.json(
      { error: "Overpayment requires payment verification authorization" },
      { status: 403 }
    );
  }

  const supabase = await createClient();
  const { data: admission } = await supabase
    .from("admissions")
    .select("id, student_id, total_amount_paise, received_amount_paise, pending_amount_paise, admission_code")
    .eq("id", input.admission_id)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!admission) {
    return NextResponse.json({ error: "Admission not found" }, { status: 404 });
  }

  if (!input.authorized_overpayment && input.amount_paise > admission.pending_amount_paise) {
    return NextResponse.json(
      {
        error: `Payment exceeds pending balance (${admission.pending_amount_paise / 100} INR).`,
      },
      { status: 400 }
    );
  }

  const verificationStatus = input.auto_verify && canVerify ? "verified" : "pending";

  const { data: payment, error } = await supabase
    .from("payments")
    .insert({
      organization_id: ctx.organization.id,
      payment_code: "",
      student_id: admission.student_id,
      admission_id: admission.id,
      amount_paise: input.amount_paise,
      payment_method: input.payment_method,
      transaction_reference: input.transaction_reference || null,
      collected_by: ctx.userId,
      verification_status: verificationStatus,
      verified_by: verificationStatus === "verified" ? ctx.userId : null,
      verified_at: verificationStatus === "verified" ? new Date().toISOString() : null,
      authorized_overpayment: input.authorized_overpayment,
      remarks: input.remarks || null,
    })
    .select()
    .single();

  if (error || !payment) {
    return NextResponse.json({ error: error?.message || "Failed to record payment" }, { status: 400 });
  }

  if (verificationStatus === "verified") {
    await allocateCommissionsForAdmission(admission.id, ctx.organization.id);
  }

  const admin = createAdminClient();
  const { data: student } = await admin
    .from("students")
    .select("full_name, main_consultant_id, assigned_head_id")
    .eq("id", admission.student_id)
    .single();

  if (student) {
    const targets = Array.from(
      new Set([student.main_consultant_id, student.assigned_head_id].filter((x): x is string => Boolean(x) && x !== ctx.userId))
    );
    if (targets.length > 0) {
      await admin.from("notifications").insert(
        targets.map((uid) => ({
          organization_id: ctx.organization.id,
          user_id: uid,
          type: "payment_received",
          title:
            verificationStatus === "verified"
              ? `Payment Verified — ${student.full_name}`
              : `Payment Submitted for Verification — ${student.full_name}`,
          message: `₹${(input.amount_paise / 100).toLocaleString("en-IN")} recorded for ${admission.admission_code}.`,
          entity_type: "admission",
          entity_id: admission.id,
          action_url: `/admissions/${admission.id}`,
        }))
      );
    }
  }

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "payment_submitted",
    entityType: "payment",
    entityId: payment.id,
    newValue: {
      payment_code: payment.payment_code,
      amount_paise: payment.amount_paise,
      verification_status: verificationStatus,
    },
  });

  return NextResponse.json({ payment });
}
