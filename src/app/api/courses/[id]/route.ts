import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const patchSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  department: z.string().trim().nullable().optional(),
  duration: z.string().trim().nullable().optional(),
  eligibility: z.string().trim().nullable().optional(),
  course_fee_paise: z.number().int().min(0).optional(),
  academic_year: z.string().trim().min(4).max(20).optional(),
  available_seats: z.number().int().min(0).optional(),
  admission_type: z.string().trim().optional(),
  is_active: z.boolean().optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_manage_courses")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: prev } = await supabase.from("courses").select("*").eq("id", id).single();

  const { data, error } = await supabase
    .from("courses")
    .update(parsed.data)
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "course_updated",
    entityType: "course",
    entityId: id,
    previousValue: prev,
    newValue: data,
  });

  return NextResponse.json({ course: data });
}
