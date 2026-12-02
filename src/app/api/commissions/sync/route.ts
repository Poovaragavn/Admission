import { NextResponse } from "next/server";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { allocateCommissionsForAdmission } from "@/lib/commissions";

export async function POST() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_manage_commissions")) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data: admissions } = await admin
    .from("admissions")
    .select("id")
    .eq("organization_id", ctx.organization.id)
    .not("status", "in", "(cancelled,rejected)");

  let created = 0;
  for (const adm of admissions ?? []) {
    const res = await allocateCommissionsForAdmission(adm.id, ctx.organization.id);
    created += res.createdCount;
  }

  return NextResponse.json({ ok: true, created });
}
