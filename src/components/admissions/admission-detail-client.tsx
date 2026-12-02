"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, CreditCard, History, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  ADMISSION_STATUS_LABELS,
  formatDate,
  formatDateTime,
  formatINRFromPaise,
  paiseToRupees,
  rupeesToPaise,
} from "@/lib/format";
import type { Admission, AdmissionStatus, PaymentMethod } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface PaymentRow {
  id: string;
  payment_code: string;
  amount_paise: number;
  payment_date: string;
  payment_method: string;
  transaction_reference: string | null;
  verification_status: string;
  is_reversal: boolean;
  remarks: string | null;
}

export function AdmissionDetailClient({
  admission,
  studentName,
  studentCode,
  collegeName,
  courseName,
  payments,
  canRecordPayment,
  canVerifyPayment,
}: {
  admission: Admission;
  studentName: string;
  studentCode: string;
  collegeName: string;
  courseName: string;
  payments: PaymentRow[];
  canRecordPayment: boolean;
  canVerifyPayment: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<AdmissionStatus>(admission.status);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(String(paiseToRupees(admission.pending_amount_paise)));
  const [payMethod, setPayMethod] = useState<PaymentMethod>("upi");
  const [payRef, setPayRef] = useState("");
  const [payRemarks, setPayRemarks] = useState("");
  const [savingPay, setSavingPay] = useState(false);

  const collectionPct =
    admission.total_amount_paise > 0
      ? Math.min(100, Math.round((admission.received_amount_paise / admission.total_amount_paise) * 100))
      : 100;

  async function handleStatusUpdate(nextStatus: AdmissionStatus) {
    setUpdatingStatus(true);
    try {
      const res = await fetch(`/api/admissions/${admission.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update status");
        return;
      }
      setStatus(nextStatus);
      toast.success(`Status updated to ${ADMISSION_STATUS_LABELS[nextStatus]}`);
      router.refresh();
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    setSavingPay(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          admission_id: admission.id,
          amount_paise: rupeesToPaise(payAmount),
          payment_method: payMethod,
          transaction_reference: payRef || null,
          remarks: payRemarks || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to record payment");
        return;
      }
      toast.success(`Payment ${data.payment.payment_code} recorded`);
      setPayOpen(false);
      router.refresh();
    } finally {
      setSavingPay(false);
    }
  }

  async function handleVerifyPayment(paymentId: string, verification_status: "verified" | "rejected") {
    const res = await fetch(`/api/payments/${paymentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "verify", verification_status }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Failed to verify payment");
      return;
    }
    toast.success(`Payment marked as ${verification_status}`);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Total Admission Amount</p>
            <p className="font-heading text-2xl font-bold mt-1">
              {formatINRFromPaise(admission.total_amount_paise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Verified Received</p>
            <p className="font-heading text-2xl font-bold text-emerald-600 mt-1">
              {formatINRFromPaise(admission.received_amount_paise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Pending Balance</p>
            <p className="font-heading text-2xl font-bold text-orange-600 mt-1">
              {formatINRFromPaise(admission.pending_amount_paise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Collection Progress</p>
            <p className="font-heading text-2xl font-bold mt-1">{collectionPct}%</p>
            <div className="h-2 rounded-full bg-secondary mt-2 overflow-hidden">
              <div className="h-full bg-emerald-500" style={{ width: `${collectionPct}%` }} />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        <Card className="md:col-span-2">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Admission Summary</CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                {studentName} ({studentCode}) • {collegeName} • {courseName}
              </p>
            </div>
            <Badge variant="accent">{ADMISSION_STATUS_LABELS[status]}</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Academic Year</p>
                <p className="font-medium">{admission.academic_year}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Application Date</p>
                <p className="font-medium">{formatDate(admission.application_date)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Payment Due Date</p>
                <p className="font-medium">{formatDate(admission.payment_due_date)}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-border">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                <Label className="text-xs">Update Status:</Label>
                <Select
                  className="w-full sm:w-52 h-9"
                  value={status}
                  disabled={updatingStatus}
                  onChange={(e) => handleStatusUpdate(e.target.value as AdmissionStatus)}
                >
                  {Object.entries(ADMISSION_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </div>

              {canRecordPayment && admission.pending_amount_paise > 0 && (
                <Button size="sm" variant="outline" onClick={() => setPayOpen(true)}>
                  <Plus className="h-4 w-4" /> Record Manual Payment
                </Button>
              )}
              {admission.pending_amount_paise > 0 && (
                <Button asChild size="sm" variant="accent">
                  <Link href={`/payment-gateway?admissionId=${admission.id}`}>
                    <CreditCard className="h-4 w-4" /> Pay Online (Razorpay)
                  </Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-accent" /> Status History
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 max-h-60 overflow-y-auto">
              {(admission.status_history ?? []).map((item, idx) => (
                <div key={idx} className="border-l-2 border-accent pl-3 text-xs">
                  <p className="font-semibold">
                    {ADMISSION_STATUS_LABELS[item.status as AdmissionStatus] || item.status}
                  </p>
                  <p className="text-muted-foreground">{formatDateTime(item.changed_at)}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Payment History</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
          ) : (
            <>
              <div className="md:hidden space-y-2.5">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-200/70 bg-white/70 p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold">{p.payment_code}</span>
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
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground uppercase">
                        {p.payment_method} • {formatDateTime(p.payment_date)}
                      </span>
                      <span className="font-bold text-sm">
                        {formatINRFromPaise(p.amount_paise)}
                      </span>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      {canVerifyPayment && p.verification_status === "pending" && (
                        <Button
                          size="sm"
                          variant="accent"
                          onClick={() => handleVerifyPayment(p.id, "verified")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                        </Button>
                      )}
                      {p.verification_status === "verified" && !p.is_reversal && (
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/api/payments/${p.id}/receipt`} target="_blank">
                            Receipt
                          </Link>
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Payment ID</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-mono text-xs">{p.payment_code}</TableCell>
                        <TableCell className="text-xs">{formatDateTime(p.payment_date)}</TableCell>
                        <TableCell className="uppercase text-xs">{p.payment_method}</TableCell>
                        <TableCell className="font-mono text-xs">{p.transaction_reference || "—"}</TableCell>
                        <TableCell className="font-semibold">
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
                        <TableCell className="text-right space-x-2">
                          {canVerifyPayment && p.verification_status === "pending" && (
                            <Button
                              size="sm"
                              variant="accent"
                              onClick={() => handleVerifyPayment(p.id, "verified")}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                            </Button>
                          )}
                          {p.verification_status === "verified" && !p.is_reversal && (
                            <Button asChild size="sm" variant="outline">
                              <Link href={`/api/payments/${p.id}/receipt`} target="_blank">
                                Receipt
                              </Link>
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
        </CardContent>
      </Card>

      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Partial / Full Payment</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div className="space-y-1.5">
              <Label>
                Amount (₹) — Pending: {formatINRFromPaise(admission.pending_amount_paise)}
              </Label>
              <Input
                type="number"
                min={1}
                max={paiseToRupees(admission.pending_amount_paise)}
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Payment Method</Label>
                <Select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                >
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer / NEFT</option>
                  <option value="card">Card</option>
                  <option value="cheque">Cheque</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Transaction Reference / UTR</Label>
                <Input value={payRef} onChange={(e) => setPayRef(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Remarks</Label>
              <Input value={payRemarks} onChange={(e) => setPayRemarks(e.target.value)} />
            </div>
            <Button type="submit" variant="accent" className="w-full" disabled={savingPay}>
              {savingPay ? "Recording..." : "Submit Payment Record"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
