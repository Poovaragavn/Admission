import { requireActiveUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { College, Course } from "@/types/database";
import { AdmissionsBoard } from "@/components/admissions/admissions-board";

export default async function AdmissionsPage() {
  const ctx = await requireActiveUser();
  const supabase = await createClient();

  const [{ data: admissions }, { data: students }, { data: colleges }, { data: courses }] =
    await Promise.all([
      supabase
        .from("admissions")
        .select(
          "*, students(id, full_name, student_code, mobile), colleges(name), courses(name)"
        )
        .eq("organization_id", ctx.organization.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("students")
        .select("id, full_name, student_code")
        .eq("organization_id", ctx.organization.id)
        .order("full_name"),
      supabase
        .from("colleges")
        .select("*")
        .eq("organization_id", ctx.organization.id)
        .eq("is_active", true)
        .order("name"),
      supabase
        .from("courses")
        .select("*")
        .eq("organization_id", ctx.organization.id)
        .eq("is_active", true)
        .order("name"),
    ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">Admission Management</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Track admission pipeline stages, status history, fee balances, and payment due dates.
        </p>
      </div>
      <AdmissionsBoard
        admissions={(admissions ?? []) as never[]}
        students={students ?? []}
        colleges={(colleges ?? []) as College[]}
        courses={(courses ?? []) as Course[]}
      />
    </div>
  );
}
