import { requireActiveUser, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { StudentsDirectory } from "@/components/students/students-directory";

export default async function StudentsPage() {
  const ctx = await requireActiveUser();
  const supabase = await createClient();

  const { data } = await supabase
    .from("students")
    .select(
      "id, student_code, full_name, mobile, email, district, state, registered_at, admissions(id, admission_code, status, total_amount_paise, received_amount_paise, pending_amount_paise, colleges(name), courses(name))"
    )
    .eq("organization_id", ctx.organization.id)
    .order("registered_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">Student Management</h1>
        <p className="text-sm text-muted-foreground mt-1">
          View, filter, and manage student registrations, academic profiles, and admissions.
        </p>
      </div>
      <StudentsDirectory
        students={(data ?? []) as never[]}
        canImport={hasUserPermission(ctx, "can_import_excel")}
      />
    </div>
  );
}
