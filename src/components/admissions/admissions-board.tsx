"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GraduationCap, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { ADMISSION_STATUS_LABELS, formatDate, formatINRFromPaise, paiseToRupees, rupeesToPaise } from "@/lib/format";
import type { AdmissionStatus, College, Course } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface AdmissionRow {
  id: string;
  admission_code: string;
  status: AdmissionStatus;
  academic_year: string;
  application_date: string;
  payment_due_date: string | null;
  total_amount_paise: number;
  received_amount_paise: number;
  pending_amount_paise: number;
  payment_status: string;
  students?: { id: string; full_name: string; student_code: string; mobile: string } | null;
  colleges?: { name: string } | null;
  courses?: { name: string } | null;
}

export function AdmissionsBoard({
  admissions,
  students,
  colleges,
  courses,
}: {
  admissions: AdmissionRow[];
  students: Array<{ id: string; full_name: string; student_code: string }>;
  colleges: College[];
  courses: Course[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    student_id: students[0]?.id || "",
    college_id: colleges[0]?.id || "",
    course_id: courses[0]?.id || "",
    academic_year: "2026-2027",
    admission_type: "regular",
    status: "new_enquiry" as AdmissionStatus,
    feeRupees: courses[0] ? String(paiseToRupees(courses[0].course_fee_paise)) : "0",
    payment_due_date: "",
  });

  const filtered = admissions.filter((a) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      a.admission_code.toLowerCase().includes(q) ||
      (a.students?.full_name || "").toLowerCase().includes(q) ||
      (a.colleges?.name || "").toLowerCase().includes(q);
    const matchesStatus = statusFilter === "all" || a.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: form.student_id,
          college_id: form.college_id,
          course_id: form.course_id,
          academic_year: form.academic_year,
          admission_type: form.admission_type,
          status: form.status,
          total_amount_paise: rupeesToPaise(form.feeRupees),
          payment_due_date: form.payment_due_date || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create admission");
        return;
      }
      toast.success(`Admission created (${data.admission.admission_code})`);
      setOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="flex flex-col sm:flex-row flex-1 gap-3 max-w-2xl">
          <div className="relative flex-1">
            <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
            <Input
              placeholder="Search by admission ID, student name, or college..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            className="w-full sm:w-52"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            {Object.entries(ADMISSION_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>

        {students.length > 0 && colleges.length > 0 && courses.length > 0 && (
          <Button variant="accent" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> New Admission
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <GraduationCap className="h-10 w-10 mx-auto text-muted-foreground" />
            <p className="font-heading font-semibold">No admission applications found</p>
            <p className="text-sm text-muted-foreground">
              Register a student or create a new admission application to track progress.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {filtered.map((a) => (
              <Card key={a.id}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/admissions/${a.id}`}
                        className="font-mono text-xs font-semibold text-accent hover:underline"
                      >
                        {a.admission_code}
                      </Link>
                      <p className="font-heading font-semibold truncate">{a.students?.full_name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {a.colleges?.name} • {a.courses?.name}
                      </p>
                    </div>
                    <Badge
                      variant={
                        a.status === "completed" || a.status === "admission_confirmed"
                          ? "success"
                          : a.status === "rejected" || a.status === "cancelled"
                          ? "destructive"
                          : "warning"
                      }
                    >
                      {ADMISSION_STATUS_LABELS[a.status]}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200/70 bg-white/70 p-2.5 text-xs">
                    <div>
                      <p className="text-muted-foreground">Total</p>
                      <p className="font-semibold">{formatINRFromPaise(a.total_amount_paise)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Received</p>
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
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">
                      Due: {formatDate(a.payment_due_date)}
                    </span>
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/admissions/${a.id}`}>Manage</Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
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
                  <TableHead>Due Date</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-mono text-xs font-semibold">
                      <Link href={`/admissions/${a.id}`} className="hover:text-accent">
                        {a.admission_code}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">{a.students?.full_name}</p>
                      <p className="text-xs text-muted-foreground">{a.students?.student_code}</p>
                    </TableCell>
                    <TableCell className="text-xs">
                      <p className="font-medium">{a.colleges?.name}</p>
                      <p className="text-muted-foreground">{a.courses?.name}</p>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          a.status === "completed" || a.status === "admission_confirmed"
                            ? "success"
                            : a.status === "rejected" || a.status === "cancelled"
                            ? "destructive"
                            : "warning"
                        }
                      >
                        {ADMISSION_STATUS_LABELS[a.status]}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium">
                      {formatINRFromPaise(a.total_amount_paise)}
                    </TableCell>
                    <TableCell className="text-emerald-600 font-medium">
                      {formatINRFromPaise(a.received_amount_paise)}
                    </TableCell>
                    <TableCell className="text-orange-600 font-medium">
                      {formatINRFromPaise(a.pending_amount_paise)}
                    </TableCell>
                    <TableCell className="text-xs">{formatDate(a.payment_due_date)}</TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/admissions/${a.id}`}>Manage</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Admission Application</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Student</Label>
              <Select
                value={form.student_id}
                onChange={(e) => setForm({ ...form, student_id: e.target.value })}
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.student_code})
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>College</Label>
                <Select
                  value={form.college_id}
                  onChange={(e) => {
                    const colId = e.target.value;
                    const first = courses.find((c) => c.college_id === colId);
                    setForm({
                      ...form,
                      college_id: colId,
                      course_id: first?.id || "",
                      feeRupees: first ? String(paiseToRupees(first.course_fee_paise)) : form.feeRupees,
                    });
                  }}
                >
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Course</Label>
                <Select
                  value={form.course_id}
                  onChange={(e) => {
                    const c = courses.find((x) => x.id === e.target.value);
                    setForm({
                      ...form,
                      course_id: e.target.value,
                      feeRupees: c ? String(paiseToRupees(c.course_fee_paise)) : form.feeRupees,
                    });
                  }}
                >
                  {courses
                    .filter((c) => c.college_id === form.college_id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </Select>
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Total Amount (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  required
                  value={form.feeRupees}
                  onChange={(e) => setForm({ ...form, feeRupees: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Due Date</Label>
                <Input
                  type="date"
                  value={form.payment_due_date}
                  onChange={(e) => setForm({ ...form, payment_due_date: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Academic Year</Label>
                <Input
                  value={form.academic_year}
                  onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                />
              </div>
            </div>
            <Button type="submit" variant="accent" className="w-full" disabled={saving}>
              {saving ? "Creating..." : "Create Admission"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
