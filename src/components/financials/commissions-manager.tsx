"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Award, CheckCircle2, Plus, RefreshCw, Wallet } from "lucide-react";
import { toast } from "sonner";
import { formatDate, formatINRFromPaise, ROLE_LABELS, rupeesToPaise } from "@/lib/format";
import type { CommissionStatus, UserRole } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/controls";

interface CommissionRow {
  id: string;
  commission_code: string;
  beneficiary_role: string;
  commission_amount_paise: number;
  base_admission_amount_paise: number;
  status: CommissionStatus;
  paid_at: string | null;
  payout_reference: string | null;
  payout_method?: string | null;
  admissions?: { admission_code: string } | null;
  students?: { full_name: string } | null;
  profiles?: { full_name: string; user_code: string } | null;
}

interface RuleRow {
  id: string;
  name: string;
  calculation_type: "fixed" | "percentage";
  head_fixed_paise: number;
  agent_fixed_paise: number;
  sub_agent_fixed_paise: number;
  head_percentage_bps: number;
  agent_percentage_bps: number;
  sub_agent_percentage_bps: number;
  eligibility_trigger: string;
  is_active: boolean;
  colleges?: { name: string } | null;
  courses?: { name: string } | null;
}

export function CommissionsManager({
  commissions,
  rules,
  colleges,
  courses,
  canManageRules,
  canApprove,
  canPay,
}: {
  commissions: CommissionRow[];
  rules: RuleRow[];
  colleges: Array<{ id: string; name: string }>;
  courses: Array<{ id: string; name: string }>;
  canManageRules: boolean;
  canApprove: boolean;
  canPay: boolean;
}) {
  const router = useRouter();
  const [ruleOpen, setRuleOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [payTarget, setPayTarget] = useState<CommissionRow | null>(null);
  const [payoutMethod, setPayoutMethod] = useState("upi");
  const [payoutRef, setPayoutRef] = useState("");
  const [payoutNotes, setPayoutNotes] = useState("");

  const [ruleForm, setRuleForm] = useState({
    name: "",
    college_id: "",
    course_id: "",
    calculation_type: "fixed" as "fixed" | "percentage",
    head_val: "2000",
    agent_val: "5000",
    sub_agent_val: "1000",
    eligibility_trigger: "admission_confirmed" as
      | "admission_confirmed"
      | "partial_payment"
      | "full_payment",
  });

  const earnedPaise = commissions
    .filter((c) => c.status !== "cancelled")
    .reduce((s, c) => s + c.commission_amount_paise, 0);
  const approvedPaise = commissions
    .filter((c) => c.status === "approved")
    .reduce((s, c) => s + c.commission_amount_paise, 0);
  const paidPaise = commissions
    .filter((c) => c.status === "paid")
    .reduce((s, c) => s + c.commission_amount_paise, 0);
  const pendingPaise = commissions
    .filter((c) => c.status === "pending")
    .reduce((s, c) => s + c.commission_amount_paise, 0);

  async function handleApproveOrCancel(commissionId: string, action: "approve" | "cancel") {
    const res = await fetch("/api/commissions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commissionId, action }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Action failed");
      return;
    }
    toast.success(`Commission ${action === "approve" ? "approved" : "cancelled"}`);
    router.refresh();
  }

  async function handleConfirmPayout(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    setSaving(true);
    try {
      const res = await fetch("/api/commissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commissionId: payTarget.id,
          action: "pay",
          payout_method: payoutMethod,
          payout_reference: payoutRef.trim() || undefined,
          notes: payoutNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Payout failed");
        return;
      }
      toast.success(`Paid ${formatINRFromPaise(payTarget.commission_amount_paise)} to ${payTarget.profiles?.full_name}`);
      setPayTarget(null);
      setPayoutRef("");
      setPayoutNotes("");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleSyncCommissions() {
    setSyncing(true);
    try {
      const res = await fetch("/api/commissions/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Sync failed");
        return;
      }
      toast.success(`Evaluated admissions: ${data.created} new payout(s) generated`);
      router.refresh();
    } finally {
      setSyncing(false);
    }
  }

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const isFixed = ruleForm.calculation_type === "fixed";
      const res = await fetch("/api/commissions/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: ruleForm.name,
          college_id: ruleForm.college_id || null,
          course_id: ruleForm.course_id || null,
          calculation_type: ruleForm.calculation_type,
          head_fixed_paise: isFixed ? rupeesToPaise(ruleForm.head_val) : 0,
          agent_fixed_paise: isFixed ? rupeesToPaise(ruleForm.agent_val) : 0,
          sub_agent_fixed_paise: isFixed ? rupeesToPaise(ruleForm.sub_agent_val) : 0,
          head_percentage_bps: !isFixed ? Math.round(parseFloat(ruleForm.head_val) * 100) : 0,
          agent_percentage_bps: !isFixed ? Math.round(parseFloat(ruleForm.agent_val) * 100) : 0,
          sub_agent_percentage_bps: !isFixed
            ? Math.round(parseFloat(ruleForm.sub_agent_val) * 100)
            : 0,
          eligibility_trigger: ruleForm.eligibility_trigger,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save rule");
        return;
      }
      toast.success("Commission rule saved");
      setRuleOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Total Payable to Team</p>
            <p className="font-heading text-2xl font-bold mt-1">{formatINRFromPaise(earnedPaise)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Approved (Ready to Pay)</p>
            <p className="font-heading text-2xl font-bold text-[#4472c4] mt-1">
              {formatINRFromPaise(approvedPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Paid to Agents / Heads</p>
            <p className="font-heading text-2xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
              {formatINRFromPaise(paidPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Pending Approval</p>
            <p className="font-heading text-2xl font-bold text-amber-700 dark:text-amber-300 mt-1">
              {formatINRFromPaise(pendingPaise)}
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="ledger">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="ledger">Agent & Team Payouts</TabsTrigger>
            <TabsTrigger value="rules">Commission Rules</TabsTrigger>
          </TabsList>
          <div className="flex flex-wrap gap-2">
            {canManageRules && (
              <>
                <Button variant="outline" onClick={handleSyncCommissions} disabled={syncing}>
                  <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
                  Calculate Eligible Payouts
                </Button>
                <Button variant="accent" onClick={() => setRuleOpen(true)}>
                  <Plus className="h-4 w-4" /> Add Commission Rule
                </Button>
              </>
            )}
          </div>
        </div>

        <TabsContent value="ledger">
          {commissions.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-2">
                <Award className="h-10 w-10 mx-auto text-muted-foreground" />
                <p className="font-heading font-semibold">No team payouts generated yet</p>
                <p className="text-sm text-muted-foreground">
                  Payouts for heads, agents, and sub-agents are generated automatically when
                  admissions qualify under active commission rules.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="md:hidden space-y-3">
                {commissions.map((c) => (
                  <Card key={c.id}>
                    <CardContent className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-xs text-muted-foreground">
                            {c.commission_code}
                          </p>
                          <p className="font-heading font-semibold truncate">
                            {c.profiles?.full_name}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {ROLE_LABELS[c.beneficiary_role as UserRole] || c.beneficiary_role} •{" "}
                            {c.profiles?.user_code}
                          </p>
                        </div>
                        <Badge
                          variant={
                            c.status === "paid"
                              ? "success"
                              : c.status === "approved"
                              ? "accent"
                              : c.status === "pending"
                              ? "warning"
                              : "destructive"
                          }
                        >
                          {c.status}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/70 p-2.5 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium truncate">{c.students?.full_name}</p>
                          <p className="font-mono text-muted-foreground">
                            {c.admissions?.admission_code}
                          </p>
                        </div>
                        <p className="text-sm font-bold shrink-0">
                          {formatINRFromPaise(c.commission_amount_paise)}
                        </p>
                      </div>
                      {(c.payout_reference || c.paid_at) && (
                        <p className="text-xs font-mono text-muted-foreground">
                          {c.payout_method ? `${c.payout_method.toUpperCase()} • ` : ""}
                          {c.payout_reference || "—"} • {formatDate(c.paid_at)}
                        </p>
                      )}
                      {(canApprove && c.status === "pending") || (canPay && c.status === "approved") ? (
                        <div className="flex flex-wrap gap-2 justify-end pt-1">
                          {canApprove && c.status === "pending" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleApproveOrCancel(c.id, "approve")}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                            </Button>
                          )}
                          {canPay && c.status === "approved" && (
                            <Button
                              size="sm"
                              variant="accent"
                              onClick={() => {
                                setPayTarget(c);
                                setPayoutMethod("upi");
                                setPayoutRef("");
                                setPayoutNotes("");
                              }}
                            >
                              <Wallet className="h-3.5 w-3.5" /> Pay Now
                            </Button>
                          )}
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>
                ))}
              </div>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Recipient (Person Below Consultant)</TableHead>
                      <TableHead>Student / Admission</TableHead>
                      <TableHead>Payout Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Method / Reference</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {commissions.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-mono text-xs">{c.commission_code}</TableCell>
                        <TableCell>
                          <p className="font-medium">{c.profiles?.full_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {ROLE_LABELS[c.beneficiary_role as UserRole] || c.beneficiary_role} •{" "}
                            {c.profiles?.user_code}
                          </p>
                        </TableCell>
                        <TableCell className="text-xs">
                          <p>{c.students?.full_name}</p>
                          <p className="font-mono text-muted-foreground">
                            {c.admissions?.admission_code}
                          </p>
                        </TableCell>
                        <TableCell className="font-semibold">
                          {formatINRFromPaise(c.commission_amount_paise)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              c.status === "paid"
                                ? "success"
                                : c.status === "approved"
                                ? "accent"
                                : c.status === "pending"
                                ? "warning"
                                : "destructive"
                            }
                          >
                            {c.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          <p className="font-mono">
                            {c.payout_method ? `${c.payout_method.toUpperCase()} • ` : ""}
                            {c.payout_reference || "—"}
                          </p>
                          <p className="text-muted-foreground">{formatDate(c.paid_at)}</p>
                        </TableCell>
                        <TableCell className="text-right space-x-1">
                          {canApprove && c.status === "pending" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleApproveOrCancel(c.id, "approve")}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                            </Button>
                          )}
                          {canPay && c.status === "approved" && (
                            <Button
                              size="sm"
                              variant="accent"
                              onClick={() => {
                                setPayTarget(c);
                                setPayoutMethod("upi");
                                setPayoutRef("");
                                setPayoutNotes("");
                              }}
                            >
                              <Wallet className="h-3.5 w-3.5" /> Pay Now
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
        </TabsContent>

        <TabsContent value="rules">
          <div className="grid md:grid-cols-2 gap-4">
            {rules.map((r) => (
              <Card key={r.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{r.name}</CardTitle>
                    <Badge variant={r.is_active ? "success" : "outline"}>
                      {r.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="text-sm space-y-1.5">
                  <p className="text-xs text-muted-foreground">
                    Scope: {r.courses?.name || r.colleges?.name || "Organization-wide"} • Trigger:{" "}
                    {r.eligibility_trigger}
                  </p>
                  {r.calculation_type === "fixed" ? (
                    <p>
                      Head: {formatINRFromPaise(r.head_fixed_paise)} • Agent:{" "}
                      {formatINRFromPaise(r.agent_fixed_paise)} • Sub-Agent:{" "}
                      {formatINRFromPaise(r.sub_agent_fixed_paise)}
                    </p>
                  ) : (
                    <p>
                      Head: {(r.head_percentage_bps / 100).toFixed(2)}% • Agent:{" "}
                      {(r.agent_percentage_bps / 100).toFixed(2)}% • Sub-Agent:{" "}
                      {(r.sub_agent_percentage_bps / 100).toFixed(2)}%
                    </p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Pay Recipient Modal */}
      <Dialog open={Boolean(payTarget)} onOpenChange={(o) => !o && setPayTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pay {payTarget?.profiles?.full_name}</DialogTitle>
          </DialogHeader>
          {payTarget && (
            <form onSubmit={handleConfirmPayout} className="space-y-4">
              <div className="rounded-xl bg-secondary/60 p-4 text-sm space-y-1">
                <p>
                  <strong>Recipient:</strong> {payTarget.profiles?.full_name} (
                  {payTarget.profiles?.user_code})
                </p>
                <p>
                  <strong>Admission:</strong> {payTarget.admissions?.admission_code} —{" "}
                  {payTarget.students?.full_name}
                </p>
                <p>
                  <strong>Amount Payable:</strong>{" "}
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    {formatINRFromPaise(payTarget.commission_amount_paise)}
                  </span>
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Payout Method</Label>
                  <Select value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value)}>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer / NEFT / IMPS</option>
                    <option value="razorpay_payout">Razorpay Payout</option>
                    <option value="cash">Cash</option>
                    <option value="cheque">Cheque</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Transaction Reference / UTR *</Label>
                  <Input
                    required
                    placeholder="UTR123456789"
                    value={payoutRef}
                    onChange={(e) => setPayoutRef(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Payout Notes (Optional)</Label>
                <Input
                  placeholder="Settled for admission..."
                  value={payoutNotes}
                  onChange={(e) => setPayoutNotes(e.target.value)}
                />
              </div>
              <Button type="submit" variant="accent" className="w-full" disabled={saving}>
                {saving ? "Recording Payout..." : "Confirm & Mark Paid"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Create Commission Rule Dialog */}
      <Dialog open={ruleOpen} onOpenChange={setRuleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Configurable Commission Rule</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateRule} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Rule Name</Label>
              <Input
                required
                value={ruleForm.name}
                onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Special College (Optional)</Label>
                <Select
                  value={ruleForm.college_id}
                  onChange={(e) => setRuleForm({ ...ruleForm, college_id: e.target.value })}
                >
                  <option value="">All Colleges</option>
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Special Course (Optional)</Label>
                <Select
                  value={ruleForm.course_id}
                  onChange={(e) => setRuleForm({ ...ruleForm, course_id: e.target.value })}
                >
                  <option value="">All Courses</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Calculation Type</Label>
                <Select
                  value={ruleForm.calculation_type}
                  onChange={(e) =>
                    setRuleForm({
                      ...ruleForm,
                      calculation_type: e.target.value as "fixed" | "percentage",
                    })
                  }
                >
                  <option value="fixed">Fixed Amount (₹)</option>
                  <option value="percentage">Percentage (%)</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Eligibility Trigger</Label>
                <Select
                  value={ruleForm.eligibility_trigger}
                  onChange={(e) =>
                    setRuleForm({
                      ...ruleForm,
                      eligibility_trigger: e.target.value as
                        | "admission_confirmed"
                        | "partial_payment"
                        | "full_payment",
                    })
                  }
                >
                  <option value="admission_confirmed">Admission Confirmed</option>
                  <option value="partial_payment">First Partial Payment</option>
                  <option value="full_payment">Full Payment Received</option>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Head ({ruleForm.calculation_type === "fixed" ? "₹" : "%"})</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={ruleForm.head_val}
                  onChange={(e) => setRuleForm({ ...ruleForm, head_val: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Agent ({ruleForm.calculation_type === "fixed" ? "₹" : "%"})</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={ruleForm.agent_val}
                  onChange={(e) => setRuleForm({ ...ruleForm, agent_val: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Sub-Agent ({ruleForm.calculation_type === "fixed" ? "₹" : "%"})</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={ruleForm.sub_agent_val}
                  onChange={(e) => setRuleForm({ ...ruleForm, sub_agent_val: e.target.value })}
                />
              </div>
            </div>
            <Button type="submit" variant="accent" className="w-full" disabled={saving}>
              {saving ? "Saving..." : "Save Rule"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
