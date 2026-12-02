import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";
import { allocateCommissionsForAdmission } from "@/lib/commissions";

const patchSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("verify"),
    verification_status: z.enum(["verified", "rejected"]),
    remarks: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal("reverse"),
    remarks: z.string().trim().min(3).max(500),
  }),
]);

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid request" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("payments")
    .select("*")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!existing) return NextResponse.json({ error: "Payment not found" }, { status: 404 });

  if (parsed.data.action === "verify") {
    if (!hasUserPermission(ctx, "can_verify_payments")) {
      return NextResponse.json({ error: "Permission denied: cannot verify payments" }, { status: 403 });
    }
    if (existing.verification_status !== "pending") {
      return NextResponse.json({ error: "Only pending payments can be verified/rejected" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("payments")
      .update({
        verification_status: parsed.data.verification_status,
        verified_by: ctx.userId,
        verified_at: new Date().toISOString(),
        remarks: parsed.data.remarks ?? existing.remarks,
      })
      .eq("id", id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    if (parsed.data.verification_status === "verified") {
      await allocateCommissionsForAdmission(existing.admission_id, ctx.organization.id);
    }

    await logActivity({
      organizationId: ctx.organization.id,
      userId: ctx.userId,
      action:
        parsed.data.verification_status === "verified" ? "payment_verified" : "payment_rejected",
      entityType: "payment",
      entityId: id,
      previousValue: { verification_status: existing.verification_status },
      newValue: { verification_status: data.verification_status },
    });

    return NextResponse.json({ payment: data });
  }

  // Reversal transaction (never silently delete!)
  if (!hasUserPermission(ctx, "can_reverse_payments")) {
    return NextResponse.json({ error: "Permission denied: cannot reverse payments" }, { status: 403 });
  }
  if (existing.verification_status !== "verified" || existing.is_reversal) {
    return NextResponse.json({ error: "Only verified payments can be reversed" }, { status: 400 });
  }

  const { data: reversal, error: revErr } = await supabase
    .from("payments")
    .insert({
      organization_id: ctx.organization.id,
      payment_code: "",
      student_id: existing.student_id,
      admission_id: existing.admission_id,
      amount_paise: -Math.abs(existing.amount_paise),
      payment_method: existing.payment_method,
      transaction_reference: `REV-${existing.payment_code}`,
      collected_by: ctx.userId,
      verification_status: "verified",
      verified_by: ctx.userId,
      verified_at: new Date().toISOString(),
      is_reversal: true,
      reverses_payment_id: existing.id,
      remarks: parsed.data.remarks,
    })
    .select()
    .single();

  if (revErr) return NextResponse.json({ error: revErr.message }, { status: 400 });

  await supabase
    .from("payments")
    .update({ verification_status: "reversed" })
    .eq("id", existing.id);

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "payment_reversed",
    entityType: "payment",
    entityId: existing.id,
    previousValue: { verification_status: existing.verification_status },
    newValue: { reversal_payment_id: reversal.id, remarks: parsed.data.remarks },
  });

  return NextResponse.json({ reversal });
}
