"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  Award,
  Bell,
  Clock,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  IndianRupee,
  Plus,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatDate, formatDateTime, formatINRFromPaise, ROLE_LABELS } from "@/lib/format";
import type { UserRole } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export interface DashboardPayload {
  role: UserRole;
  fullName: string;
  organizationName: string;
  canCreateUsers: boolean;
  canImportExcel: boolean;
  stats: {
    totalStudents: number;
    totalEnquiries: number;
    confirmedAdmissions: number;
    inProgressAdmissions: number;
    totalAdmissionPaise: number;
    collectedPaise: number;
    pendingPaise: number;
    totalCommissionPaise: number;
    commissionPaidPaise: number;
    commissionPendingPaise: number;
    netProfitPaise: number;
    activeUsers: number;
    teamSize: number;
  };
  monthlyTrends: Array<{ month: string; admissions: number; collectedRupees: number }>;
  collegeBreakdown: Array<{ name: string; count: number }>;
  topAgents: Array<{ name: string; userCode: string; admissions: number; collectedPaise: number }>;
  recentStudents: Array<{
    id: string;
    student_code: string;
    full_name: string;
    mobile: string;
    registered_at: string;
  }>;
  recentPayments: Array<{
    id: string;
    payment_code: string;
    amount_paise: number;
    payment_method: string;
    verification_status: string;
    payment_date: string;
    student_name: string;
  }>;
  upcomingReminders: Array<{
    id: string;
    admission_id: string;
    event_type: string;
    scheduled_for: string;
    pending_amount_paise: number;
    message: string | null;
  }>;
  overdueAdmissions: Array<{
    id: string;
    admission_code: string;
    student_name: string;
    pending_amount_paise: number;
    payment_due_date: string | null;
  }>;
  recentLogs: Array<{
    id: string;
    action: string;
    entity_type: string;
    created_at: string;
  }>;
  recentNotifications: Array<{
    id: string;
    title: string;
    message: string;
    created_at: string;
  }>;
}

const CARD_PASTEL_TINTS = [
  "bg-gradient-to-br from-white/95 to-[#eaf7ef]/90", // Soft Mint
  "bg-gradient-to-br from-white/95 to-[#e8f2fc]/90", // Ice Sky
  "bg-gradient-to-br from-white/95 to-[#efeafb]/90", // Soft Lavender
  "bg-gradient-to-br from-white/95 to-[#eef0fc]/90", // Soft Periwinkle
  "bg-gradient-to-br from-white/95 to-[#fcf0dd]/90", // Warm Peach Cream
  "bg-gradient-to-br from-white/95 to-[#e3f5ef]/90", // Seafoam Aqua
];

