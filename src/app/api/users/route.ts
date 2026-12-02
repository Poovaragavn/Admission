import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, getDefaultPermissionsForRole, hasUserPermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getRoleCodePrefix } from "@/lib/format";
import { logActivity } from "@/lib/audit";
import type { UserRole } from "@/types/database";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(40)
    .regex(/^[a-z0-9_.-]+$/),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().min(8).max(20),
  whatsappNumber: z.string().trim().optional(),
  role: z.enum(["head", "manager", "admission_agent", "sub_agent", "referral_person"]),
  parentId: z.string().uuid(),
  creationMode: z.enum(["password", "invite"]).default("password"),
  password: z.string().min(8).max(72).optional(),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await createClient();
  const rootId = ctx.profile.role === "main_consultant" ? null : ctx.userId;

  const { data, error } = await supabase.rpc("fn_get_hierarchy_subtree", {
    p_org_id: ctx.organization.id,
    p_root_user_id: rootId,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ nodes: data ?? [] });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasUserPermission(ctx, "can_create_subordinates")) {
    return NextResponse.json({ error: "Permission denied: cannot create users" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid user payload" },
      { status: 400 }
    );
  }

  const input = parsed.data;
  if (input.creationMode === "password" && !input.password) {
    return NextResponse.json({ error: "Password is required for direct account creation" }, { status: 400 });
  }

  const admin = createAdminClient();
  const supabase = await createClient();

  // Verify parentId is accessible by the current user and belongs to same org
  const { data: canAccessParent } = await supabase.rpc("can_access_user", {
    p_target_user_id: input.parentId,
  });
  if (!canAccessParent) {
    return NextResponse.json(
      { error: "You are not authorized to assign subordinates under this parent user" },
      { status: 403 }
    );
  }

  // Generate sequential user_code for role prefix
  const prefix = getRoleCodePrefix(input.role as UserRole);
  const { count } = await admin
    .from("profiles")
    .select("*", { count: "exact", head: true })
    .eq("organization_id", ctx.organization.id)
    .like("user_code", `${prefix}-%`);
  const userCode = `${prefix}-${String((count ?? 0) + 1).padStart(4, "0")}`;

  let newUserId: string;
  if (input.creationMode === "invite") {
    const { data: inviteData, error: inviteError } = await admin.auth.admin.inviteUserByEmail(
      input.email,
      {
        data: { full_name: input.fullName, role: input.role },
        redirectTo: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/auth/callback?next=/reset-password`,
      }
    );
    if (inviteError || !inviteData.user) {
      return NextResponse.json({ error: inviteError?.message || "Failed to send invite" }, { status: 400 });
    }
    newUserId = inviteData.user.id;
  } else {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: input.email,
      password: input.password!,
      email_confirm: true,
      user_metadata: { full_name: input.fullName, role: input.role },
    });
    if (createError || !created.user) {
      return NextResponse.json({ error: createError?.message || "Failed to create auth user" }, { status: 400 });
    }
    newUserId = created.user.id;
  }

  const { data: parentHierarchy } = await admin
    .from("user_hierarchy")
    .select("root_consultant_id")
    .eq("user_id", input.parentId)
    .single();

  const rootConsultantId = parentHierarchy?.root_consultant_id ?? ctx.userId;

  const { error: profileError } = await admin.from("profiles").insert({
    id: newUserId,
    organization_id: ctx.organization.id,
    user_code: userCode,
    username: input.username,
    email: input.email,
    full_name: input.fullName,
    phone: input.phone,
    whatsapp_number: input.whatsappNumber || null,
    role: input.role,
    is_active: true,
    is_invited: input.creationMode === "invite",
    invited_at: input.creationMode === "invite" ? new Date().toISOString() : null,
    created_by: ctx.userId,
  });

  if (profileError) {
    await admin.auth.admin.deleteUser(newUserId);
    return NextResponse.json({ error: profileError.message }, { status: 400 });
  }

  const { error: hierarchyError } = await admin.from("user_hierarchy").insert({
    organization_id: ctx.organization.id,
    user_id: newUserId,
    parent_id: input.parentId,
    root_consultant_id: rootConsultantId,
  });

  if (hierarchyError) {
    await admin.from("profiles").delete().eq("id", newUserId);
    await admin.auth.admin.deleteUser(newUserId);
    return NextResponse.json({ error: hierarchyError.message }, { status: 400 });
  }

  await admin.from("user_permissions").insert({
    organization_id: ctx.organization.id,
    user_id: newUserId,
    ...getDefaultPermissionsForRole(input.role as UserRole),
  });

  await admin.from("notifications").insert({
    organization_id: ctx.organization.id,
    user_id: input.parentId,
    type: "subordinate_created",
    title: "New Subordinate Added",
    message: `${input.fullName} (${userCode}) joined under your hierarchy.`,
    entity_type: "user",
    entity_id: newUserId,
    action_url: "/hierarchy",
  });

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "user_created",
    entityType: "profile",
    entityId: newUserId,
    newValue: {
      userCode,
      fullName: input.fullName,
      role: input.role,
      parentId: input.parentId,
      creationMode: input.creationMode,
    },
  });

  return NextResponse.json({ success: true, userId: newUserId, userCode });
}
