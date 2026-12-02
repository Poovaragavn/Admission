import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";
import { allocateCommissionsForAdmission } from "@/lib/commissions";

const patchAdmissionSchema = z.object({
  status: z
    .enum([
      "new_enquiry",
      "contacted",
      "interested",
      "documents_pending",
      "application_submitted",
      "under_review",
      "admission_confirmed",
      "payment_pending",
      "completed",
      "rejected",
      "cancelled",
    ])
    .optional(),
  total_amount_paise: z.number().int().min(0).optional(),
  payment_due_date: z.string().nullable().optional(),
  application_ref_number: z.string().trim().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const body = await req.json();
  const parsed = patchAdmissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: prev } = await supabase.from("admissions").select("*").eq("id", id).single();
  if (!prev) return NextResponse.json({ error: "Admission not found" }, { status: 404 });

  if (
    parsed.data.total_amount_paise !== undefined &&
    parsed.data.total_amount_paise < prev.received_amount_paise
  ) {
    return NextResponse.json(
      { error: "Total admission amount cannot be less than already received verified payments" },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("admissions")
    .update(parsed.data)
    .eq("id", id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Evaluate commission allocation when status becomes confirmed/completed
  if (
    parsed.data.status &&
    ["admission_confirmed", "payment_pending", "completed"].includes(parsed.data.status)
  ) {
    await allocateCommissionsForAdmission(id, ctx.organization.id);
  }

  if (parsed.data.status && parsed.data.status !== prev.status) {
    const admin = createAdminClient();
    const { data: student } = await admin
      .from("students")
      .select("full_name, main_consultant_id")
      .eq("id", prev.student_id)
      .single();

    if (parsed.data.status === "admission_confirmed" && student) {
      const targets = Array.from(
        new Set([prev.assigned_agent_id, prev.assigned_head_id, student.main_consultant_id].filter(Boolean))
      ) as string[];
      await admin.from("notifications").insert(
        targets.map((uid) => ({
          organization_id: ctx.organization.id,
          user_id: uid,
          type: "admission_confirmed",
          title: "Admission Confirmed",
          message: `${student.full_name} (${data.admission_code}) is now confirmed.`,
          entity_type: "admission",
          entity_id: data.id,
          action_url: `/admissions/${data.id}`,
        }))
      );
    }

    await logActivity({
      organizationId: ctx.organization.id,
      userId: ctx.userId,
      action: "admission_status_changed",
      entityType: "admission",
      entityId: id,
      previousValue: { status: prev.status },
      newValue: { status: data.status },
    });
  }

  return NextResponse.json({ admission: data });
}
