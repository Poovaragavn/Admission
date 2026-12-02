"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileDown, Plus, RotateCcw, Wallet } from "lucide-react";
import { toast } from "sonner";
import { formatDateTime, formatINRFromPaise, paiseToRupees, rupeesToPaise } from "@/lib/format";
import type { PaymentMethod } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface PaymentItem {
  id: string;
  payment_code: string;
  amount_paise: number;
  payment_date: string;
  payment_method: string;
  transaction_reference: string | null;
  verification_status: "pending" | "verified" | "rejected" | "reversed";
  is_reversal: boolean;
  remarks: string | null;
  students?: { full_name: string; student_code: string } | null;
  admissions?: { admission_code: string } | null;
}

interface AdmissionOption {
  id: string;
  admission_code: string;
  pending_amount_paise: number;
  students?: { full_name: string } | null;
}

export function PaymentsManager({
  payments,
  admissions,
  canRecord,
  canVerify,
  canReverse,
}: {
  payments: PaymentItem[];
  admissions: AdmissionOption[];
  canRecord: boolean;
  canVerify: boolean;
  canReverse: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [admissionId, setAdmissionId] = useState(admissions[0]?.id || "");
  const [amount, setAmount] = useState(
    admissions[0] ? String(paiseToRupees(admissions[0].pending_amount_paise)) : "0"
  );
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [reference, setReference] = useState("");
  const [remarks, setRemarks] = useState("");
  const [autoVerify, setAutoVerify] = useState(canVerify);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          admission_id: admissionId,
          amount_paise: rupeesToPaise(amount),
          payment_method: method,
          transaction_reference: reference || null,
          remarks: remarks || null,
          auto_verify: autoVerify,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to record payment");
        return;
      }
      toast.success(`Payment ${data.payment.payment_code} saved`);
      setOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleVerify(id: string, status: "verified" | "rejected") {
    const res = await fetch(`/api/payments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "verify", verification_status: status }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Failed");
      return;
    }
    toast.success(`Payment ${status}`);
    router.refresh();
  }

  async function handleReverse(id: string) {
    const reason = prompt("Enter mandatory reversal reason (creates an immutable reversal entry):");
    if (!reason || reason.trim().length < 3) return;
    const res = await fetch(`/api/payments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reverse", remarks: reason.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Reversal failed");
      return;
    }
    toast.success("Reversal transaction recorded");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end gap-2">
        {canRecord && admissions.length > 0 && (
          <Button variant="accent" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Record Payment
          </Button>
        )}
      </div>

      {payments.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-2">
            <Wallet className="h-10 w-10 mx-auto text-muted-foreground" />
            <p className="font-heading font-semibold">No payments recorded yet</p>
            <p className="text-sm text-muted-foreground">
              Record partial or full admission fee payments, verify receipts, and track balances.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {payments.map((p) => (
              <Card key={p.id}>
                <CardContent className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-muted-foreground">
                        {p.payment_code}
                      </p>
                      <p className="font-heading font-semibold truncate">{p.students?.full_name}</p>
                      <p className="text-xs font-mono text-muted-foreground">
                        {p.admissions?.admission_code}
                      </p>
                    </div>
                    <Badge
                      variant={
                        p.verification_status === "verified"
                          ? "success"
                          : p.verification_status === "pending"
                          ? "warning"
                          : "destructive"
                      }
                    >
                      {p.verification_status}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs rounded-xl border border-slate-200/70 bg-white/70 p-2.5">
                    <div>
                      <p className="uppercase font-medium">{p.payment_method}</p>
                      <p className="text-muted-foreground">{formatDateTime(p.payment_date)}</p>
                    </div>
                    <p
                      className={`text-sm font-bold ${
                        p.is_reversal ? "text-red-600" : "text-foreground"
                      }`}
                    >
                      {formatINRFromPaise(p.amount_paise)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 justify-end">
                    {canVerify && p.verification_status === "pending" && (
                      <Button
                        size="sm"
                        variant="accent"
                        onClick={() => handleVerify(p.id, "verified")}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                      </Button>
                    )}
                    {p.verification_status === "verified" && !p.is_reversal && (
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/api/payments/${p.id}/receipt`} target="_blank">
                          <FileDown className="h-3.5 w-3.5" /> Receipt
                        </Link>
                      </Button>
                    )}
                    {canReverse && p.verification_status === "verified" && !p.is_reversal && (
                      <Button size="sm" variant="ghost" onClick={() => handleReverse(p.id)}>
                        <RotateCcw className="h-3.5 w-3.5 text-red-600" /> Reverse
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Payment ID</TableHead>
                  <TableHead>Student / Admission</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Method & Ref</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs font-semibold">{p.payment_code}</TableCell>
                    <TableCell>
                      <p className="font-medium">{p.students?.full_name}</p>
                      <p className="text-xs font-mono text-muted-foreground">
                        {p.admissions?.admission_code}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs">{formatDateTime(p.payment_date)}</TableCell>
                    <TableCell className="text-xs">
                      <p className="uppercase font-medium">{p.payment_method}</p>
                      <p className="font-mono text-muted-foreground">{p.transaction_reference || "—"}</p>
                    </TableCell>
                    <TableCell
                      className={`font-semibold ${p.is_reversal ? "text-red-600" : "text-foreground"}`}
                    >
                      {formatINRFromPaise(p.amount_paise)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          p.verification_status === "verified"
                            ? "success"
                            : p.verification_status === "pending"
                            ? "warning"
                            : "destructive"
                        }
                      >
                        {p.verification_status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      {canVerify && p.verification_status === "pending" && (
                        <Button
                          size="sm"
                          variant="accent"
                          onClick={() => handleVerify(p.id, "verified")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                        </Button>
                      )}
                      {p.verification_status === "verified" && !p.is_reversal && (
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/api/payments/${p.id}/receipt`} target="_blank">
                            <FileDown className="h-3.5 w-3.5" /> Receipt
                          </Link>
                        </Button>
                      )}
                      {canReverse && p.verification_status === "verified" && !p.is_reversal && (
                        <Button size="sm" variant="ghost" onClick={() => handleReverse(p.id)}>
                          <RotateCcw className="h-3.5 w-3.5 text-red-600" /> Reverse
                        </Button>
                      )}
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
            <DialogTitle>Record Student Payment</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Admission</Label>
              <Select
                value={admissionId}
                onChange={(e) => {
                  const adm = admissions.find((a) => a.id === e.target.value);
                  setAdmissionId(e.target.value);
                  if (adm) setAmount(String(paiseToRupees(adm.pending_amount_paise)));
                }}
              >
                {admissions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.admission_code} — {a.students?.full_name} (Pending:{" "}
                    {formatINRFromPaise(a.pending_amount_paise)})
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Amount (₹)</Label>
                <Input
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Method</Label>
                <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                  <option value="cheque">Cheque</option>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Transaction Reference</Label>
              <Input value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Remarks</Label>
              <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </div>
            {canVerify && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={autoVerify}
                  onChange={(e) => setAutoVerify(e.target.checked)}
                />
                Verify immediately & update pending balance
              </label>
            )}
            <Button type="submit" variant="accent" className="w-full" disabled={saving}>
              {saving ? "Recording..." : "Submit Payment"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
