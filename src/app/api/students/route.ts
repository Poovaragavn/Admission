import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const studentRegistrationSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  date_of_birth: z.string().optional().nullable(),
  gender: z.enum(["male", "female", "other", "prefer_not_to_say"]).optional().nullable(),
  mobile: z.string().trim().min(8).max(20),
  whatsapp_number: z.string().trim().optional().nullable(),
  email: z.string().trim().email().optional().or(z.literal("")).nullable(),
  parent_name: z.string().trim().optional().nullable(),
  parent_contact: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  district: z.string().trim().optional().nullable(),
  state: z.string().trim().optional().nullable(),
  pin_code: z.string().trim().optional().nullable(),
  tenth_marks: z.string().trim().optional().nullable(),
  twelfth_marks: z.string().trim().optional().nullable(),
  education_board: z.string().trim().optional().nullable(),
  passing_year: z.number().int().min(1980).max(2040).optional().nullable(),
  diploma_details: z.string().trim().optional().nullable(),
  entrance_exam_details: z.string().trim().optional().nullable(),
  previous_qualification: z.string().trim().optional().nullable(),
  referral_source: z.string().trim().optional().nullable(),
  assigned_agent_id: z.string().uuid().optional(),
  admission: z
    .object({
      college_id: z.string().uuid(),
      course_id: z.string().uuid(),
      admission_type: z.string().trim().default("regular"),
      academic_year: z.string().trim().default("2026-2027"),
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
    })
    .optional(),
});

export async function GET(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const q = req.nextUrl.searchParams.get("q")?.trim() || "";
  const supabase = await createClient();

  let query = supabase
    .from("students")
    .select(
      "*, admissions(id, admission_code, status, total_amount_paise, received_amount_paise, pending_amount_paise, colleges(name), courses(name))"
    )
    .eq("organization_id", ctx.organization.id)
    .order("created_at", { ascending: false });

  if (q) {
    query = query.or(`full_name.ilike.%${q}%,mobile.ilike.%${q}%,student_code.ilike.%${q}%`);
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ students: data ?? [] });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = studentRegistrationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid student data" },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const admin = createAdminClient();
  const supabase = await createClient();

  // Configurable duplicate checks
  if (ctx.organization.settings?.duplicate_check_mobile !== false) {
    const { data: existingMobile } = await admin
      .from("students")
      .select("id, student_code, full_name")
      .eq("organization_id", ctx.organization.id)
      .eq("mobile", input.mobile)
      .maybeSingle();

    if (existingMobile) {
      return NextResponse.json(
        {
          error: `Duplicate student detected: ${existingMobile.full_name} (${existingMobile.student_code}) already uses this mobile number.`,
        },
        { status: 409 }
      );
    }
  }

  if (ctx.organization.settings?.duplicate_check_email && input.email) {
    const { data: existingEmail } = await admin
      .from("students")
      .select("id, student_code, full_name")
      .eq("organization_id", ctx.organization.id)
      .eq("email", input.email.toLowerCase())
      .maybeSingle();

    if (existingEmail) {
      return NextResponse.json(
        {
          error: `Duplicate email detected: ${existingEmail.full_name} (${existingEmail.student_code}).`,
        },
        { status: 409 }
      );
    }
  }

  // Resolve hierarchy chain for assigned agent -> head -> main consultant
  const agentId = input.assigned_agent_id || ctx.userId;
  if (agentId !== ctx.userId) {
    const { data: canAccess } = await supabase.rpc("can_access_user", {
      p_target_user_id: agentId,
    });
    if (!canAccess) {
      return NextResponse.json({ error: "Cannot assign student to an unauthorized agent" }, { status: 403 });
    }
  }

  const { data: hierarchyRow } = await admin
    .from("user_hierarchy")
    .select("root_consultant_id, path")
    .eq("user_id", agentId)
    .single();

  let assignedHeadId: string | null = null;
  if (hierarchyRow?.path && hierarchyRow.path.length > 0) {
    const { data: ancestorProfiles } = await admin
      .from("profiles")
      .select("id, role")
      .in("id", hierarchyRow.path);
    const headAncestor = (ancestorProfiles ?? []).find(
      (p) => p.role === "head" || p.role === "manager"
    );
    assignedHeadId = headAncestor?.id ?? null;
  }

  const mainConsultantId = hierarchyRow?.root_consultant_id ?? ctx.userId;

  const { data: student, error: studentError } = await supabase
    .from("students")
    .insert({
      organization_id: ctx.organization.id,
      student_code: "",
      full_name: input.full_name,
      date_of_birth: input.date_of_birth || null,
      gender: input.gender || null,
      mobile: input.mobile,
      whatsapp_number: input.whatsapp_number || input.mobile,
      email: input.email ? input.email.toLowerCase() : null,
      parent_name: input.parent_name || null,
      parent_contact: input.parent_contact || null,
      address: input.address || null,
      district: input.district || null,
      state: input.state || null,
      pin_code: input.pin_code || null,
      tenth_marks: input.tenth_marks || null,
      twelfth_marks: input.twelfth_marks || null,
      education_board: input.education_board || null,
      passing_year: input.passing_year || null,
      diploma_details: input.diploma_details || null,
      entrance_exam_details: input.entrance_exam_details || null,
      previous_qualification: input.previous_qualification || null,
      original_referral_user_id: ctx.userId,
      assigned_agent_id: agentId,
      assigned_head_id: assignedHeadId,
      main_consultant_id: mainConsultantId,
      owner_user_id: agentId,
      referral_source: input.referral_source || "Direct Portal Entry",
      created_by: ctx.userId,
    })
    .select()
    .single();

  if (studentError || !student) {
    return NextResponse.json({ error: studentError?.message || "Failed to register student" }, { status: 400 });
  }

  let admissionRecord = null;
  if (input.admission) {
    const { data: adm, error: admError } = await supabase
      .from("admissions")
      .insert({
        organization_id: ctx.organization.id,
        admission_code: "",
        student_id: student.id,
        college_id: input.admission.college_id,
        course_id: input.admission.course_id,
        admission_type: input.admission.admission_type,
        academic_year: input.admission.academic_year,
        application_ref_number: input.admission.application_ref_number || null,
        status: input.admission.status,
        total_amount_paise: input.admission.total_amount_paise,
        payment_due_date: input.admission.payment_due_date || null,
        assigned_agent_id: agentId,
        assigned_head_id: assignedHeadId,
        notes: input.admission.notes || null,
        created_by: ctx.userId,
      })
      .select()
      .single();

    if (admError) {
      return NextResponse.json({ error: admError.message, student }, { status: 400 });
    }
    admissionRecord = adm;
  }

  // Notify Main Consultant & Head
  const notifyIds = Array.from(
    new Set([mainConsultantId, assignedHeadId].filter((x): x is string => Boolean(x) && x !== ctx.userId))
  );

  if (notifyIds.length > 0) {
    await admin.from("notifications").insert(
      notifyIds.map((uid) => ({
        organization_id: ctx.organization.id,
        user_id: uid,
        type: "student_registered",
        title: "New Student Registered",
        message: `${student.full_name} (${student.student_code}) was registered by ${ctx.profile.full_name}.`,
        entity_type: "student",
        entity_id: student.id,
        action_url: `/students/${student.id}`,
      }))
    );
  }

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "student_registered",
    entityType: "student",
    entityId: student.id,
    newValue: { student_code: student.student_code, full_name: student.full_name, admissionId: admissionRecord?.id },
  });

  return NextResponse.json({ student, admission: admissionRecord });
}
