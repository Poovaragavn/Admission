import { redirect } from "next/navigation";
import { requireActiveUser, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { College } from "@/types/database";
import { CoursesManager } from "@/components/colleges/courses-manager";

export default async function CoursesPage() {
  const ctx = await requireActiveUser();
  if (ctx.profile.role !== "main_consultant" && !hasUserPermission(ctx, "can_manage_courses")) {
    redirect("/dashboard");
  }
  const supabase = await createClient();

  const [{ data: courses }, { data: colleges }] = await Promise.all([
    supabase
      .from("courses")
      .select("*, colleges(name, code)")
      .eq("organization_id", ctx.organization.id)
      .order("name"),
    supabase
      .from("colleges")
      .select("*")
      .eq("organization_id", ctx.organization.id)
      .eq("is_active", true)
      .order("name"),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">Course Management</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Configure course fees, durations, academic years, and seat capacity.
        </p>
      </div>
      <CoursesManager
        courses={courses ?? []}
        colleges={(colleges ?? []) as College[]}
        canManage={hasUserPermission(ctx, "can_manage_courses")}
      />
    </div>
  );
}
