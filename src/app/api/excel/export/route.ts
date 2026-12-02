import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { paiseToRupees } from "@/lib/format";

export async function GET(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_export_reports") && ctx.profile.role !== "main_consultant") {
    return NextResponse.json({ error: "Permission denied: cannot export reports" }, { status: 403 });
  }

  const reportType = req.nextUrl.searchParams.get("type") || "students";
  const format = req.nextUrl.searchParams.get("format") || "xlsx";
  const from = req.nextUrl.searchParams.get("from");
  const to = req.nextUrl.searchParams.get("to");

  const supabase = await createClient();
  let headers: string[] = [];
  let rows: Array<Array<string | number>> = [];

  if (reportType === "students" || reportType === "head_wise" || reportType === "agent_wise") {
    const { data } = await supabase
      .from("students")
      .select(
        "student_code, full_name, mobile, email, district, state, referral_source, registered_at, assigned_agent_id, assigned_head_id"
      )
      .eq("organization_id", ctx.organization.id)
      .order("registered_at", { ascending: false });

    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, user_code")
      .eq("organization_id", ctx.organization.id);
    const pMap = new Map((profiles ?? []).map((p) => [p.id, `${p.full_name} (${p.user_code})`]));

    headers = [
      "Student Code",
      "Full Name",
      "Mobile",
      "Email",
      "District",
      "State",
      "Assigned Head",
      "Assigned Agent",
      "Referral Source",
      "Registered At",
    ];
    rows = (data ?? []).map((s) => [
      s.student_code,
      s.full_name,
      s.mobile,
      s.email || "",
      s.district || "",
      s.state || "",
      s.assigned_head_id ? pMap.get(s.assigned_head_id) || "" : "",
      pMap.get(s.assigned_agent_id) || "",
      s.referral_source || "",
      s.registered_at.slice(0, 10),
    ]);
  } else if (
    reportType === "admissions" ||
    reportType === "college_wise" ||
    reportType === "course_wise" ||
    reportType === "pending_payments" ||
    reportType === "overdue_payments"
  ) {
    let query = supabase
      .from("admissions")
      .select(
        "admission_code, status, academic_year, application_date, payment_due_date, total_amount_paise, received_amount_paise, pending_amount_paise, payment_status, students(full_name, student_code), colleges(name), courses(name)"
      )
      .eq("organization_id", ctx.organization.id)
      .order("application_date", { ascending: false });

    if (reportType === "pending_payments") query = query.gt("pending_amount_paise", 0);
    if (reportType === "overdue_payments") {
      query = query.gt("pending_amount_paise", 0).lt("payment_due_date", new Date().toISOString().slice(0, 10));
    }
    if (from) query = query.gte("application_date", from);
    if (to) query = query.lte("application_date", to);

    const { data } = await query;
    headers = [
      "Admission Code",
      "Student",
      "College",
      "Course",
      "Academic Year",
      "Status",
      "Total Amount (INR)",
      "Received (INR)",
      "Pending (INR)",
      "Payment Status",
      "Due Date",
    ];
    rows = (data ?? []).map((a) => {
      const st = Array.isArray(a.students) ? a.students[0] : a.students;
      const col = Array.isArray(a.colleges) ? a.colleges[0] : a.colleges;
      const crs = Array.isArray(a.courses) ? a.courses[0] : a.courses;
      return [
        a.admission_code,
        `${st?.full_name || ""} (${st?.student_code || ""})`,
        col?.name || "",
        crs?.name || "",
        a.academic_year,
        a.status,
        paiseToRupees(a.total_amount_paise),
        paiseToRupees(a.received_amount_paise),
        paiseToRupees(a.pending_amount_paise),
        a.payment_status,
        a.payment_due_date || "",
      ];
    });
  } else if (reportType === "payments") {
    const { data } = await supabase
      .from("payments")
      .select(
        "payment_code, amount_paise, payment_date, payment_method, transaction_reference, verification_status, students(full_name), admissions(admission_code)"
      )
      .eq("organization_id", ctx.organization.id)
      .order("payment_date", { ascending: false });

    headers = [
      "Payment Code",
      "Student",
      "Admission Code",
      "Amount (INR)",
      "Method",
      "Reference",
      "Verification Status",
      "Payment Date",
    ];
    rows = (data ?? []).map((p) => {
      const st = Array.isArray(p.students) ? p.students[0] : p.students;
      const adm = Array.isArray(p.admissions) ? p.admissions[0] : p.admissions;
      return [
        p.payment_code,
        st?.full_name || "",
        adm?.admission_code || "",
        paiseToRupees(p.amount_paise),
        p.payment_method,
        p.transaction_reference || "",
        p.verification_status,
        p.payment_date.slice(0, 10),
      ];
    });
  } else if (reportType === "commissions") {
    const { data } = await supabase
      .from("commissions")
      .select(
        "commission_code, beneficiary_role, commission_amount_paise, status, payout_reference, paid_at, students(full_name), admissions(admission_code)"
      )
      .eq("organization_id", ctx.organization.id)
      .order("created_at", { ascending: false });

    headers = [
      "Commission Code",
      "Role",
      "Student",
      "Admission Code",
      "Amount (INR)",
      "Status",
      "Payout Ref",
      "Paid Date",
    ];
    rows = (data ?? []).map((c) => {
      const st = Array.isArray(c.students) ? c.students[0] : c.students;
      const adm = Array.isArray(c.admissions) ? c.admissions[0] : c.admissions;
      return [
        c.commission_code,
        c.beneficiary_role,
        st?.full_name || "",
        adm?.admission_code || "",
        paiseToRupees(c.commission_amount_paise),
        c.status,
        c.payout_reference || "",
        c.paid_at ? c.paid_at.slice(0, 10) : "",
      ];
    });
  } else if (reportType === "expenses") {
    const { data } = await supabase
      .from("expenses")
      .select("expense_code, category, amount_paise, expense_date, description, approval_status")
      .eq("organization_id", ctx.organization.id)
      .order("expense_date", { ascending: false });

    headers = ["Expense Code", "Category", "Amount (INR)", "Date", "Description", "Status"];
    rows = (data ?? []).map((e) => [
      e.expense_code,
      e.category,
      paiseToRupees(e.amount_paise),
      e.expense_date,
      e.description,
      e.approval_status,
    ]);
  }

  if (format === "csv") {
    const csvLines = [headers, ...rows].map((row) =>
      row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(",")
    );
    return new NextResponse(csvLines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="admitflow-${reportType}.csv"`,
      },
    });
  }

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Report");
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0B1B36" },
  };
  rows.forEach((r) => sheet.addRow(r));
  sheet.columns.forEach((c) => {
    c.width = 20;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="admitflow-${reportType}.xlsx"`,
    },
  });
}
