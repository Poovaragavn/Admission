import { requireActiveUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { College, Course, Profile } from "@/types/database";
import { StudentRegistrationWizard } from "@/components/students/student-registration-wizard";

export default async function NewStudentPage() {
  const ctx = await requireActiveUser();
  const supabase = await createClient();

  const [{ data: colleges }, { data: courses }, { data: team }] = await Promise.all([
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
    supabase
      .from("profiles")
      .select("*")
      .eq("organization_id", ctx.organization.id)
      .eq("is_active", true)
      .order("full_name"),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">Register New Student</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Multi-step student registration with automatic referral ownership and duplicate mobile
          protection.
        </p>
      </div>
      <StudentRegistrationWizard
        colleges={(colleges ?? []) as College[]}
        courses={(courses ?? []) as Course[]}
        teamMembers={(team ?? []) as Profile[]}
        currentUser={ctx.profile}
      />
    </div>
  );
}
