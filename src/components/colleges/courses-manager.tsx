"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Plus } from "lucide-react";
import { toast } from "sonner";
import { formatINRFromPaise, rupeesToPaise } from "@/lib/format";
import type { College, Course } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface CourseWithCollege extends Course {
  colleges?: { name: string; code: string } | null;
}

export function CoursesManager({
  courses,
  colleges,
  canManage,
}: {
  courses: CourseWithCollege[];
  colleges: College[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    college_id: colleges[0]?.id || "",
    name: "",
    department: "",
    duration: "3 Years",
    eligibility: "10+2 Passed",
    feeRupees: "35000",
    academic_year: "2026-2027",
    available_seats: "60",
    admission_type: "regular",
  });

  const filtered = courses.filter((c) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.department || "").toLowerCase().includes(q) ||
      (c.colleges?.name || "").toLowerCase().includes(q)
    );
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          college_id: form.college_id,
          name: form.name,
          department: form.department || null,
          duration: form.duration || null,
          eligibility: form.eligibility || null,
          course_fee_paise: rupeesToPaise(form.feeRupees),
          academic_year: form.academic_year,
          available_seats: parseInt(form.available_seats, 10) || 0,
          admission_type: form.admission_type,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to add course");
        return;
      }
      toast.success("Course added");
      setOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <Input
          placeholder="Search courses by name, department, or college..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-md"
        />
        {canManage && colleges.length > 0 && (
          <Button variant="accent" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Add Course
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <BookOpen className="h-10 w-10 mx-auto text-muted-foreground" />
            <p className="font-heading font-semibold">No courses configured</p>
            <p className="text-sm text-muted-foreground">
              {colleges.length === 0
                ? "Add a college first before creating courses."
                : "Create courses with fee structure and seat availability."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {filtered.map((c) => (
              <Card key={c.id}>
                <CardContent className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-heading font-semibold truncate">{c.name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {c.colleges?.name || "—"} • {c.department || "General"}
                      </p>
                    </div>
                    <Badge variant={c.is_active ? "success" : "destructive"}>
                      {c.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs rounded-xl border border-slate-200/70 bg-white/70 p-2.5">
                    <div>
                      <p className="text-muted-foreground">Fee</p>
                      <p className="font-semibold">{formatINRFromPaise(c.course_fee_paise)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Seats</p>
                      <p className="font-semibold">{c.available_seats}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Year</p>
                      <p className="font-semibold">{c.academic_year}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Course</TableHead>
                  <TableHead>College</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Course Fee</TableHead>
                  <TableHead>Academic Year</TableHead>
                  <TableHead>Seats</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <p className="font-semibold">{c.name}</p>
                      <p className="text-xs text-muted-foreground">{c.department || "—"}</p>
                    </TableCell>
                    <TableCell>{c.colleges?.name || "—"}</TableCell>
                    <TableCell>{c.duration || "—"}</TableCell>
                    <TableCell className="font-semibold">
                      {formatINRFromPaise(c.course_fee_paise)}
                    </TableCell>
                    <TableCell>{c.academic_year}</TableCell>
                    <TableCell>{c.available_seats}</TableCell>
                    <TableCell className="capitalize">{c.admission_type}</TableCell>
                    <TableCell>
                      <Badge variant={c.is_active ? "success" : "destructive"}>
                        {c.is_active ? "Active" : "Inactive"}
                      </Badge>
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
            <DialogTitle>Add Course</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label>College</Label>
              <Select
                value={form.college_id}
                onChange={(e) => setForm({ ...form, college_id: e.target.value })}
                required
              >
                {colleges.map((col) => (
                  <option key={col.id} value={col.id}>
                    {col.name} ({col.code})
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Course Name</Label>
                <Input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Department</Label>
                <Input
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Course Fee (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  required
                  value={form.feeRupees}
                  onChange={(e) => setForm({ ...form, feeRupees: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Duration</Label>
                <Input
                  value={form.duration}
                  onChange={(e) => setForm({ ...form, duration: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Available Seats</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.available_seats}
                  onChange={(e) => setForm({ ...form, available_seats: e.target.value })}
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Academic Year</Label>
                <Input
                  required
                  value={form.academic_year}
                  onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Admission Type</Label>
                <Select
                  value={form.admission_type}
                  onChange={(e) => setForm({ ...form, admission_type: e.target.value })}
                >
                  <option value="regular">Regular</option>
                  <option value="management">Management</option>
                  <option value="nri">NRI / Lateral</option>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Eligibility</Label>
              <Input
                value={form.eligibility}
                onChange={(e) => setForm({ ...form, eligibility: e.target.value })}
              />
            </div>
            <Button type="submit" variant="accent" className="w-full" disabled={saving}>
              {saving ? "Saving..." : "Create Course"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
