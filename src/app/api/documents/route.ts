import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/jpg", "image/png"]);
const MAX_SIZE_BYTES = 10 * 1024 * 1024;

export async function GET(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const studentId = req.nextUrl.searchParams.get("studentId");
  const supabase = await createClient();

  let query = supabase
    .from("student_documents")
    .select("*, students(full_name, student_code)")
    .eq("organization_id", ctx.organization.id)
    .order("uploaded_at", { ascending: false });

  if (studentId) query = query.eq("student_id", studentId);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ documents: data ?? [] });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await req.formData();
  const studentId = String(formData.get("studentId") || "");
  const category = String(formData.get("category") || "");
  const files = formData.getAll("files") as File[];

  if (!studentId || !category || files.length === 0) {
    return NextResponse.json({ error: "Student, category, and at least one file are required" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: student } = await supabase
    .from("students")
    .select("id, full_name, main_consultant_id, assigned_head_id")
    .eq("id", studentId)
    .eq("organization_id", ctx.organization.id)
    .single();

  if (!student) {
    return NextResponse.json({ error: "Student not found or access denied" }, { status: 404 });
  }

  const admin = createAdminClient();
  const uploadedRecords = [];

  for (const file of files) {
    if (!ALLOWED_MIME.has(file.type)) {
      return NextResponse.json(
        { error: `Unsupported file type (${file.name}). Allowed: PDF, JPG, JPEG, PNG.` },
        { status: 400 }
      );
    }
    if (file.size <= 0 || file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: `File ${file.name} exceeds 10MB limit.` },
        { status: 400 }
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const filePath = `${ctx.organization.id}/${student.id}/${crypto.randomUUID()}-${safeName}`;
    const arrayBuffer = await file.arrayBuffer();

    const { error: uploadError } = await admin.storage
      .from("student-documents")
      .upload(filePath, Buffer.from(arrayBuffer), {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 });
    }

    const { data: docRow, error: dbError } = await supabase
      .from("student_documents")
      .insert({
        organization_id: ctx.organization.id,
        student_id: student.id,
        category,
        file_name: file.name,
        file_path: filePath,
        mime_type: file.type,
        file_size_bytes: file.size,
        uploaded_by: ctx.userId,
      })
      .select()
      .single();

    if (dbError || !docRow) {
      await admin.storage.from("student-documents").remove([filePath]);
      return NextResponse.json({ error: dbError?.message || "Failed to save document metadata" }, { status: 400 });
    }

    uploadedRecords.push(docRow);
  }

  const notifyIds = Array.from(
    new Set([student.main_consultant_id, student.assigned_head_id].filter((x): x is string => Boolean(x) && x !== ctx.userId))
  );

  if (notifyIds.length > 0) {
    await admin.from("notifications").insert(
      notifyIds.map((uid) => ({
        organization_id: ctx.organization.id,
        user_id: uid,
        type: "document_uploaded",
        title: "Student Document Uploaded",
        message: `${uploadedRecords.length} document(s) uploaded for ${student.full_name}.`,
        entity_type: "student",
        entity_id: student.id,
        action_url: `/documents?studentId=${student.id}`,
      }))
    );
  }

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "document_uploaded",
    entityType: "student_document",
    entityId: uploadedRecords[0]?.id,
    newValue: { studentId, category, count: uploadedRecords.length },
  });

  return NextResponse.json({ documents: uploadedRecords });
}
