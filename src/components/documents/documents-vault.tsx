"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { DOCUMENT_CATEGORIES, formatDateTime } from "@/lib/format";
import type { DocumentCategory } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface DocRow {
  id: string;
  student_id: string;
  category: DocumentCategory;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  verification_status: "pending" | "verified" | "rejected";
  rejection_reason: string | null;
  uploaded_at: string;
  students?: { full_name: string; student_code: string } | null;
  uploader?: { full_name: string } | null;
}

export function DocumentsVault({
  students,
  documents,
  initialStudentId,
  canVerify,
  canDelete,
}: {
  students: Array<{ id: string; full_name: string; student_code: string }>;
  documents: DocRow[];
  initialStudentId?: string;
  canVerify: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [selectedStudentId, setSelectedStudentId] = useState(
    initialStudentId || students[0]?.id || ""
  );
  const [category, setCategory] = useState<DocumentCategory>("tenth_marksheet");
  const [files, setFiles] = useState<FileList | null>(null);
  const [uploading, setUploading] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<{ url: string; mime: string; name: string } | null>(
    null
  );
  const [rejectDocId, setRejectDocId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const studentDocs = useMemo(
    () => documents.filter((d) => !selectedStudentId || d.student_id === selectedStudentId),
    [documents, selectedStudentId]
  );

  const requiredCats = DOCUMENT_CATEGORIES.filter((c) => c.required);
  const submittedCount = useMemo(() => {
    const present = new Set(studentDocs.map((d) => d.category));
    return requiredCats.filter((c) => present.has(c.key)).length;
  }, [studentDocs, requiredCats]);

  const pct = Math.round((submittedCount / requiredCats.length) * 100);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudentId || !files || files.length === 0) {
      toast.error("Select a student and at least one file.");
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("studentId", selectedStudentId);
      formData.append("category", category);
      Array.from(files).forEach((f) => formData.append("files", f));

      const res = await fetch("/api/documents", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Upload failed");
        return;
      }
      toast.success(`Uploaded ${data.documents.length} file(s) to private vault`);
      setFiles(null);
      router.refresh();
    } finally {
      setUploading(false);
    }
  }

  async function openSignedUrl(doc: DocRow, download = false) {
    const res = await fetch(`/api/documents/${doc.id}`);
    const data = await res.json();
    if (!res.ok || !data.signedUrl) {
      toast.error(data.error || "Unable to access file");
      return;
    }
    if (download) {
      const a = document.createElement("a");
      a.href = data.signedUrl;
      a.download = doc.file_name;
      a.target = "_blank";
      a.click();
    } else {
      setPreviewDoc({ url: data.signedUrl, mime: doc.mime_type, name: doc.file_name });
    }
  }

  async function handleVerify(docId: string, status: "verified" | "rejected", reason?: string) {
    const res = await fetch(`/api/documents/${docId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        verification_status: status,
        rejection_reason: reason || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Verification update failed");
      return;
    }
    toast.success(`Document marked ${status}`);
    setRejectDocId(null);
    setRejectReason("");
    router.refresh();
  }

  async function handleDelete(docId: string) {
    if (!confirm("Delete this student document?")) return;
    const res = await fetch(`/api/documents/${docId}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json();
      toast.error(data.error || "Delete failed");
      return;
    }
    toast.success("Document deleted");
    router.refresh();
  }

  if (students.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center space-y-2">
          <FileText className="h-10 w-10 mx-auto text-muted-foreground" />
          <p className="font-heading font-semibold">No students available</p>
          <p className="text-sm text-muted-foreground">
            Register a student first to upload and verify documents in the private vault.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Upload Documents (Private Encrypted Storage)</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleUpload} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Student</Label>
                  <Select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} ({s.student_code})
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Document Category</Label>
                  <Select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                  >
                    {DOCUMENT_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label} {c.required ? "*" : ""}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Files (PDF, JPG, JPEG, PNG • Multiple files supported • Max 10MB)</Label>
                <Input
                  type="file"
                  multiple
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => setFiles(e.target.files)}
                />
              </div>
              <Button type="submit" variant="accent" disabled={uploading}>
                <Upload className="h-4 w-4" />
                {uploading ? "Uploading to Private Bucket..." : "Upload Document(s)"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Mandatory Checklist</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between text-sm font-semibold">
              <span>
                {submittedCount}/{requiredCats.length} documents submitted
              </span>
              <span className="text-accent">{pct}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-secondary overflow-hidden">
              <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
            </div>
            <div className="grid grid-cols-1 gap-1.5 max-h-48 overflow-y-auto pt-1 text-xs">
              {requiredCats.map((cat) => {
                const doc = studentDocs.find((d) => d.category === cat.key);
                return (
                  <div key={cat.key} className="flex items-center justify-between">
                    <span>{cat.label}</span>
                    {doc ? (
                      <Badge
                        variant={
                          doc.verification_status === "verified"
                            ? "success"
                            : doc.verification_status === "rejected"
                            ? "destructive"
                            : "warning"
                        }
                      >
                        {doc.verification_status}
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground">Missing</span>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="md:hidden space-y-3">
        {studentDocs.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              No documents uploaded for this student yet.
            </CardContent>
          </Card>
        ) : (
          studentDocs.map((doc) => (
            <Card key={doc.id}>
              <CardContent className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-heading text-sm font-semibold truncate">
                      {DOCUMENT_CATEGORIES.find((c) => c.key === doc.category)?.label || doc.category}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">{doc.file_name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {(doc.file_size_bytes / 1024).toFixed(1)} KB • {formatDateTime(doc.uploaded_at)}
                    </p>
                  </div>
                  <Badge
                    variant={
                      doc.verification_status === "verified"
                        ? "success"
                        : doc.verification_status === "rejected"
                        ? "destructive"
                        : "warning"
                    }
                  >
                    {doc.verification_status}
                  </Badge>
                </div>
                {doc.rejection_reason && (
                  <p className="text-xs text-red-600">{doc.rejection_reason}</p>
                )}
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-200/60">
                  <Button size="sm" variant="outline" onClick={() => openSignedUrl(doc, false)}>
                    <Eye className="h-3.5 w-3.5" /> Preview
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => openSignedUrl(doc, true)}>
                    <Download className="h-3.5 w-3.5" /> Download
                  </Button>
                  {canVerify && doc.verification_status !== "verified" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleVerify(doc.id, "verified")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    </Button>
                  )}
                  {canVerify && doc.verification_status !== "rejected" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRejectDocId(doc.id)}
                    >
                      <XCircle className="h-3.5 w-3.5 text-orange-600" />
                    </Button>
                  )}
                  {canDelete && (
                    <Button size="sm" variant="ghost" onClick={() => handleDelete(doc.id)}>
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <div className="hidden md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Category</TableHead>
            <TableHead>File Name</TableHead>
            <TableHead>Uploaded</TableHead>
            <TableHead>Verification</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {studentDocs.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                No documents uploaded for this student yet.
              </TableCell>
            </TableRow>
          ) : (
            studentDocs.map((doc) => (
              <TableRow key={doc.id}>
                <TableCell className="font-medium">
                  {DOCUMENT_CATEGORIES.find((c) => c.key === doc.category)?.label || doc.category}
                </TableCell>
                <TableCell>
                  <p className="text-sm">{doc.file_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(doc.file_size_bytes / 1024).toFixed(1)} KB
                  </p>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {formatDateTime(doc.uploaded_at)}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      doc.verification_status === "verified"
                        ? "success"
                        : doc.verification_status === "rejected"
                        ? "destructive"
                        : "warning"
                    }
                  >
                    {doc.verification_status}
                  </Badge>
                  {doc.rejection_reason && (
                    <p className="text-xs text-red-600 mt-1">{doc.rejection_reason}</p>
                  )}
                </TableCell>
                <TableCell className="text-right space-x-1">
                  <Button size="sm" variant="ghost" onClick={() => openSignedUrl(doc, false)}>
                    <Eye className="h-3.5 w-3.5" /> Preview
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => openSignedUrl(doc, true)}>
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                  {canVerify && doc.verification_status !== "verified" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleVerify(doc.id, "verified")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    </Button>
                  )}
                  {canVerify && doc.verification_status !== "rejected" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRejectDocId(doc.id)}
                    >
                      <XCircle className="h-3.5 w-3.5 text-orange-600" />
                    </Button>
                  )}
                  {canDelete && (
                    <Button size="sm" variant="ghost" onClick={() => handleDelete(doc.id)}>
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      </div>

      {/* Signed Preview Modal */}
      <Dialog open={Boolean(previewDoc)} onOpenChange={(o) => !o && setPreviewDoc(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{previewDoc?.name}</DialogTitle>
          </DialogHeader>
          {previewDoc &&
            (previewDoc.mime === "application/pdf" ? (
              <iframe src={previewDoc.url} className="w-full h-[70vh] rounded-lg border" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewDoc.url}
                alt={previewDoc.name}
                className="max-h-[70vh] mx-auto rounded-lg object-contain"
              />
            ))}
        </DialogContent>
      </Dialog>

      {/* Reject Reason Modal */}
      <Dialog open={Boolean(rejectDocId)} onOpenChange={(o) => !o && setRejectDocId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Document</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Rejection Reason (sent to uploader)</Label>
            <Input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g., Document is blurry or cropped"
            />
            <Button
              variant="destructive"
              onClick={() => {
                if (!rejectReason.trim()) {
                  toast.error("Please enter a rejection reason.");
                  return;
                }
                handleVerify(rejectDocId!, "rejected", rejectReason.trim());
              }}
            >
              Confirm Rejection
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
