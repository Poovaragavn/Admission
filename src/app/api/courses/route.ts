import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const courseSchema = z.object({
  college_id: z.string().uuid(),
  name: z.string().trim().min(2).max(160),
  department: z.string().trim().optional().nullable(),
  duration: z.string().trim().optional().nullable(),
  eligibility: z.string().trim().optional().nullable(),
  course_fee_paise: z.number().int().min(0),
  academic_year: z.string().trim().min(4).max(20),
  available_seats: z.number().int().min(0).default(0),
  admission_type: z.string().trim().default("regular"),
  is_active: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const collegeId = req.nextUrl.searchParams.get("collegeId");
  const supabase = await createClient();
  let query = supabase
    .from("courses")
    .select("*, colleges(name, code, district, state)")
    .eq("organization_id", ctx.organization.id)
    .order("name", { ascending: true });

  if (collegeId) query = query.eq("college_id", collegeId);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ courses: data ?? [] });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_manage_courses")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = courseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .insert({
      organization_id: ctx.organization.id,
      ...parsed.data,
      created_by: ctx.userId,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "course_created",
    entityType: "course",
    entityId: data.id,
    newValue: data,
  });

  return NextResponse.json({ course: data });
}
