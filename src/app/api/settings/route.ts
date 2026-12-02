import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/audit";

const settingsSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  settings: z
    .object({
      duplicate_check_mobile: z.boolean(),
      duplicate_check_email: z.boolean(),
      email_notifications_enabled: z.boolean(),
      whatsapp_notifications_enabled: z.boolean(),
    })
    .optional(),
  reminder_settings: z
    .object({
      enabled: z.boolean(),
      days_before_due: z.array(z.number().int().min(0).max(90)),
      remind_on_due_date: z.boolean(),
      overdue_interval_days: z.number().int().min(1).max(60),
    })
    .optional(),
  action: z.enum(["update", "cleanup_demo"]).default("update"),
});

export async function PATCH(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.profile.role !== "main_consultant") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const admin = createAdminClient();
  if (parsed.data.action === "cleanup_demo") {
    if (!ctx.organization.is_demo) {
      return NextResponse.json({ error: "Only demo organizations can be cleaned up" }, { status: 400 });
    }
    const { data, error } = await admin.rpc("fn_cleanup_demo_data", {
      p_demo_org_id: ctx.organization.id,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: true, result: data });
  }

  const patch: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.email !== undefined) patch.email = parsed.data.email;
  if (parsed.data.phone !== undefined) patch.phone = parsed.data.phone;
  if (parsed.data.address !== undefined) patch.address = parsed.data.address;
  if (parsed.data.settings !== undefined) patch.settings = parsed.data.settings;
  if (parsed.data.reminder_settings !== undefined) patch.reminder_settings = parsed.data.reminder_settings;

  const { error } = await admin.from("organizations").update(patch).eq("id", ctx.organization.id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "organization_settings_updated",
    entityType: "organization",
    entityId: ctx.organization.id,
    newValue: patch,
  });

  return NextResponse.json({ success: true });
}
