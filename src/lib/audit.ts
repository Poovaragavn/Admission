import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

export interface AuditLogInput {
  organizationId: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  previousValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
}

export async function logActivity(input: AuditLogInput): Promise<void> {
  try {
    const hdrs = await headers();
    const forwarded = hdrs.get("x-forwarded-for");
    const ipAddress = forwarded ? forwarded.split(",")[0]?.trim() : hdrs.get("x-real-ip");
    const userAgent = hdrs.get("user-agent");

    const admin = createAdminClient();
    await admin.from("activity_logs").insert({
      organization_id: input.organizationId,
      user_id: input.userId,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      previous_value: input.previousValue ?? null,
      new_value: input.newValue ?? null,
      ip_address: ipAddress ?? null,
      user_agent: userAgent ?? null,
    });
  } catch (err) {
    console.error("Failed to record audit log:", err);
  }
}
