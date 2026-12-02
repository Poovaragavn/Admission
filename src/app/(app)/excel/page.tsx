import { redirect } from "next/navigation";
import { requireActiveUser, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ExcelManager } from "@/components/excel/excel-manager";

export default async function ExcelPage() {
  const ctx = await requireActiveUser();
  if (
    ctx.profile.role !== "main_consultant" &&
    !hasUserPermission(ctx, "can_import_excel") &&
    !hasUserPermission(ctx, "can_export_reports")
  ) {
    redirect("/dashboard");
  }
  const supabase = await createClient();

  const { data: jobs } = await supabase
    .from("import_jobs")
    .select("*")
    .eq("organization_id", ctx.organization.id)
    .order("created_at", { ascending: false })
    .limit(20);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">Excel Import / Export</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Bulk-import student records with duplicate validation and export authorized business
          reports in XLSX or CSV.
        </p>
      </div>
      <ExcelManager
        jobs={jobs ?? []}
        canImport={hasUserPermission(ctx, "can_import_excel")}
        canExport={
          ctx.profile.role === "main_consultant" || hasUserPermission(ctx, "can_export_reports")
        }
      />
    </div>
  );
}
