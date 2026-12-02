"use client";

import { useMemo, useState } from "react";
import { Download, FileText } from "lucide-react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ADMISSION_STATUS_LABELS, formatDate, formatINRFromPaise, paiseToRupees } from "@/lib/format";
import type { AdmissionStatus } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface ReportAdmissionRow {
  id: string;
  admission_code: string;
  application_date: string;
  status: AdmissionStatus;
  payment_status: string;
  total_amount_paise: number;
  received_amount_paise: number;
  pending_amount_paise: number;
  assigned_agent_id: string;
  assigned_head_id: string | null;
  college_id: string;
  course_id: string;
  students?: { full_name: string; student_code: string } | null;
  colleges?: { name: string } | null;
  courses?: { name: string } | null;
}

export function ReportsClient({
  admissions,
  colleges,
  courses,
  team,
  organizationName,
  totalExpensesPaise,
  totalCommissionsPaise,
  docVerifiedCount,
  docPendingCount,
}: {
  admissions: ReportAdmissionRow[];
  colleges: Array<{ id: string; name: string }>;
  courses: Array<{ id: string; name: string }>;
  team: Array<{ id: string; full_name: string; role: string }>;
  organizationName: string;
  totalExpensesPaise: number;
  totalCommissionsPaise: number;
  docVerifiedCount: number;
  docPendingCount: number;
}) {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [collegeId, setCollegeId] = useState("all");
  const [courseId, setCourseId] = useState("all");
  const [agentId, setAgentId] = useState("all");
  const [headId, setHeadId] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [payStatus, setPayStatus] = useState("all");

  const filtered = useMemo(() => {
    return admissions.filter((a) => {
      if (fromDate && a.application_date < fromDate) return false;
      if (toDate && a.application_date > toDate) return false;
      if (collegeId !== "all" && a.college_id !== collegeId) return false;
      if (courseId !== "all" && a.course_id !== courseId) return false;
      if (agentId !== "all" && a.assigned_agent_id !== agentId) return false;
      if (headId !== "all" && a.assigned_head_id !== headId) return false;
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (payStatus !== "all" && a.payment_status !== payStatus) return false;
      return true;
    });
  }, [admissions, fromDate, toDate, collegeId, courseId, agentId, headId, statusFilter, payStatus]);

  const totalPaise = filtered.reduce((s, a) => s + a.total_amount_paise, 0);
  const receivedPaise = filtered.reduce((s, a) => s + a.received_amount_paise, 0);
  const pendingPaise = filtered.reduce((s, a) => s + a.pending_amount_paise, 0);
  const netProfitPaise = receivedPaise - totalCommissionsPaise - totalExpensesPaise;

  const collegeChartData = useMemo(() => {
    const map = new Map<string, { name: string; admissions: number; collected: number }>();
    filtered.forEach((a) => {
      const key = a.colleges?.name || "Unknown";
      const cur = map.get(key) || { name: key, admissions: 0, collected: 0 };
      cur.admissions += 1;
      cur.collected += paiseToRupees(a.received_amount_paise);
      map.set(key, cur);
    });
    return Array.from(map.values());
  }, [filtered]);

  function exportPdf() {
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(16);
    doc.text(`${organizationName} — Business Analytics Report`, 14, 16);
    doc.setFontSize(10);
    doc.text(
      `Records: ${filtered.length} | Total: INR ${paiseToRupees(totalPaise).toLocaleString("en-IN")} | Collected: INR ${paiseToRupees(receivedPaise).toLocaleString("en-IN")} | Pending: INR ${paiseToRupees(pendingPaise).toLocaleString("en-IN")}`,
      14,
      24
    );

    autoTable(doc, {
      startY: 30,
      head: [["Admission", "Student", "College", "Course", "Status", "Total (INR)", "Received (INR)", "Pending (INR)", "Date"]],
      body: filtered.map((a) => [
        a.admission_code,
        a.students?.full_name || "—",
        a.colleges?.name || "—",
        a.courses?.name || "—",
        ADMISSION_STATUS_LABELS[a.status],
        paiseToRupees(a.total_amount_paise),
        paiseToRupees(a.received_amount_paise),
        paiseToRupees(a.pending_amount_paise),
        a.application_date,
      ]),
    });

    doc.save("admitflow-analytics-report.pdf");
  }

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <Card>
        <CardContent className="p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <Label className="text-xs">From Date</Label>
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">To Date</Label>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Head</Label>
            <Select value={headId} onChange={(e) => setHeadId(e.target.value)}>
              <option value="all">All Heads</option>
              {team
                .filter((t) => t.role === "head" || t.role === "manager")
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Agent</Label>
            <Select value={agentId} onChange={(e) => setAgentId(e.target.value)}>
              <option value="all">All Agents</option>
              {team.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">College</Label>
            <Select value={collegeId} onChange={(e) => setCollegeId(e.target.value)}>
              <option value="all">All Colleges</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Course</Label>
            <Select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="all">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Admission Status</Label>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              {Object.entries(ADMISSION_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Payment Status</Label>
            <Select value={payStatus} onChange={(e) => setPayStatus(e.target.value)}>
              <option value="all">All Payment States</option>
              <option value="paid">Paid</option>
              <option value="partial">Partial</option>
              <option value="unpaid">Unpaid</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Summary & Export Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-3 text-sm">
          <Badge variant="default">Filtered Records: {filtered.length}</Badge>
          <Badge variant="success">Docs Verified: {docVerifiedCount}</Badge>
          <Badge variant="warning">Docs Pending: {docPendingCount}</Badge>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportPdf}>
            <FileText className="h-4 w-4" /> Export PDF
          </Button>
          <Button asChild variant="accent">
            <a
              href={`/api/excel/export?type=admissions&format=xlsx&from=${fromDate}&to=${toDate}`}
            >
              <Download className="h-4 w-4" /> Export Excel (.xlsx)
            </a>
          </Button>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Admission Value</p>
            <p className="font-heading text-2xl font-bold mt-1">{formatINRFromPaise(totalPaise)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Collected</p>
            <p className="font-heading text-2xl font-bold text-emerald-600 mt-1">
              {formatINRFromPaise(receivedPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Pending Receivables</p>
            <p className="font-heading text-2xl font-bold text-orange-600 mt-1">
              {formatINRFromPaise(pendingPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Net Profit (After Commissions & Expenses)</p>
            <p className="font-heading text-2xl font-bold mt-1">
              {formatINRFromPaise(netProfitPaise)}
            </p>
          </CardContent>
        </Card>
      </div>

      {collegeChartData.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>College-wise Collections (INR)</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={collegeChartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="name" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Bar dataKey="collected" fill="#7c3aed" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      <div className="md:hidden space-y-3">
        {filtered.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              No records match the selected filters.
            </CardContent>
          </Card>
        ) : (
          filtered.map((a) => (
            <Card key={a.id}>
              <CardContent className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-muted-foreground">{a.admission_code}</p>
                    <p className="font-heading font-semibold truncate">{a.students?.full_name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {a.colleges?.name} • {a.courses?.name}
                    </p>
                  </div>
                  <Badge variant="accent">{ADMISSION_STATUS_LABELS[a.status]}</Badge>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200/70 bg-white/70 p-2.5 text-xs">
                  <div>
                    <p className="text-muted-foreground">Total</p>
                    <p className="font-semibold">{formatINRFromPaise(a.total_amount_paise)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Paid</p>
                    <p className="font-semibold text-emerald-600">
                      {formatINRFromPaise(a.received_amount_paise)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Pending</p>
                    <p className="font-semibold text-orange-600">
                      {formatINRFromPaise(a.pending_amount_paise)}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Applied: {formatDate(a.application_date)}
                </p>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <div className="hidden md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Admission</TableHead>
            <TableHead>Student</TableHead>
            <TableHead>College & Course</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Total</TableHead>
            <TableHead>Received</TableHead>
            <TableHead>Pending</TableHead>
            <TableHead>Application Date</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.length === 0 ? (
            <TableRow>
              <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                No records match the selected filters.
              </TableCell>
            </TableRow>
          ) : (
            filtered.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-mono text-xs">{a.admission_code}</TableCell>
                <TableCell>{a.students?.full_name}</TableCell>
                <TableCell className="text-xs">
                  {a.colleges?.name} • {a.courses?.name}
                </TableCell>
                <TableCell>
                  <Badge variant="accent">{ADMISSION_STATUS_LABELS[a.status]}</Badge>
                </TableCell>
                <TableCell>{formatINRFromPaise(a.total_amount_paise)}</TableCell>
                <TableCell className="text-emerald-600">
                  {formatINRFromPaise(a.received_amount_paise)}
                </TableCell>
                <TableCell className="text-orange-600">
                  {formatINRFromPaise(a.pending_amount_paise)}
                </TableCell>
                <TableCell className="text-xs">{formatDate(a.application_date)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      </div>
    </div>
  );
}
