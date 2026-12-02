import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Organization, Profile, UserPermissions, UserRole } from "@/types/database";

export interface AuthenticatedContext {
  userId: string;
  profile: Profile;
  organization: Organization;
  permissions: UserPermissions;
}

export type PermissionKey = keyof Omit<UserPermissions, "id" | "organization_id" | "user_id">;

export function isHeadOrConsultantRole(role: UserRole | string): boolean {
  return role === "main_consultant" || role === "head";
}

export function isHeadOrConsultant(ctx: AuthenticatedContext): boolean {
  return isHeadOrConsultantRole(ctx.profile.role);
}

export function getDefaultPermissionsForRole(role: UserRole): Omit<
  UserPermissions,
  "id" | "organization_id" | "user_id"
> {
  if (role === "main_consultant" || role === "head") {
    return {
      can_create_subordinates: true,
      can_reassign_users: true,
      can_manage_colleges: true,
      can_manage_courses: true,
      can_view_team_financials: true,
      can_record_payments: true,
      can_verify_payments: true,
      can_reverse_payments: role === "main_consultant",
      can_manage_commissions: true,
      can_approve_commissions: true,
      can_pay_commissions: true,
      can_manage_expenses: true,
      can_approve_expenses: true,
      can_verify_documents: true,
      can_delete_documents: role === "main_consultant",
      can_import_excel: true,
      can_export_reports: true,
      can_manage_gateway: role === "main_consultant",
      can_view_activity_logs: true,
    };
  }

  // All roles below Head (manager, admission_agent, sub_agent, referral_person)
  // are denied elevated administrative, financial, and team-wide permissions.
  return {
    can_create_subordinates: false,
    can_reassign_users: false,
    can_manage_colleges: false,
    can_manage_courses: false,
    can_view_team_financials: false,
    can_record_payments: false,
    can_verify_payments: false,
    can_reverse_payments: false,
    can_manage_commissions: false,
    can_approve_commissions: false,
    can_pay_commissions: false,
    can_manage_expenses: false,
    can_approve_expenses: false,
    can_verify_documents: false,
    can_delete_documents: false,
    can_import_excel: false,
    can_export_reports: false,
    can_manage_gateway: false,
    can_view_activity_logs: false,
  };
}

// Memoized per-request so layout + page never duplicate Supabase queries
export const getAuthenticatedContext = cache(async (): Promise<AuthenticatedContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: row } = await supabase
    .from("profiles")
    .select("*, organizations(*), user_permissions(*)")
    .eq("id", user.id)
    .single();

  if (!row || !row.is_active) {
    return null;
  }

  const orgRaw = Array.isArray(row.organizations) ? row.organizations[0] : row.organizations;
  const permsRaw = Array.isArray(row.user_permissions)
    ? row.user_permissions[0]
    : row.user_permissions;

  if (!orgRaw || !orgRaw.is_active) {
    return null;
  }

  const profileData = { ...row } as Record<string, unknown>;
  delete profileData.organizations;
  delete profileData.user_permissions;
  const profile = profileData as unknown as Profile;

  const fallbackPerms: UserPermissions = {
    id: "",
    organization_id: profile.organization_id,
    user_id: profile.id,
    ...getDefaultPermissionsForRole(profile.role as UserRole),
  };

  return {
    userId: user.id,
    profile,
    organization: orgRaw as Organization,
    permissions: (permsRaw as UserPermissions) ?? fallbackPerms,
  };
});

export async function requireActiveUser(): Promise<AuthenticatedContext> {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    redirect("/login");
  }
  return ctx;
}

export function hasUserPermission(ctx: AuthenticatedContext, key: PermissionKey): boolean {
  if (ctx.profile.role === "main_consultant" || ctx.profile.role === "head") return true;
  return Boolean(ctx.permissions[key]);
}