export function DashboardClient({ data }: { data: DashboardPayload }) {
  const { stats, role } = data;
  const isMain = role === "main_consultant" || role === "head";
  const isEmptyOrg = stats.totalStudents === 0 && stats.totalAdmissionPaise === 0;
  const [showDetailedSections, setShowDetailedSections] = useState(false);

  const collectionPct =
    stats.totalAdmissionPaise > 0
      ? Math.min(100, Math.round((stats.collectedPaise / stats.totalAdmissionPaise) * 100))
      : 0;
  const ringCircumference = 2 * Math.PI * 42;
  const ringOffset = ringCircumference - (collectionPct / 100) * ringCircumference;

  return (
    <div className="space-y-6 w-full">
      {/* Top 3-Column Bento matching reference pastel card style */}
      <div className="grid xl:grid-cols-12 gap-5">
        <Card className={`min-w-0 xl:col-span-5 ${CARD_PASTEL_TINTS[0]}`}>
          <CardContent className="p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className="h-13 w-13 sm:h-14 sm:w-14 rounded-full overflow-hidden border-2 border-white ring-2 ring-amber-200/80 shadow-sm shrink-0 bg-amber-50"
                  title="Sri Vinayagar"
                >
                  <Image
                    src="/images/vinayagar.jpg"
                    alt="Sri Vinayagar"
                    width={56}
                    height={56}
                    className="h-full w-full object-cover"
                    priority
                  />
                </div>
                <div className="min-w-0">
                  <h1 className="font-heading text-lg sm:text-xl font-bold text-[#181c24] truncate">
                    Welcome, {data.fullName}
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {ROLE_LABELS[role]} • {data.organizationName}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="default">
                  <Link href="/students/new">
                    <Plus className="h-3.5 w-3.5" /> Add Student
                  </Link>
                </Button>
                {data.canCreateUsers && (
                  <Button asChild size="sm" variant="outline">
                    <Link href="/users">
                      <UserPlus className="h-3.5 w-3.5" /> Add User
                    </Link>
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl border border-white bg-white/80 p-3.5 shadow-2xs">
                <p className="text-[11px] text-slate-500">Collection</p>
                <p className="font-heading text-xl font-bold text-emerald-700 mt-1">
                  {collectionPct}%
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {formatINRFromPaise(stats.collectedPaise)}
                </p>
              </div>
              <div className="rounded-2xl border border-white bg-white/80 p-3.5 shadow-2xs">
                <p className="text-[11px] text-slate-500">Admissions</p>
                <p className="font-heading text-xl font-bold text-[#181c24] mt-1">
                  {stats.confirmedAdmissions}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {stats.inProgressAdmissions} active
                </p>
              </div>
              <div className="rounded-2xl border border-white bg-white/80 p-3.5 shadow-2xs">
                <p className="text-[11px] text-slate-500">Students</p>
                <p className="font-heading text-xl font-bold text-[#181c24] mt-1">
                  {stats.totalStudents}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {stats.activeUsers} users
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className={`min-w-0 xl:col-span-4 ${CARD_PASTEL_TINTS[1]}`}>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-700" /> Upcoming Reminders
            </CardTitle>
            <Link href="/notifications" className="text-xs text-slate-600 hover:underline">
              View All →
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.upcomingReminders.length === 0 && data.overdueAdmissions.length === 0 ? (
              <div className="rounded-2xl bg-white/75 border border-white p-4 text-xs text-slate-500 text-center">
                No pending fee reminders right now.
              </div>
            ) : (
              <>
                {data.upcomingReminders.slice(0, 3).map((r) => (
                  <Link
                    key={r.id}
                    href={`/admissions/${r.admission_id}`}
                    className="flex items-center justify-between rounded-2xl bg-white/75 hover:bg-white px-3 py-2 text-xs transition-colors border border-white"
                  >
                    <span className="truncate pr-2 font-medium text-slate-700">
                      {r.message || r.event_type}
                    </span>
                    <Badge variant={r.event_type === "overdue" ? "destructive" : "warning"}>
                      {formatINRFromPaise(r.pending_amount_paise)}
                    </Badge>
                  </Link>
                ))}
                {data.overdueAdmissions.slice(0, 2).map((o) => (
                  <Link
                    key={o.id}
                    href={`/admissions/${o.id}`}
                    className="flex items-center justify-between rounded-2xl bg-rose-50/80 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-rose-700 truncate">
                      {o.student_name} • Due {formatDate(o.payment_due_date)}
                    </span>
                    <Badge variant="destructive">Overdue</Badge>
                  </Link>
                ))}
              </>
            )}
          </CardContent>
        </Card>

        <Card className={`min-w-0 xl:col-span-3 ${CARD_PASTEL_TINTS[2]}`}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm">Fee Collection</CardTitle>
            {isMain && (
              <Link href="/financials" className="text-xs text-slate-600 hover:underline">
                Details →
              </Link>
            )}
          </CardHeader>
          <CardContent className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 pt-1">
            <div className="relative h-24 w-24 shrink-0">
              <svg className="h-24 w-24 -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="9"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="#181c24"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-heading text-lg font-bold text-[#181c24]">
                  {collectionPct}%
                </span>
                <span className="text-[10px] text-slate-500">Collected</span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-500">
                  <span className="h-2 w-2 rounded-full bg-[#181c24]" /> Paid
                </span>
                <span className="font-semibold truncate">
                  {formatINRFromPaise(stats.collectedPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-500">
                  <span className="h-2 w-2 rounded-full bg-slate-300" /> Pending
                </span>
                <span className="font-semibold truncate">
                  {formatINRFromPaise(stats.pendingPaise)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-200/70">
                <span className="flex items-center gap-1.5 text-slate-500">
                  <span className="h-2 w-2 rounded-full bg-indigo-400" /> Total
                </span>
                <span className="font-semibold truncate">
                  {formatINRFromPaise(stats.totalAdmissionPaise)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {isEmptyOrg && (
        <Card className={CARD_PASTEL_TINTS[4]}>
          <CardContent className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="font-heading text-base font-semibold">
                Your consultancy workspace is ready
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Start by registering your first student, adding team members, or importing an Excel
                sheet.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="default">
                <Link href="/students/new">Add Student</Link>
              </Button>
              {data.canCreateUsers && (
                <Button asChild variant="outline">
                  <Link href="/users">Add User</Link>
                </Button>
              )}
              {data.canImportExcel && (
                <Button asChild variant="outline">
                  <Link href="/excel">Import Excel</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p className="text-xs font-medium text-slate-600">
          {showDetailedSections
            ? "Showing full financial breakdown, charts & activity"
            : "Compact overview (secondary sections hidden)"}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowDetailedSections((v) => !v)}
        >
          {showDetailedSections ? (
            <>
              <EyeOff className="h-3.5 w-3.5" /> Hide Details
            </>
          ) : (
            <>
              <Eye className="h-3.5 w-3.5" /> Show All Details
            </>
          )}
        </Button>
      </div>

      {showDetailedSections && (
        <>
          {isMain ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard title="Total Enquiries" value={String(stats.totalEnquiries)} icon={GraduationCap} tint={CARD_PASTEL_TINTS[0]} />
              <KpiCard title="Admissions In Progress" value={String(stats.inProgressAdmissions)} icon={TrendingUp} tint={CARD_PASTEL_TINTS[1]} />
              <KpiCard title="Total Admission Amount" value={formatINRFromPaise(stats.totalAdmissionPaise)} icon={IndianRupee} tint={CARD_PASTEL_TINTS[2]} />
              <KpiCard title="Total Collected" value={formatINRFromPaise(stats.collectedPaise)} icon={Wallet} accent="emerald" tint={CARD_PASTEL_TINTS[3]} />
              <KpiCard title="Pending Payments" value={formatINRFromPaise(stats.pendingPaise)} icon={Clock} accent="orange" tint={CARD_PASTEL_TINTS[4]} />
              <KpiCard title="Team Commissions" value={formatINRFromPaise(stats.totalCommissionPaise)} sub={`Pending: ${formatINRFromPaise(stats.commissionPendingPaise)}`} icon={Award} tint={CARD_PASTEL_TINTS[5]} />
              <KpiCard title="Commission Pending" value={formatINRFromPaise(stats.commissionPendingPaise)} icon={Award} accent="orange" tint={CARD_PASTEL_TINTS[0]} />
              <KpiCard title="Net Profit" value={formatINRFromPaise(stats.netProfitPaise)} sub="Collected − Commissions − Expenses" icon={TrendingUp} accent={stats.netProfitPaise >= 0 ? "emerald" : "red"} tint={CARD_PASTEL_TINTS[1]} />
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard title="My Students" value={String(stats.totalStudents)} icon={Users} tint={CARD_PASTEL_TINTS[0]} />
              <KpiCard title="My Total Admission Value" value={formatINRFromPaise(stats.totalAdmissionPaise)} icon={IndianRupee} tint={CARD_PASTEL_TINTS[1]} />
              <KpiCard title="My Collected Amount" value={formatINRFromPaise(stats.collectedPaise)} icon={Wallet} accent="emerald" tint={CARD_PASTEL_TINTS[2]} />
              <KpiCard title="My Pending Amount" value={formatINRFromPaise(stats.pendingPaise)} icon={Clock} accent="orange" tint={CARD_PASTEL_TINTS[3]} />
              <KpiCard title="My Commission" value={formatINRFromPaise(stats.totalCommissionPaise)} icon={Award} tint={CARD_PASTEL_TINTS[4]} />
              <KpiCard title="Commission Paid" value={formatINRFromPaise(stats.commissionPaidPaise)} icon={Wallet} accent="emerald" tint={CARD_PASTEL_TINTS[5]} />
              <KpiCard title="Commission Pending" value={formatINRFromPaise(stats.commissionPendingPaise)} icon={Clock} accent="orange" tint={CARD_PASTEL_TINTS[0]} />
            </div>
          )}

          <div className="grid lg:grid-cols-12 gap-6">
            <Card className={`min-w-0 lg:col-span-6 ${CARD_PASTEL_TINTS[1]}`}>
              <CardHeader>
                <CardTitle>Monthly Collection Growth</CardTitle>
              </CardHeader>
              <CardContent className="h-64">
                {data.monthlyTrends.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-500">
                    No monthly transaction data yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.monthlyTrends}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                      <XAxis dataKey="month" fontSize={12} />
                      <YAxis fontSize={12} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="collectedRupees"
                        name="Collected (₹)"
                        stroke="#475569"
                        fill="#cbd5e1"
                        fillOpacity={0.55}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className={`min-w-0 lg:col-span-6 ${CARD_PASTEL_TINTS[2]}`}>
              <CardHeader>
                <CardTitle>College-wise Admissions</CardTitle>
              </CardHeader>
              <CardContent className="h-64">
                {data.collegeBreakdown.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-500">
                    No college admission records yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.collegeBreakdown}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                      <XAxis dataKey="name" fontSize={12} />
                      <YAxis allowDecimals={false} fontSize={12} />
                      <Tooltip />
                      <Bar dataKey="count" name="Admissions" fill="#334155" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <Card className={`min-w-0 ${CARD_PASTEL_TINTS[0]}`}>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">Recent Student Registrations</CardTitle>
                <Link href="/students" className="text-xs text-slate-600 hover:underline">
                  View All →
                </Link>
              </CardHeader>
              <CardContent>
                {data.recentStudents.length === 0 ? (
                  <p className="text-sm text-slate-500">No students registered yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.recentStudents.map((s) => (
                      <Link
                        key={s.id}
                        href={`/students/${s.id}`}
                        className="flex items-center justify-between rounded-2xl bg-white/80 hover:bg-white p-3 text-sm transition-colors border border-white"
                      >
                        <div>
                          <p className="font-medium text-foreground">{s.full_name}</p>
                          <p className="text-xs text-slate-500">
                            {s.student_code} • {s.mobile}
                          </p>
                        </div>
                        <Badge variant="default">{formatDate(s.registered_at)}</Badge>
                      </Link>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className={`min-w-0 ${CARD_PASTEL_TINTS[4]}`}>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">Recent Payments</CardTitle>
                {isMain && (
                  <Link href="/payments" className="text-xs text-slate-600 hover:underline">
                    View Ledger →
                  </Link>
                )}
              </CardHeader>
              <CardContent>
                {data.recentPayments.length === 0 ? (
                  <p className="text-sm text-slate-500">No payments recorded yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.recentPayments.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-2xl bg-white/80 p-3 text-sm border border-white"
                      >
                        <div>
                          <p className="font-medium text-foreground">{p.student_name}</p>
                          <p className="text-xs text-slate-500">
                            {p.payment_code} • {p.payment_method.toUpperCase()}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-foreground">
                            {formatINRFromPaise(p.amount_paise)}
                          </p>
                          <Badge variant={p.verification_status === "verified" ? "success" : "warning"}>
                            {p.verification_status}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {isMain ? (
              <Card className={`min-w-0 lg:col-span-2 ${CARD_PASTEL_TINTS[5]}`}>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Activity className="h-4 w-4 text-slate-700" /> Top Agents & Recent Activity
                  </CardTitle>
                  <div className="flex gap-3">
                    {data.canImportExcel && (
                      <Link href="/excel" className="text-xs text-slate-700 hover:underline inline-flex items-center gap-1">
                        <FileSpreadsheet className="h-3.5 w-3.5" /> Excel Center
                      </Link>
                    )}
                    <Link href="/activity-logs" className="text-xs text-slate-700 hover:underline">
                      Audit Logs →
                    </Link>
                  </div>
                </CardHeader>
                <CardContent className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    {data.topAgents.length === 0 ? (
                      <p className="text-xs text-slate-500">No agent activity yet.</p>
                    ) : (
                      data.topAgents.map((a) => (
                        <div
                          key={a.userCode}
                          className="flex items-center justify-between rounded-2xl bg-white/80 p-2.5 text-xs border border-white"
                        >
                          <span className="font-medium">
                            {a.name} ({a.userCode})
                          </span>
                          <span>
                            {a.admissions} adm •{" "}
                            <strong className="text-emerald-700">
                              {formatINRFromPaise(a.collectedPaise)}
                            </strong>
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="space-y-2">
                    {data.recentLogs.length === 0 ? (
                      <p className="text-xs text-slate-500">No audit events recorded yet.</p>
                    ) : (
                      data.recentLogs.map((l) => (
                        <div
                          key={l.id}
                          className="flex items-center justify-between rounded-2xl bg-white/80 p-2.5 text-xs text-slate-500 border border-white"
                        >
                          <span>
                            <strong className="text-foreground">{l.action}</strong> ({l.entity_type})
                          </span>
                          <span>{formatDateTime(l.created_at)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card className={`lg:col-span-2 ${CARD_PASTEL_TINTS[3]}`}>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Bell className="h-4 w-4 text-slate-700" /> Recent Notifications
                  </CardTitle>
                  <Link href="/notifications" className="text-xs text-slate-600 hover:underline">
                    View All →
                  </Link>
                </CardHeader>
                <CardContent className="grid md:grid-cols-2 gap-3">
                  {data.recentNotifications.length === 0 ? (
                    <p className="text-sm text-slate-500">No notifications yet.</p>
                  ) : (
                    data.recentNotifications.map((n) => (
                      <div key={n.id} className="rounded-2xl bg-white/80 p-3 text-xs border border-white">
                        <p className="font-semibold text-foreground">{n.title}</p>
                        <p className="text-slate-500 mt-0.5">{n.message}</p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function KpiCard({
  title,
  value,
  sub,
  icon: Icon,
  accent,
  tint,
}: {
  title: string;
  value: string;
  sub?: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: "emerald" | "orange" | "red";
  tint: string;
}) {
  const valueColor =
    accent === "emerald"
      ? "text-emerald-700"
      : accent === "orange"
      ? "text-amber-700"
      : accent === "red"
      ? "text-rose-700"
      : "text-[#181c24]";

  return (
    <Card className={tint}>
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500">{title}</span>
          <div className="h-9 w-9 rounded-xl bg-white border border-slate-100 flex items-center justify-center shadow-2xs">
            <Icon className="h-4 w-4 text-slate-700" />
          </div>
        </div>
        <p className={`font-heading text-2xl font-bold mt-3 ${valueColor}`}>{value}</p>
        {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
      </CardContent>
    </Card>
  );
}
