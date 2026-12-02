import { requireActiveUser, hasUserPermission, isHeadOrConsultant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { paiseToRupees } from "@/lib/format";
import { DashboardClient, type DashboardPayload } from "@/components/dashboard/dashboard-client";

export default async function DashboardPage() {
  const ctx = await requireActiveUser();
  const supabase = await createClient();
  const orgId = ctx.organization.id;
  const isMain = isHeadOrConsultant(ctx);

  const [
    { data: students },
    { data: admissions },
    { data: payments },
    { data: commissions },
    { data: expenses },
    { data: profiles },
    { data: reminders },
    { data: notifications },
    { data: logs },
  ] = await Promise.all([
    supabase
      .from("students")
      .select("id, student_code, full_name, mobile, registered_at")
      .eq("organization_id", orgId)
      .order("registered_at", { ascending: false }),
    supabase
      .from("admissions")
      .select(
        "id, admission_code, status, total_amount_paise, received_amount_paise, pending_amount_paise, payment_due_date, application_date, assigned_agent_id, students(full_name), colleges(name)"
      )
      .eq("organization_id", orgId),
    supabase
      .from("payments")
      .select(
        "id, payment_code, amount_paise, payment_method, verification_status, payment_date, students(full_name)"
      )
      .eq("organization_id", orgId)
      .order("payment_date", { ascending: false })
      .limit(6),
    supabase
      .from("commissions")
      .select("commission_amount_paise, status, beneficiary_user_id")
      .eq("organization_id", orgId),
    supabase
      .from("expenses")
      .select("amount_paise")
      .eq("organization_id", orgId)
      .eq("approval_status", "approved"),
    supabase
      .from("profiles")
      .select("id, full_name, user_code, is_active")
      .eq("organization_id", orgId),
    supabase
      .from("payment_reminders")
      .select("id, admission_id, event_type, scheduled_for, pending_amount_paise, message")
      .eq("organization_id", orgId)
      .order("scheduled_for", { ascending: false })
      .limit(5),
    supabase
      .from("notifications")
      .select("id, title, message, created_at")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(5),
    isMain
      ? supabase
          .from("activity_logs")
          .select("id, action, entity_type, created_at")
          .eq("organization_id", orgId)
          .order("created_at", { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [] }),
  ]);

  const activeAdmissions = (admissions ?? []).filter(
    (a) => a.status !== "cancelled" && a.status !== "rejected"
  );
  const confirmedCount = activeAdmissions.filter((a) =>
    ["admission_confirmed", "payment_pending", "completed"].includes(a.status)
  ).length;
  const enquiriesCount = activeAdmissions.filter((a) => a.status === "new_enquiry").length;
  const inProgressCount = activeAdmissions.filter((a) =>
    [
      "contacted",
      "interested",
      "documents_pending",
      "application_submitted",
      "under_review",
    ].includes(a.status)
  ).length;

  const totalAdmissionPaise = activeAdmissions.reduce(
    (s, a) => s + Number(a.total_amount_paise),
    0
  );
  const collectedPaise = activeAdmissions.reduce(
    (s, a) => s + Number(a.received_amount_paise),
    0
  );
  const pendingPaise = activeAdmissions.reduce((s, a) => s + Number(a.pending_amount_paise), 0);

  const validCommissions = (commissions ?? []).filter((c) => c.status !== "cancelled");
  const totalCommissionPaise = validCommissions.reduce(
    (s, c) => s + Number(c.commission_amount_paise),
    0
  );
  const commissionPaidPaise = validCommissions
    .filter((c) => c.status === "paid")
    .reduce((s, c) => s + Number(c.commission_amount_paise), 0);
  const commissionPendingPaise = validCommissions
    .filter((c) => c.status === "pending" || c.status === "approved")
    .reduce((s, c) => s + Number(c.commission_amount_paise), 0);

  const totalExpensesPaise = (expenses ?? []).reduce((s, e) => s + Number(e.amount_paise), 0);
  const netProfitPaise = collectedPaise - totalCommissionPaise - totalExpensesPaise;

  // Monthly trend aggregation
  const monthMap = new Map<string, { month: string; admissions: number; collectedRupees: number }>();
  activeAdmissions.forEach((a) => {
    const m = (a.application_date || "").slice(0, 7);
    if (!m) return;
    const cur = monthMap.get(m) || { month: m, admissions: 0, collectedRupees: 0 };
    cur.admissions += 1;
    cur.collectedRupees += paiseToRupees(a.received_amount_paise);
    monthMap.set(m, cur);
  });

  // College breakdown
  const collegeMap = new Map<string, number>();
  activeAdmissions.forEach((a) => {
    const colRel = Array.isArray(a.colleges) ? a.colleges[0] : a.colleges;
    const name = colRel?.name || "Unassigned";
    collegeMap.set(name, (collegeMap.get(name) ?? 0) + 1);
  });

  // Agent performance
  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
  const agentStats = new Map<string, { name: string; userCode: string; admissions: number; collectedPaise: number }>();
  activeAdmissions.forEach((a) => {
    const p = profileMap.get(a.assigned_agent_id);
    if (!p) return;
    const cur = agentStats.get(p.id) || {
      name: p.full_name,
      userCode: p.user_code,
      admissions: 0,
      collectedPaise: 0,
    };
    cur.admissions += 1;
    cur.collectedPaise += Number(a.received_amount_paise);
    agentStats.set(p.id, cur);
  });

  const todayStr = new Date().toISOString().slice(0, 10);
  const overdueAdmissions = activeAdmissions
    .filter((a) => a.pending_amount_paise > 0 && a.payment_due_date && a.payment_due_date < todayStr)
    .slice(0, 5)
    .map((a) => {
      const st = Array.isArray(a.students) ? a.students[0] : a.students;
      return {
        id: a.id,
        admission_code: a.admission_code,
        student_name: st?.full_name || "Student",
        pending_amount_paise: a.pending_amount_paise,
        payment_due_date: a.payment_due_date,
      };
    });

  const payload: DashboardPayload = {
    role: ctx.profile.role,
    fullName: ctx.profile.full_name,
    organizationName: ctx.organization.name,
    canCreateUsers: hasUserPermission(ctx, "can_create_subordinates"),
    canImportExcel: hasUserPermission(ctx, "can_import_excel"),
    stats: {
      totalStudents: (students ?? []).length,
      totalEnquiries: enquiriesCount,
      confirmedAdmissions: confirmedCount,
      inProgressAdmissions: inProgressCount,
      totalAdmissionPaise,
      collectedPaise,
      pendingPaise,
      totalCommissionPaise,
      commissionPaidPaise,
      commissionPendingPaise,
      netProfitPaise,
      activeUsers: (profiles ?? []).filter((p) => p.is_active).length,
      teamSize: Math.max(0, (profiles ?? []).length - 1),
    },
    monthlyTrends: Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
    collegeBreakdown: Array.from(collegeMap.entries()).map(([name, count]) => ({ name, count })),
    topAgents: Array.from(agentStats.values())
      .sort((a, b) => b.collectedPaise - a.collectedPaise)
      .slice(0, 5),
    recentStudents: (students ?? []).slice(0, 5),
    recentPayments: (payments ?? []).map((p) => {
      const st = Array.isArray(p.students) ? p.students[0] : p.students;
      return {
        id: p.id,
        payment_code: p.payment_code,
        amount_paise: p.amount_paise,
        payment_method: p.payment_method,
        verification_status: p.verification_status,
        payment_date: p.payment_date,
        student_name: st?.full_name || "Student",
      };
    }),
    upcomingReminders: reminders ?? [],
    overdueAdmissions,
    recentLogs: logs ?? [],
    recentNotifications: notifications ?? [],
  };

  return <DashboardClient data={payload} />;
}
