import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const verifySchema = z.object({
  verification_status: z.enum(["pending", "verified", "rejected"]),
  rejection_reason: z.string().trim().max(500).nullable().optional(),
});

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("student_documents")
    .select("*")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 });

  const admin = createAdminClient();
  const { data: signed, error } = await admin.storage
    .from("student-documents")
    .createSignedUrl(doc.file_path, 120);

  if (error || !signed) {
    return NextResponse.json({ error: "Failed to generate signed URL" }, { status: 500 });
  }

  return NextResponse.json({ signedUrl: signed.signedUrl, document: doc });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_verify_documents")) {
    return NextResponse.json({ error: "Permission denied: cannot verify documents" }, { status: 403 });
  }

  const { id } = await context.params;
  const body = await req.json();
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  if (parsed.data.verification_status === "rejected" && !parsed.data.rejection_reason) {
    return NextResponse.json({ error: "Rejection reason is required" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: prev } = await supabase
    .from("student_documents")
    .select("*, students(full_name)")
    .eq("id", id)
    .single();

  if (!prev) return NextResponse.json({ error: "Document not found" }, { status: 404 });

  const { data, error } = await supabase
    .from("student_documents")
    .update({
      verification_status: parsed.data.verification_status,
      rejection_reason:
        parsed.data.verification_status === "rejected" ? parsed.data.rejection_reason : null,
      verified_by: ctx.userId,
      verified_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (parsed.data.verification_status === "rejected") {
    const admin = createAdminClient();
    const studentName = (prev.students as { full_name?: string } | null)?.full_name || "Student";
    await admin.from("notifications").insert({
      organization_id: ctx.organization.id,
      user_id: prev.uploaded_by,
      type: "document_rejected",
      title: "Document Rejected",
      message: `${prev.file_name} for ${studentName} was rejected: ${parsed.data.rejection_reason}`,
      entity_type: "student",
      entity_id: prev.student_id,
      action_url: `/documents?studentId=${prev.student_id}`,
    });
  }

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "document_verified",
    entityType: "student_document",
    entityId: id,
    previousValue: { verification_status: prev.verification_status },
    newValue: { verification_status: data.verification_status, rejection_reason: data.rejection_reason },
  });

  return NextResponse.json({ document: data });
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_delete_documents")) {
    return NextResponse.json({ error: "Permission denied: cannot delete documents" }, { status: 403 });
  }

  const { id } = await context.params;
  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("student_documents")
    .select("*")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 });

  const admin = createAdminClient();
  await admin.storage.from("student-documents").remove([doc.file_path]);

  const { error } = await supabase.from("student_documents").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "document_deleted",
    entityType: "student_document",
    entityId: id,
    previousValue: { file_name: doc.file_name, category: doc.category },
  });

  return NextResponse.json({ success: true });
}
