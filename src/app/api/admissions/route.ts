import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const admissionSchema = z.object({
  student_id: z.string().uuid(),
  college_id: z.string().uuid(),
  course_id: z.string().uuid(),
  admission_type: z.string().trim().default("regular"),
  academic_year: z.string().trim().default("2026-2027"),
  application_date: z.string().optional(),
  application_ref_number: z.string().trim().optional().nullable(),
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
    .default("new_enquiry"),
  total_amount_paise: z.number().int().min(0),
  payment_due_date: z.string().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admissions")
    .select(
      "*, students(full_name, student_code, mobile), colleges(name, code), courses(name, department)"
    )
    .eq("organization_id", ctx.organization.id)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ admissions: data ?? [] });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = admissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, assigned_agent_id, assigned_head_id, full_name")
    .eq("id", parsed.data.student_id)
    .single();

  if (!student) return NextResponse.json({ error: "Student not found" }, { status: 404 });

  const { data, error } = await supabase
    .from("admissions")
    .insert({
      organization_id: ctx.organization.id,
      admission_code: "",
      student_id: student.id,
      college_id: parsed.data.college_id,
      course_id: parsed.data.course_id,
      admission_type: parsed.data.admission_type,
      academic_year: parsed.data.academic_year,
      application_date: parsed.data.application_date || new Date().toISOString().slice(0, 10),
      application_ref_number: parsed.data.application_ref_number || null,
      status: parsed.data.status,
      total_amount_paise: parsed.data.total_amount_paise,
      payment_due_date: parsed.data.payment_due_date || null,
      assigned_agent_id: student.assigned_agent_id,
      assigned_head_id: student.assigned_head_id,
      notes: parsed.data.notes || null,
      created_by: ctx.userId,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "admission_created",
    entityType: "admission",
    entityId: data.id,
    newValue: data,
  });

  return NextResponse.json({ admission: data });
}
