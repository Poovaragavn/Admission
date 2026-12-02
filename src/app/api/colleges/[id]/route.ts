import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const patchSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  address: z.string().trim().nullable().optional(),
  district: z.string().trim().nullable().optional(),
  state: z.string().trim().nullable().optional(),
  contact_number: z.string().trim().nullable().optional(),
  email: z.string().trim().email().nullable().or(z.literal("")).optional(),
  representative_name: z.string().trim().nullable().optional(),
  admission_available: z.boolean().optional(),
  is_active: z.boolean().optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_manage_colleges")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: prev } = await supabase.from("colleges").select("*").eq("id", id).single();

  const { data, error } = await supabase
    .from("colleges")
    .update({ ...parsed.data, email: parsed.data.email === "" ? null : parsed.data.email })
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "college_updated",
    entityType: "college",
    entityId: id,
    previousValue: prev,
    newValue: data,
  });

  return NextResponse.json({ college: data });
}
