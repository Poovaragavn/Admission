import { redirect } from "next/navigation";
import Link from "next/link";
import { Clock, CreditCard } from "lucide-react";
import { requireActiveUser, isHeadOrConsultant } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatINRFromPaise } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default async function PendingPaymentsPage() {
  const ctx = await requireActiveUser();
  if (!isHeadOrConsultant(ctx)) redirect("/dashboard");
  const supabase = await createClient();

  const { data: admissions } = await supabase
    .from("admissions")
    .select(
      "id, admission_code, total_amount_paise, received_amount_paise, pending_amount_paise, payment_due_date, payment_status, students(full_name, student_code, mobile), colleges(name), courses(name)"
    )
    .eq("organization_id", ctx.organization.id)
    .gt("pending_amount_paise", 0)
    .not("status", "in", "(cancelled,rejected)")
    .order("payment_due_date", { ascending: true, nullsFirst: false });

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">Pending Payments</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Admissions with outstanding fee balances and upcoming or overdue due dates.
        </p>
      </div>

      {(admissions ?? []).length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-2">
            <Clock className="h-10 w-10 mx-auto text-muted-foreground" />
            <p className="font-heading font-semibold">No pending payments</p>
            <p className="text-sm text-muted-foreground">
              All active admissions have zero outstanding balance.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {(admissions ?? []).map((a) => {
              const studentRel = Array.isArray(a.students) ? a.students[0] : a.students;
              const isOverdue = Boolean(a.payment_due_date && a.payment_due_date < today);
              return (
                <Card key={a.id}>
                  <CardContent className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/admissions/${a.id}`}
                          className="font-mono text-xs font-semibold text-accent hover:underline"
                        >
                          {a.admission_code}
                        </Link>
                        <p className="font-heading font-semibold truncate">{studentRel?.full_name}</p>
                        <p className="text-xs text-muted-foreground">{studentRel?.mobile}</p>
                      </div>
                      {isOverdue && <Badge variant="destructive">Overdue</Badge>}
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
                        <p className="font-bold text-orange-600">
                          {formatINRFromPaise(a.pending_amount_paise)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground">Due: {formatDate(a.payment_due_date)}</span>
                      <Button asChild size="sm" variant="accent">
                        <Link href={`/payment-gateway?admissionId=${a.id}`}>
                          <CreditCard className="h-3.5 w-3.5" /> Pay Now
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Admission</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Received</TableHead>
                  <TableHead>Pending</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(admissions ?? []).map((a) => {
                  const studentRel = Array.isArray(a.students) ? a.students[0] : a.students;
                  const isOverdue = Boolean(a.payment_due_date && a.payment_due_date < today);
                  return (
                    <TableRow key={a.id}>
                      <TableCell className="font-mono text-xs font-semibold">
                        <Link href={`/admissions/${a.id}`} className="hover:text-accent">
                          {a.admission_code}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{studentRel?.full_name}</p>
                        <p className="text-xs text-muted-foreground">{studentRel?.mobile}</p>
                      </TableCell>
                      <TableCell>{formatINRFromPaise(a.total_amount_paise)}</TableCell>
                      <TableCell className="text-emerald-600 font-medium">
                        {formatINRFromPaise(a.received_amount_paise)}
                      </TableCell>
                      <TableCell className="text-orange-600 font-bold">
                        {formatINRFromPaise(a.pending_amount_paise)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2 text-xs">
                          <span>{formatDate(a.payment_due_date)}</span>
                          {isOverdue && <Badge variant="destructive">Overdue</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button asChild size="sm" variant="accent">
                          <Link href={`/payment-gateway?admissionId=${a.id}`}>
                            <CreditCard className="h-3.5 w-3.5" /> Pay Now
                          </Link>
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
