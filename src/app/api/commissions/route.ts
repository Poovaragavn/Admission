import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const actionSchema = z.object({
  commissionId: z.string().uuid(),
  action: z.enum(["approve", "pay", "cancel"]),
  payout_reference: z.string().trim().max(120).optional(),
  payout_method: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(400).optional(),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("commissions")
    .select(
      "*, admissions(admission_code), students(full_name, student_code), profiles!commissions_beneficiary_user_id_fkey(full_name, user_code, role)"
    )
    .eq("organization_id", ctx.organization.id)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ commissions: data ?? [] });
}

export async function PATCH(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const { commissionId, action, payout_reference, payout_method, notes } = parsed.data;
  if (action === "approve" && !hasUserPermission(ctx, "can_approve_commissions")) {
    return NextResponse.json({ error: "Permission denied: cannot approve commissions" }, { status: 403 });
  }
  if (action === "pay" && !hasUserPermission(ctx, "can_pay_commissions")) {
    return NextResponse.json({ error: "Permission denied: cannot settle commissions" }, { status: 403 });
  }
  if (action === "cancel" && !hasUserPermission(ctx, "can_manage_commissions")) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("commissions")
    .select("*")
    .eq("id", commissionId)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!existing) return NextResponse.json({ error: "Commission record not found" }, { status: 404 });

  const patch: Record<string, unknown> = { notes: notes ?? existing.notes };
  if (action === "approve") {
    if (existing.status !== "pending") {
      return NextResponse.json({ error: "Only pending commissions can be approved" }, { status: 400 });
    }
    patch.status = "approved";
    patch.approved_by = ctx.userId;
    patch.approved_at = new Date().toISOString();
  } else if (action === "pay") {
    if (existing.status !== "approved") {
      return NextResponse.json({ error: "Commission must be approved before payout" }, { status: 400 });
    }
    patch.status = "paid";
    patch.paid_by = ctx.userId;
    patch.paid_at = new Date().toISOString();
    patch.payout_reference = payout_reference || `PAYOUT-${Date.now()}`;
    patch.payout_method = payout_method || "bank_transfer";
  } else {
    patch.status = "cancelled";
  }

  const { data, error } = await supabase
    .from("commissions")
    .update(patch)
    .eq("id", commissionId)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const admin = createAdminClient();
  if (action === "approve" || action === "pay") {
    await admin.from("notifications").insert({
      organization_id: ctx.organization.id,
      user_id: existing.beneficiary_user_id,
      type: action === "approve" ? "commission_approved" : "commission_paid",
      title: action === "approve" ? "Commission Approved" : "Commission Paid",
      message: `Commission ${existing.commission_code} (₹${(existing.commission_amount_paise / 100).toLocaleString("en-IN")}) has been ${action === "approve" ? "approved" : "paid"}.`,
      entity_type: "commission",
      entity_id: existing.id,
      action_url: "/commissions",
    });
  }

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: `commission_${action}`,
    entityType: "commission",
    entityId: commissionId,
    previousValue: { status: existing.status },
    newValue: { status: data.status, payout_reference: data.payout_reference },
  });

  return NextResponse.json({ commission: data });
}
