import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireActiveUser, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Admission } from "@/types/database";
import { Button } from "@/components/ui/button";
import { AdmissionDetailClient } from "@/components/admissions/admission-detail-client";

export default async function AdmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requireActiveUser();
  const { id } = await params;
  const supabase = await createClient();

  const { data: admission } = await supabase
    .from("admissions")
    .select("*, students(full_name, student_code), colleges(name), courses(name)")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!admission) notFound();

  const { data: payments } = await supabase
    .from("payments")
    .select("*")
    .eq("admission_id", admission.id)
    .order("payment_date", { ascending: false });

  const studentRel = Array.isArray(admission.students)
    ? admission.students[0]
    : admission.students;
  const collegeRel = Array.isArray(admission.colleges)
    ? admission.colleges[0]
    : admission.colleges;
  const courseRel = Array.isArray(admission.courses)
    ? admission.courses[0]
    : admission.courses;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="outline" size="icon">
          <Link href="/admissions">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="font-heading text-2xl font-bold">{admission.admission_code}</h1>
          <p className="text-xs text-muted-foreground">
            {studentRel?.full_name} • {collegeRel?.name}
          </p>
        </div>
      </div>

      <AdmissionDetailClient
        admission={admission as Admission}
        studentName={studentRel?.full_name || ""}
        studentCode={studentRel?.student_code || ""}
        collegeName={collegeRel?.name || ""}
        courseName={courseRel?.name || ""}
        payments={payments ?? []}
        canRecordPayment={hasUserPermission(ctx, "can_record_payments")}
        canVerifyPayment={hasUserPermission(ctx, "can_verify_payments")}
      />
    </div>
  );
}
