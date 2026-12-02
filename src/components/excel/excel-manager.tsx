"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, FileSpreadsheet, Upload, XCircle } from "lucide-react";
import { toast } from "sonner";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface PreviewRow {
  rowNumber: number;
  full_name: string;
  mobile: string;
  email: string | null;
  valid: boolean;
  isDuplicate: boolean;
  errors: string[];
}

interface ImportJob {
  id: string;
  file_name: string;
  file_type: string;
  total_rows: number;
  success_count: number;
  failure_count: number;
  duplicate_count: number;
  status: string;
  created_at: string;
}

const EXPORT_TYPES = [
  { key: "students", label: "Authorized Student Records" },
  { key: "head_wise", label: "Head-wise Student Report" },
  { key: "agent_wise", label: "Agent-wise Student Report" },
  { key: "admissions", label: "Admission Status Report" },
  { key: "college_wise", label: "College-wise Admissions" },
  { key: "course_wise", label: "Course-wise Admissions" },
  { key: "payments", label: "Payment History" },
  { key: "pending_payments", label: "Pending Payment Report" },
  { key: "overdue_payments", label: "Overdue Payments Report" },
  { key: "commissions", label: "Commission Report" },
  { key: "expenses", label: "Expense Report" },
];

export function ExcelManager({
  jobs,
  canImport,
  canExport,
}: {
  jobs: ImportJob[];
  canImport: boolean;
  canExport: boolean;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{
    totalRows: number;
    validCount: number;
    invalidCount: number;
    duplicateCount: number;
    rows: PreviewRow[];
  } | null>(null);
  const [loading, setLoading] = useState(false);

  async function handlePreview() {
    if (!file) {
      toast.error("Please select an XLSX or CSV file first.");
      return;
    }
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("mode", "preview");
      const res = await fetch("/api/excel/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Preview failed");
        return;
      }
      setPreview(data);
    } finally {
      setLoading(false);
    }
  }

  async function handleCommit() {
    if (!file) return;
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("mode", "commit");
      const res = await fetch("/api/excel/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Import failed");
        return;
      }
      toast.success(
        `Import complete: ${data.successCount} imported, ${data.failureCount} failed/skipped`
      );
      setPreview(null);
      setFile(null);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {canImport && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
            <div>
              <CardTitle>Excel / CSV Student Import</CardTitle>
              <CardDescription>
                Download the template, upload XLSX or CSV, review validation & duplicate checks,
                and confirm import.
              </CardDescription>
            </div>
            <Button asChild variant="outline">
              <a href="/api/excel/template">
                <Download className="h-4 w-4" /> Download Sample Template (.xlsx)
              </a>
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <Input
                type="file"
                accept=".xlsx,.csv"
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setPreview(null);
                }}
              />
              <Button variant="outline" onClick={handlePreview} disabled={loading || !file}>
                <FileSpreadsheet className="h-4 w-4" /> Preview & Validate
              </Button>
            </div>

            {preview && (
              <div className="space-y-4 border-t border-border pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="default">Total Rows: {preview.totalRows}</Badge>
                    <Badge variant="success">Valid: {preview.validCount}</Badge>
                    <Badge variant="destructive">Invalid: {preview.invalidCount}</Badge>
                    <Badge variant="warning">Duplicates: {preview.duplicateCount}</Badge>
                  </div>
                  {preview.validCount > 0 && (
                    <Button variant="accent" onClick={handleCommit} disabled={loading}>
                      <Upload className="h-4 w-4" /> Confirm Import ({preview.validCount} Valid
                      Rows)
                    </Button>
                  )}
                </div>

                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Row</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Mobile</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Validation</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.rows.slice(0, 50).map((r) => (
                      <TableRow key={r.rowNumber}>
                        <TableCell className="font-mono text-xs">{r.rowNumber}</TableCell>
                        <TableCell>{r.full_name || "—"}</TableCell>
                        <TableCell>{r.mobile || "—"}</TableCell>
                        <TableCell>{r.email || "—"}</TableCell>
                        <TableCell>
                          {r.valid ? (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-red-600 font-medium">
                              <XCircle className="h-3.5 w-3.5" /> {r.errors.join(", ")}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {canExport && (
        <Card>
          <CardHeader>
            <CardTitle>Excel & CSV Export Center</CardTitle>
            <CardDescription>
              Role-restricted reports generated live from PostgreSQL records.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {EXPORT_TYPES.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between rounded-xl border border-border p-3"
              >
                <span className="text-sm font-medium">{item.label}</span>
                <div className="flex gap-1">
                  <Button asChild size="sm" variant="outline">
                    <a href={`/api/excel/export?type=${item.key}&format=xlsx`}>XLSX</a>
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <a href={`/api/excel/export?type=${item.key}&format=csv`}>CSV</a>
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Import Job History</CardTitle>
        </CardHeader>
        <CardContent>
          {jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No Excel import jobs executed yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>File</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Imported</TableHead>
                  <TableHead>Failed</TableHead>
                  <TableHead>Duplicates</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobs.map((j) => (
                  <TableRow key={j.id}>
                    <TableCell className="font-medium">{j.file_name}</TableCell>
                    <TableCell>{j.total_rows}</TableCell>
                    <TableCell className="text-emerald-600 font-semibold">
                      {j.success_count}
                    </TableCell>
                    <TableCell className="text-red-600">{j.failure_count}</TableCell>
                    <TableCell className="text-orange-600">{j.duplicate_count}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(j.created_at)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
