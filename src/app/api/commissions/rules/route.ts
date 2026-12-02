import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const ruleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().optional().nullable(),
  college_id: z.string().uuid().optional().nullable(),
  course_id: z.string().uuid().optional().nullable(),
  role_target: z
    .enum(["head", "manager", "admission_agent", "sub_agent", "referral_person", "multi_level"])
    .default("multi_level"),
  calculation_type: z.enum(["fixed", "percentage"]).default("fixed"),
  head_fixed_paise: z.number().int().min(0).default(0),
  head_percentage_bps: z.number().int().min(0).max(10000).default(0),
  agent_fixed_paise: z.number().int().min(0).default(0),
  agent_percentage_bps: z.number().int().min(0).max(10000).default(0),
  sub_agent_fixed_paise: z.number().int().min(0).default(0),
  sub_agent_percentage_bps: z.number().int().min(0).max(10000).default(0),
  min_admission_amount_paise: z.number().int().min(0).default(0),
  eligibility_trigger: z
    .enum(["admission_confirmed", "partial_payment", "full_payment"])
    .default("admission_confirmed"),
  priority: z.number().int().min(1).max(1000).default(100),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("commission_rules")
    .select("*, colleges(name), courses(name)")
    .eq("organization_id", ctx.organization.id)
    .order("priority", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ rules: data ?? [] });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_manage_commissions")) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = ruleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid rule" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("commission_rules")
    .insert({
      organization_id: ctx.organization.id,
      ...parsed.data,
      college_id: parsed.data.college_id || null,
      course_id: parsed.data.course_id || null,
      created_by: ctx.userId,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "commission_rule_created",
    entityType: "commission_rule",
    entityId: data.id,
    newValue: data,
  });

  return NextResponse.json({ rule: data });
}
