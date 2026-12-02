"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Plus, Receipt, XCircle } from "lucide-react";
import { toast } from "sonner";
import { formatDate, formatINRFromPaise, rupeesToPaise } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface ExpenseRow {
  id: string;
  expense_code: string;
  category: string;
  amount_paise: number;
  expense_date: string;
  description: string;
  approval_status: "pending" | "approved" | "rejected";
}

export function ExpensesManager({
  expenses,
  canManage,
  canApprove,
}: {
  expenses: ExpenseRow[];
  canManage: boolean;
  canApprove: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    category: "Counseling & Outreach",
    amountRupees: "",
    expense_date: new Date().toISOString().slice(0, 10),
    description: "",
  });

  const todayStr = new Date().toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);
  const yearPrefix = todayStr.slice(0, 4);

  const approved = expenses.filter((e) => e.approval_status === "approved");
  const dailyTotal = approved
    .filter((e) => e.expense_date === todayStr)
    .reduce((s, e) => s + e.amount_paise, 0);
  const monthlyTotal = approved
    .filter((e) => e.expense_date.startsWith(monthPrefix))
    .reduce((s, e) => s + e.amount_paise, 0);
  const yearlyTotal = approved
    .filter((e) => e.expense_date.startsWith(yearPrefix))
    .reduce((s, e) => s + e.amount_paise, 0);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: form.category,
          amount_paise: rupeesToPaise(form.amountRupees),
          expense_date: form.expense_date,
          description: form.description,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to record expense");
        return;
      }
      toast.success(`Expense ${data.expense.expense_code} recorded`);
      setOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleApprove(id: string, approval_status: "approved" | "rejected") {
    const res = await fetch("/api/expenses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, approval_status }),
    });
    if (res.ok) {
      toast.success(`Expense ${approval_status}`);
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Today&apos;s Approved Expenses</p>
            <p className="font-heading text-2xl font-bold mt-1">
              {formatINRFromPaise(dailyTotal)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">This Month Approved</p>
            <p className="font-heading text-2xl font-bold mt-1">
              {formatINRFromPaise(monthlyTotal)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">This Year Approved</p>
            <p className="font-heading text-2xl font-bold mt-1">
              {formatINRFromPaise(yearlyTotal)}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-end">
        {canManage && (
          <Button variant="accent" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Add Expense
          </Button>
        )}
      </div>

      {expenses.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-2">
            <Receipt className="h-10 w-10 mx-auto text-muted-foreground" />
            <p className="font-heading font-semibold">No expenses recorded</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {expenses.map((ex) => (
              <Card key={ex.id}>
                <CardContent className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs text-muted-foreground">{ex.expense_code}</p>
                      <p className="font-heading font-semibold truncate">{ex.category}</p>
                    </div>
                    <Badge
                      variant={
                        ex.approval_status === "approved"
                          ? "success"
                          : ex.approval_status === "pending"
                          ? "warning"
                          : "destructive"
                      }
                    >
                      {ex.approval_status}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{ex.description}</p>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/60">
                    <span className="text-xs text-muted-foreground">{formatDate(ex.expense_date)}</span>
                    <span className="text-sm font-bold">{formatINRFromPaise(ex.amount_paise)}</span>
                  </div>
                  {canApprove && ex.approval_status === "pending" && (
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleApprove(ex.id, "approved")}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleApprove(ex.id, "rejected")}
                      >
                        <XCircle className="h-3.5 w-3.5 text-red-600" /> Reject
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Expense ID</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  {canApprove && <TableHead className="text-right">Action</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {expenses.map((ex) => (
                  <TableRow key={ex.id}>
                    <TableCell className="font-mono text-xs">{ex.expense_code}</TableCell>
                    <TableCell className="font-medium">{ex.category}</TableCell>
                    <TableCell className="text-xs">{formatDate(ex.expense_date)}</TableCell>
                    <TableCell className="text-sm">{ex.description}</TableCell>
                    <TableCell className="font-semibold">
                      {formatINRFromPaise(ex.amount_paise)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          ex.approval_status === "approved"
                            ? "success"
                            : ex.approval_status === "pending"
                            ? "warning"
                            : "destructive"
                        }
                      >
                        {ex.approval_status}
                      </Badge>
                    </TableCell>
                    {canApprove && (
                      <TableCell className="text-right space-x-1">
                        {ex.approval_status === "pending" && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleApprove(ex.id, "approved")}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleApprove(ex.id, "rejected")}
                            >
                              <XCircle className="h-3.5 w-3.5 text-red-600" />
                            </Button>
                          </>
                        )}
                      </TableCell>
                    )}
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
            <DialogTitle>Record Consultancy Expense</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Input
                required
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Amount (₹)</Label>
                <Input
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={form.amountRupees}
                  onChange={(e) => setForm({ ...form, amountRupees: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Date</Label>
                <Input
                  type="date"
                  required
                  value={form.expense_date}
                  onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Input
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <Button type="submit" variant="accent" className="w-full" disabled={saving}>
              {saving ? "Saving..." : "Submit Expense"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
