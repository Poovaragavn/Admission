import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText, GraduationCap, User } from "lucide-react";
import { requireActiveUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  ADMISSION_STATUS_LABELS,
  DOCUMENT_CATEGORIES,
  formatDate,
  formatINRFromPaise,
} from "@/lib/format";
import type { AdmissionStatus } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function StudentProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requireActiveUser();
  const { id } = await params;
  const supabase = await createClient();

  const { data: student } = await supabase
    .from("students")
    .select("*")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!student) notFound();

  const [{ data: admissions }, { data: documents }, { data: agent }, { data: referral }] =
    await Promise.all([
      supabase
        .from("admissions")
        .select("*, colleges(name, code), courses(name)")
        .eq("student_id", student.id)
        .order("created_at", { ascending: false }),
      supabase.from("student_documents").select("category, verification_status").eq("student_id", student.id),
      supabase.from("profiles").select("full_name, user_code").eq("id", student.assigned_agent_id).single(),
      supabase.from("profiles").select("full_name, user_code").eq("id", student.original_referral_user_id).single(),
    ]);

  const requiredCats = DOCUMENT_CATEGORIES.filter((d) => d.required).map((d) => d.key);
  const uploadedCats = new Set((documents ?? []).map((d) => d.category));
  const submittedRequired = requiredCats.filter((c) => uploadedCats.has(c)).length;
  const docPct = Math.round((submittedRequired / requiredCats.length) * 100);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="icon">
            <Link href="/students">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h1 className="font-heading text-2xl font-bold">{student.full_name}</h1>
            <p className="text-xs font-mono text-muted-foreground">
              {student.student_code} • Registered {formatDate(student.registered_at)}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href={`/documents?studentId=${student.id}`}>
              <FileText className="h-4 w-4" /> Documents ({submittedRequired}/{requiredCats.length})
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <User className="h-4 w-4 text-accent" /> Personal & Contact
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p><strong>Mobile:</strong> {student.mobile}</p>
            <p><strong>WhatsApp:</strong> {student.whatsapp_number || "—"}</p>
            <p><strong>Email:</strong> {student.email || "—"}</p>
            <p><strong>DOB:</strong> {formatDate(student.date_of_birth)}</p>
            <p><strong>Parent:</strong> {student.parent_name || "—"} ({student.parent_contact || "—"})</p>
            <p><strong>Location:</strong> {[student.address, student.district, student.state, student.pin_code].filter(Boolean).join(", ") || "—"}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <GraduationCap className="h-4 w-4 text-accent" /> Academic Profile
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p><strong>10th Marks:</strong> {student.tenth_marks || "—"}</p>
            <p><strong>12th Marks:</strong> {student.twelfth_marks || "—"}</p>
            <p><strong>Board:</strong> {student.education_board || "—"}</p>
            <p><strong>Passing Year:</strong> {student.passing_year || "—"}</p>
            <p><strong>Previous Qual:</strong> {student.previous_qualification || "—"}</p>
            <p><strong>Entrance Exam:</strong> {student.entrance_exam_details || "—"}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Referral & Document Readiness</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p><strong>Original Referral:</strong> {referral?.full_name} ({referral?.user_code})</p>
            <p><strong>Assigned Agent:</strong> {agent?.full_name} ({agent?.user_code})</p>
            <p><strong>Source:</strong> {student.referral_source || "—"}</p>
            <div className="pt-2 border-t border-border">
              <div className="flex justify-between text-xs mb-1">
                <span>Mandatory Documents</span>
                <span className="font-semibold">{submittedRequired}/{requiredCats.length} ({docPct}%)</span>
              </div>
              <div className="h-2 rounded-full bg-secondary overflow-hidden">
                <div className="h-full bg-accent transition-all" style={{ width: `${docPct}%` }} />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Admissions</CardTitle>
        </CardHeader>
        <CardContent>
          {(admissions ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No admissions created for this student yet.</p>
          ) : (
            <div className="space-y-3">
              {(admissions ?? []).map((adm) => (
                <div
                  key={adm.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border p-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/admissions/${adm.id}`}
                        className="font-heading font-semibold hover:text-accent"
                      >
                        {adm.admission_code}
                      </Link>
                      <Badge variant="accent">
                        {ADMISSION_STATUS_LABELS[adm.status as AdmissionStatus]}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      {(adm.colleges as { name?: string } | null)?.name} •{" "}
                      {(adm.courses as { name?: string } | null)?.name} ({adm.academic_year})
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 sm:gap-6 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Total</p>
                      <p className="font-semibold">{formatINRFromPaise(adm.total_amount_paise)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Received</p>
                      <p className="font-semibold text-emerald-600">
                        {formatINRFromPaise(adm.received_amount_paise)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Pending</p>
                      <p className="font-semibold text-orange-600">
                        {formatINRFromPaise(adm.pending_amount_paise)}
                      </p>
                    </div>
                    <Button asChild size="sm" variant="accent">
                      <Link href={`/admissions/${adm.id}`}>Manage</Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
