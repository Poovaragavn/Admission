import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(8).max(20).optional(),
  whatsappNumber: z.string().trim().nullable().optional(),
  role: z.enum(["head", "manager", "admission_agent", "sub_agent", "referral_person"]).optional(),
  isActive: z.boolean().optional(),
  parentId: z.string().uuid().optional(),
  permissions: z.record(z.string(), z.boolean()).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: targetUserId } = await context.params;
  const body = await req.json();
  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid payload" },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const admin = createAdminClient();

  const isSelf = targetUserId === ctx.userId;
  const isMain = ctx.profile.role === "main_consultant";

  const { data: targetProfile } = await admin
    .from("profiles")
    .select("*")
    .eq("id", targetUserId)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!targetProfile) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const { data: canAccessTarget } = await supabase.rpc("can_access_user", {
    p_target_user_id: targetUserId,
  });

  if (!isSelf && !isMain && !canAccessTarget) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const updates = parsed.data;

  // Profile field updates
  const profilePatch: Record<string, unknown> = {};
  if (updates.fullName !== undefined) profilePatch.full_name = updates.fullName;
  if (updates.phone !== undefined) profilePatch.phone = updates.phone;
  if (updates.whatsappNumber !== undefined) profilePatch.whatsapp_number = updates.whatsappNumber;

  if (updates.isActive !== undefined) {
    if (!isMain && !hasUserPermission(ctx, "can_create_subordinates")) {
      return NextResponse.json({ error: "Not authorized to change account status" }, { status: 403 });
    }
    if (targetProfile.role === "main_consultant" && !updates.isActive) {
      return NextResponse.json({ error: "Main Consultant cannot be deactivated" }, { status: 400 });
    }
    profilePatch.is_active = updates.isActive;
  }

  if (updates.role !== undefined && updates.role !== targetProfile.role) {
    if (!isMain) {
      return NextResponse.json({ error: "Only Main Consultant can change user roles" }, { status: 403 });
    }
    if (targetProfile.role === "main_consultant") {
      return NextResponse.json({ error: "Cannot change Main Consultant role" }, { status: 400 });
    }
    profilePatch.role = updates.role;
  }

  if (Object.keys(profilePatch).length > 0) {
    const { error } = await admin.from("profiles").update(profilePatch).eq("id", targetUserId);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (updates.isActive !== undefined) {
      await admin
        .from("user_hierarchy")
        .update({ is_active: updates.isActive })
        .eq("user_id", targetUserId);
    }
  }

  // Reassignment
  if (updates.parentId) {
    if (!isMain && !hasUserPermission(ctx, "can_reassign_users")) {
      return NextResponse.json({ error: "Permission denied: cannot reassign users" }, { status: 403 });
    }
    if (targetProfile.role === "main_consultant") {
      return NextResponse.json({ error: "Main Consultant cannot be reassigned" }, { status: 400 });
    }

    const { error: reassignError } = await admin
      .from("user_hierarchy")
      .update({ parent_id: updates.parentId })
      .eq("user_id", targetUserId);

    if (reassignError) {
      return NextResponse.json({ error: reassignError.message }, { status: 400 });
    }

    await logActivity({
      organizationId: ctx.organization.id,
      userId: ctx.userId,
      action: "hierarchy_reassigned",
      entityType: "user_hierarchy",
      entityId: targetUserId,
      newValue: { newParentId: updates.parentId },
    });
  }

  // Permission updates (Main Consultant only)
  if (updates.permissions) {
    if (!isMain) {
      return NextResponse.json({ error: "Only Main Consultant can manage permissions" }, { status: 403 });
    }
    const { error: permError } = await admin
      .from("user_permissions")
      .update(updates.permissions)
      .eq("user_id", targetUserId);
    if (permError) {
      return NextResponse.json({ error: permError.message }, { status: 400 });
    }
  }

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "user_updated",
    entityType: "profile",
    entityId: targetUserId,
    previousValue: {
      full_name: targetProfile.full_name,
      role: targetProfile.role,
      is_active: targetProfile.is_active,
    },
    newValue: updates as Record<string, unknown>,
  });

  return NextResponse.json({ success: true });
}
