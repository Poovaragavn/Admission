import { requireActiveUser, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DocumentsVault } from "@/components/documents/documents-vault";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ studentId?: string }>;
}) {
  const ctx = await requireActiveUser();
  const sp = await searchParams;
  const supabase = await createClient();

  const [{ data: students }, { data: documents }] = await Promise.all([
    supabase
      .from("students")
      .select("id, full_name, student_code")
      .eq("organization_id", ctx.organization.id)
      .order("full_name"),
    supabase
      .from("student_documents")
      .select("*, students(full_name, student_code)")
      .eq("organization_id", ctx.organization.id)
      .order("uploaded_at", { ascending: false }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">Document Management</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Private encrypted document vault with mandatory completion tracking, signed previews,
          and verification workflow.
        </p>
      </div>
      <DocumentsVault
        students={students ?? []}
        documents={(documents ?? []) as never[]}
        initialStudentId={sp.studentId}
        canVerify={hasUserPermission(ctx, "can_verify_documents")}
        canDelete={hasUserPermission(ctx, "can_delete_documents")}
      />
    </div>
  );
}
