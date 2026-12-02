import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

interface ParsedStudentRow {
  rowNumber: number;
  full_name: string;
  mobile: string;
  whatsapp_number: string | null;
  email: string | null;
  date_of_birth: string | null;
  gender: string | null;
  parent_name: string | null;
  parent_contact: string | null;
  address: string | null;
  district: string | null;
  state: string | null;
  pin_code: string | null;
  tenth_marks: string | null;
  twelfth_marks: string | null;
  education_board: string | null;
  passing_year: number | null;
  referral_source: string | null;
  valid: boolean;
  isDuplicate: boolean;
  errors: string[];
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

async function extractRowsFromFile(file: File): Promise<{
  fileType: "xlsx" | "csv";
  rawRows: Array<Record<string, string>>;
}> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".csv")) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return { fileType: "csv", rawRows: [] };
    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
    const rawRows = lines.slice(1).map((line) => {
      const vals = parseCsvLine(line);
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        obj[h] = vals[i] ?? "";
      });
      return obj;
    });
    return { fileType: "csv", rawRows };
  }

  const workbook = new ExcelJS.Workbook();
  const arrBuf = await file.arrayBuffer();
  await workbook.xlsx.load(arrBuf);
  const sheet = workbook.worksheets[0];
  if (!sheet) return { fileType: "xlsx", rawRows: [] };

  const headers: string[] = [];
  const rawRows: Array<Record<string, string>> = [];

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      row.eachCell((cell, colNumber) => {
        headers[colNumber] = String(cell.value ?? "").toLowerCase().trim();
      });
      return;
    }
    const obj: Record<string, string> = {};
    let hasAny = false;
    row.eachCell((cell, colNumber) => {
      const key = headers[colNumber];
      if (!key) return;
      const val = cell.text ?? String(cell.value ?? "");
      if (val.trim()) hasAny = true;
      obj[key] = val.trim();
    });
    if (hasAny) rawRows.push(obj);
  });

  return { fileType: "xlsx", rawRows };
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_import_excel")) {
    return NextResponse.json({ error: "Permission denied: cannot import Excel" }, { status: 403 });
  }

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  const mode = String(formData.get("mode") || "preview");

  if (!file) {
    return NextResponse.json({ error: "Upload an XLSX or CSV file" }, { status: 400 });
  }

  const { fileType, rawRows } = await extractRowsFromFile(file);
  const admin = createAdminClient();
  const { data: existingStudents } = await admin
    .from("students")
    .select("mobile")
    .eq("organization_id", ctx.organization.id);

  const existingMobiles = new Set((existingStudents ?? []).map((s) => s.mobile.trim()));
  const seenInFile = new Set<string>();

  const rows: ParsedStudentRow[] = rawRows.map((raw, idx) => {
    const errors: string[] = [];
    const fullName = (raw.full_name || "").trim();
    const mobile = (raw.mobile || "").trim();
    const email = (raw.email || "").trim() || null;
    const passingYear = raw.passing_year ? parseInt(raw.passing_year, 10) : null;
    const genderRaw = (raw.gender || "").toLowerCase().trim();
    const validGender = ["male", "female", "other", "prefer_not_to_say"].includes(genderRaw)
      ? genderRaw
      : null;

    if (fullName.length < 2) errors.push("full_name is required (min 2 chars)");
    if (mobile.length < 8) errors.push("mobile is required (min 8 chars)");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("invalid email format");

    const isDuplicate =
      Boolean(mobile) && (existingMobiles.has(mobile) || seenInFile.has(mobile));
    if (isDuplicate) errors.push("duplicate mobile number");
    if (mobile) seenInFile.add(mobile);

    return {
      rowNumber: idx + 2,
      full_name: fullName,
      mobile,
      whatsapp_number: (raw.whatsapp_number || "").trim() || mobile || null,
      email,
      date_of_birth: (raw.date_of_birth || "").trim() || null,
      gender: validGender,
      parent_name: (raw.parent_name || "").trim() || null,
      parent_contact: (raw.parent_contact || "").trim() || null,
      address: (raw.address || "").trim() || null,
      district: (raw.district || "").trim() || null,
      state: (raw.state || "").trim() || null,
      pin_code: (raw.pin_code || "").trim() || null,
      tenth_marks: (raw.tenth_marks || "").trim() || null,
      twelfth_marks: (raw.twelfth_marks || "").trim() || null,
      education_board: (raw.education_board || "").trim() || null,
      passing_year: Number.isNaN(passingYear) ? null : passingYear,
      referral_source: (raw.referral_source || "").trim() || "Excel Import",
      valid: errors.length === 0,
      isDuplicate,
      errors,
    };
  });

  if (mode === "preview") {
    return NextResponse.json({
      fileType,
      totalRows: rows.length,
      validCount: rows.filter((r) => r.valid).length,
      invalidCount: rows.filter((r) => !r.valid).length,
      duplicateCount: rows.filter((r) => r.isDuplicate).length,
      rows,
    });
  }

  // Commit valid rows
  const supabase = await createClient();
  const { data: hierarchyRow } = await admin
    .from("user_hierarchy")
    .select("root_consultant_id, path")
    .eq("user_id", ctx.userId)
    .single();

  let assignedHeadId: string | null = null;
  if (hierarchyRow?.path && hierarchyRow.path.length > 0) {
    const { data: ancestors } = await admin
      .from("profiles")
      .select("id, role")
      .in("id", hierarchyRow.path);
    assignedHeadId =
      (ancestors ?? []).find((a) => a.role === "head" || a.role === "manager")?.id ?? null;
  }

  const mainConsultantId = hierarchyRow?.root_consultant_id ?? ctx.userId;

  let successCount = 0;
  let failureCount = 0;
  const duplicateCount = rows.filter((r) => r.isDuplicate).length;
  const errorSummary: Array<{ row: number; errors: string[] }> = [];

  for (const r of rows) {
    if (!r.valid) {
      failureCount += 1;
      errorSummary.push({ row: r.rowNumber, errors: r.errors });
      continue;
    }
    const { error } = await supabase.from("students").insert({
      organization_id: ctx.organization.id,
      student_code: "",
      full_name: r.full_name,
      mobile: r.mobile,
      whatsapp_number: r.whatsapp_number,
      email: r.email,
      date_of_birth: r.date_of_birth,
      gender: r.gender,
      parent_name: r.parent_name,
      parent_contact: r.parent_contact,
      address: r.address,
      district: r.district,
      state: r.state,
      pin_code: r.pin_code,
      tenth_marks: r.tenth_marks,
      twelfth_marks: r.twelfth_marks,
      education_board: r.education_board,
      passing_year: r.passing_year,
      original_referral_user_id: ctx.userId,
      assigned_agent_id: ctx.userId,
      assigned_head_id: assignedHeadId,
      main_consultant_id: mainConsultantId,
      owner_user_id: ctx.userId,
      referral_source: r.referral_source,
      created_by: ctx.userId,
    });
    if (error) {
      failureCount += 1;
      errorSummary.push({ row: r.rowNumber, errors: [error.message] });
    } else {
      successCount += 1;
    }
  }

  const { data: job } = await supabase
    .from("import_jobs")
    .insert({
      organization_id: ctx.organization.id,
      uploaded_by: ctx.userId,
      file_name: file.name,
      file_type: fileType,
      total_rows: rows.length,
      success_count: successCount,
      failure_count: failureCount,
      duplicate_count: duplicateCount,
      status: "completed",
      error_summary: errorSummary,
      completed_at: new Date().toISOString(),
    })
    .select()
    .single();

  await admin.from("notifications").insert({
    organization_id: ctx.organization.id,
    user_id: ctx.userId,
    type: "excel_import_completed",
    title: "Excel Import Completed",
    message: `Imported ${successCount} of ${rows.length} student rows (${failureCount} skipped/failed).`,
    entity_type: "import_job",
    entity_id: job?.id ?? null,
    action_url: "/excel",
  });

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "excel_import_completed",
    entityType: "import_job",
    entityId: job?.id,
    newValue: { fileName: file.name, successCount, failureCount, duplicateCount },
  });

  return NextResponse.json({
    job,
    successCount,
    failureCount,
    duplicateCount,
    errorSummary,
  });
}
