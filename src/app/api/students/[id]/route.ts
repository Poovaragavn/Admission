import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const patchStudentSchema = z.object({
  full_name: z.string().trim().min(2).max(120).optional(),
  mobile: z.string().trim().min(8).max(20).optional(),
  whatsapp_number: z.string().trim().nullable().optional(),
  email: z.string().trim().email().nullable().or(z.literal("")).optional(),
  parent_name: z.string().trim().nullable().optional(),
  parent_contact: z.string().trim().nullable().optional(),
  address: z.string().trim().nullable().optional(),
  district: z.string().trim().nullable().optional(),
  state: z.string().trim().nullable().optional(),
  pin_code: z.string().trim().nullable().optional(),
  tenth_marks: z.string().trim().nullable().optional(),
  twelfth_marks: z.string().trim().nullable().optional(),
  education_board: z.string().trim().nullable().optional(),
  passing_year: z.number().int().nullable().optional(),
  entrance_exam_details: z.string().trim().nullable().optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const body = await req.json();
  const parsed = patchStudentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid data" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: prev } = await supabase.from("students").select("*").eq("id", id).single();
  if (!prev) return NextResponse.json({ error: "Student not found" }, { status: 404 });

  const { data, error } = await supabase
    .from("students")
    .update({
      ...parsed.data,
      email: parsed.data.email === "" ? null : parsed.data.email,
    })
    .eq("id", id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "student_updated",
    entityType: "student",
    entityId: id,
    previousValue: prev,
    newValue: data,
  });

  return NextResponse.json({ student: data });
}
