import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/audit";

const gatewaySettingsSchema = z.object({
  mode: z.enum(["test", "live"]),
  live_enabled: z.boolean(),
  webhook_configured: z.boolean(),
  business_approved: z.boolean(),
  allow_partial_payments: z.boolean(),
});

export async function PATCH(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (ctx.profile.role !== "main_consultant" && !hasUserPermission(ctx, "can_manage_gateway")) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = gatewaySettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid gateway settings" }, { status: 400 });
  }

  if (
    parsed.data.mode === "live" &&
    (process.env.RAZORPAY_LIVE_MODE_ENABLED !== "true" ||
      !parsed.data.webhook_configured ||
      !parsed.data.business_approved)
  ) {
    return NextResponse.json(
      {
        error:
          "Live payments require RAZORPAY_LIVE_MODE_ENABLED=true, webhook configuration, and business account approval.",
      },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const nextSettings = {
    provider: "razorpay",
    ...parsed.data,
  };

  const { error } = await admin
    .from("organizations")
    .update({ payment_gateway_settings: nextSettings })
    .eq("id", ctx.organization.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "payment_gateway_settings_updated",
    entityType: "organization",
    entityId: ctx.organization.id,
    newValue: nextSettings,
  });

  return NextResponse.json({ settings: nextSettings });
}
