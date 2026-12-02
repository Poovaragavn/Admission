"use client";

import { useState } from "react";
import Link from "next/link";
import { FileSpreadsheet, Plus, Search, Users } from "lucide-react";
import { formatDate, formatINRFromPaise, ADMISSION_STATUS_LABELS } from "@/lib/format";
import type { AdmissionStatus } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface StudentListRow {
  id: string;
  student_code: string;
  full_name: string;
  mobile: string;
  email: string | null;
  district: string | null;
  state: string | null;
  registered_at: string;
  admissions?: Array<{
    id: string;
    admission_code: string;
    status: AdmissionStatus;
    total_amount_paise: number;
    received_amount_paise: number;
    pending_amount_paise: number;
    colleges?: { name: string } | null;
    courses?: { name: string } | null;
  }>;
}

export function StudentsDirectory({
  students,
  canImport,
}: {
  students: StudentListRow[];
  canImport: boolean;
}) {
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"recent" | "name">("recent");

  const filtered = students
    .filter((s) => {
      const q = search.trim().toLowerCase();
      return (
        !q ||
        s.full_name.toLowerCase().includes(q) ||
        s.mobile.toLowerCase().includes(q) ||
        s.student_code.toLowerCase().includes(q) ||
        (s.email || "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) =>
      sortBy === "name"
        ? a.full_name.localeCompare(b.full_name)
        : new Date(b.registered_at).getTime() - new Date(a.registered_at).getTime()
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="flex flex-col sm:flex-row flex-1 gap-3 max-w-xl">
          <div className="relative flex-1">
            <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
            <Input
              placeholder="Search by student name, ID, mobile, or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Button
            variant="outline"
            onClick={() => setSortBy((s) => (s === "recent" ? "name" : "recent"))}
            className="w-full sm:w-auto"
          >
            Sort: {sortBy === "recent" ? "Newest" : "Name"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canImport && (
            <Button asChild variant="outline">
              <Link href="/excel">
                <FileSpreadsheet className="h-4 w-4" /> Import Excel
              </Link>
            </Button>
          )}
          <Button asChild variant="accent">
            <Link href="/students/new">
              <Plus className="h-4 w-4" /> Add Student
            </Link>
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-14 text-center space-y-4">
            <Users className="h-12 w-12 mx-auto text-muted-foreground" />
            <div>
              <p className="font-heading text-lg font-semibold">No students registered yet</p>
              <p className="text-sm text-muted-foreground mt-1">
                Register your first student or import a spreadsheet to begin tracking admissions.
              </p>
            </div>
            <div className="flex justify-center gap-3">
              <Button asChild variant="accent">
                <Link href="/students/new">
                  <Plus className="h-4 w-4" /> Add Student
                </Link>
              </Button>
              {canImport && (
                <Button asChild variant="outline">
                  <Link href="/excel">
                    <FileSpreadsheet className="h-4 w-4" /> Import Excel
                  </Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {filtered.map((s) => {
              const adm = s.admissions?.[0];
              return (
                <Card key={s.id}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/students/${s.id}`}
                          className="font-heading font-semibold text-foreground hover:text-accent block truncate"
                        >
                          {s.full_name}
                        </Link>
                        <p className="text-xs font-mono text-muted-foreground">{s.student_code}</p>
                      </div>
                      <Button asChild size="sm" variant="outline" className="shrink-0">
                        <Link href={`/students/${s.id}`}>View</Link>
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="text-muted-foreground">Contact</p>
                        <p className="font-medium truncate">{s.mobile}</p>
                        {s.email && <p className="text-muted-foreground truncate">{s.email}</p>}
                      </div>
                      <div className="min-w-0">
                        <p className="text-muted-foreground">Location</p>
                        <p className="font-medium truncate">
                          {[s.district, s.state].filter(Boolean).join(", ") || "—"}
                        </p>
                        <p className="text-muted-foreground">Reg: {formatDate(s.registered_at)}</p>
                      </div>
                    </div>
                    {adm && (
                      <div className="rounded-xl border border-slate-200/70 bg-white/70 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium truncate">
                            {adm.colleges?.name} • {adm.courses?.name}
                          </p>
                          <Badge variant="accent" className="mt-1">
                            {ADMISSION_STATUS_LABELS[adm.status]}
                          </Badge>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-semibold">{formatINRFromPaise(adm.total_amount_paise)}</p>
                          <p className="text-orange-600">
                            Pending: {formatINRFromPaise(adm.pending_amount_paise)}
                          </p>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Latest Admission</TableHead>
                  <TableHead>Total / Pending</TableHead>
                  <TableHead>Registered</TableHead>
                  <TableHead className="text-right">Profile</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((s) => {
                  const adm = s.admissions?.[0];
                  return (
                    <TableRow key={s.id}>
                      <TableCell>
                        <Link
                          href={`/students/${s.id}`}
                          className="font-semibold text-foreground hover:text-accent"
                        >
                          {s.full_name}
                        </Link>
                        <p className="text-xs font-mono text-muted-foreground">{s.student_code}</p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <p>{s.mobile}</p>
                        <p className="text-muted-foreground">{s.email || "—"}</p>
                      </TableCell>
                      <TableCell className="text-xs">
                        {[s.district, s.state].filter(Boolean).join(", ") || "—"}
                      </TableCell>
                      <TableCell>
                        {adm ? (
                          <div>
                            <p className="text-xs font-medium">
                              {adm.colleges?.name} • {adm.courses?.name}
                            </p>
                            <Badge variant="accent" className="mt-1">
                              {ADMISSION_STATUS_LABELS[adm.status]}
                            </Badge>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">No admission yet</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {adm ? (
                          <div>
                            <p className="font-semibold">{formatINRFromPaise(adm.total_amount_paise)}</p>
                            <p className="text-orange-600">
                              Pending: {formatINRFromPaise(adm.pending_amount_paise)}
                            </p>
                          </div>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDate(s.registered_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/students/${s.id}`}>View</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
