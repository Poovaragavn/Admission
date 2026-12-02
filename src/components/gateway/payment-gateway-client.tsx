"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { CheckCircle2, CreditCard, ExternalLink, Link2, RotateCcw, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { formatDateTime, formatINRFromPaise, paiseToRupees, rupeesToPaise } from "@/lib/format";
import type { Organization } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/primitives";
import { Switch, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/controls";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface AdmissionOption {
  id: string;
  admission_code: string;
  total_amount_paise: number;
  received_amount_paise: number;
  pending_amount_paise: number;
  students?: { full_name: string; mobile: string; email: string | null } | null;
}

interface GatewayTxRow {
  id: string;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  amount_paise: number;
  mode: string;
  method: string | null;
  status: string;
  signature_verified: boolean;
  webhook_verified: boolean;
  payment_id: string | null;
  created_at: string;
  students?: { full_name: string } | null;
  admissions?: { admission_code: string } | null;
}

interface RefundRow {
  id: string;
  razorpay_refund_id: string | null;
  amount_paise: number;
  reason: string;
  status: string;
  created_at: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

export function PaymentGatewayClient({
  admissions,
  transactions,
  refunds,
  organization,
  initialAdmissionId,
  serverConfigured,
  canManageGateway,
  canRefund,
}: {
  admissions: AdmissionOption[];
  transactions: GatewayTxRow[];
  refunds: RefundRow[];
  organization: Organization;
  initialAdmissionId?: string;
  serverConfigured: boolean;
  canManageGateway: boolean;
  canRefund: boolean;
}) {
  const router = useRouter();
  const initialAdm =
    admissions.find((a) => a.id === initialAdmissionId) || admissions[0] || null;

  const [selectedAdmissionId, setSelectedAdmissionId] = useState(initialAdm?.id || "");
  const selectedAdm = admissions.find((a) => a.id === selectedAdmissionId) || null;

  const [amountRupees, setAmountRupees] = useState(
    initialAdm ? String(paiseToRupees(initialAdm.pending_amount_paise)) : "0"
  );
  const [processing, setProcessing] = useState(false);
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);

  const [gwSettings, setGwSettings] = useState(organization.payment_gateway_settings);
  const [savingSettings, setSavingSettings] = useState(false);

  async function startCheckout(paymentType: "full" | "partial" | "pending" | "link") {
    if (!selectedAdm) {
      toast.error("Select an admission with pending balance.");
      return;
    }

    const amountPaise =
      paymentType === "pending" || paymentType === "full"
        ? selectedAdm.pending_amount_paise
        : rupeesToPaise(amountRupees);

    if (amountPaise <= 0 || amountPaise > selectedAdm.pending_amount_paise) {
      toast.error("Enter an amount between ₹1 and the pending balance.");
      return;
    }

    setProcessing(true);
    setGeneratedLink(null);
    try {
      const res = await fetch("/api/razorpay/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          admission_id: selectedAdm.id,
          amount_paise: amountPaise,
          idempotency_key: `adm-${selectedAdm.id}-${Date.now()}`,
          payment_type: paymentType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Unable to create Razorpay order");
        return;
      }

      if (paymentType === "link" && data.paymentLinkUrl) {
        setGeneratedLink(data.paymentLinkUrl);
        toast.success("Razorpay payment link generated");
        router.refresh();
        return;
      }

      if (!window.Razorpay) {
        toast.error("Razorpay Checkout script not loaded yet. Please retry.");
        return;
      }

      const rzp = new window.Razorpay({
        key: data.keyId,
        amount: data.amountPaise,
        currency: "INR",
        name: organization.name,
        description: `Admission Fee — ${selectedAdm.admission_code}`,
        order_id: data.orderId,
        prefill: {
          name: selectedAdm.students?.full_name || "",
          contact: selectedAdm.students?.mobile || "",
          email: selectedAdm.students?.email || "",
        },
        theme: { color: "#7c3aed" },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const verifyRes = await fetch("/api/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(response),
          });
          const verifyData = await verifyRes.json();
          if (!verifyRes.ok) {
            toast.error(verifyData.error || "Payment signature verification failed");
            return;
          }
          toast.success("Payment verified & receipt generated!");
          router.refresh();
        },
      });
      rzp.open();
    } finally {
      setProcessing(false);
    }
  }

  async function handleRefund(tx: GatewayTxRow) {
    const reason = prompt("Enter refund reason:");
    if (!reason || reason.trim().length < 3) return;
    const res = await fetch("/api/razorpay/refund", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        gateway_transaction_id: tx.id,
        amount_paise: tx.amount_paise,
        reason: reason.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Refund failed");
      return;
    }
    toast.success("Refund initiated & reversal posted");
    router.refresh();
  }

  async function saveGatewaySettings() {
    setSavingSettings(true);
    try {
      const res = await fetch("/api/razorpay/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(gwSettings),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update settings");
        return;
      }
      toast.success("Gateway configuration updated");
      router.refresh();
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="space-y-6">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload" />

      {!serverConfigured && (
        <div className="rounded-xl border border-orange-300 bg-orange-50 dark:border-orange-900 dark:bg-orange-950/40 p-4 flex items-start gap-3 text-sm">
          <ShieldAlert className="h-5 w-5 text-orange-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-orange-800 dark:text-orange-200">
              Razorpay Test Credentials Not Configured
            </p>
            <p className="text-orange-700 dark:text-orange-300 text-xs mt-0.5">
              Set <code className="font-mono">RAZORPAY_KEY_ID</code>,{" "}
              <code className="font-mono">RAZORPAY_KEY_SECRET</code>, and{" "}
              <code className="font-mono">RAZORPAY_WEBHOOK_SECRET</code> in your server
              environment to execute Razorpay Test Mode transactions.
            </p>
          </div>
        </div>
      )}

      <Tabs defaultValue="checkout">
        <TabsList>
          <TabsTrigger value="checkout">Online Checkout</TabsTrigger>
          <TabsTrigger value="transactions">Gateway Transactions</TabsTrigger>
          <TabsTrigger value="refunds">Refunds</TabsTrigger>
          {canManageGateway && <TabsTrigger value="config">Gateway Configuration</TabsTrigger>}
        </TabsList>

        <TabsContent value="checkout">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-accent" />
                Razorpay Online Fee Collection ({gwSettings.mode.toUpperCase()} MODE)
              </CardTitle>
              <CardDescription>
                Supports UPI, UPI QR, Cards, Net Banking, Wallets, Partial Installments, and
                Payment Links with server-side signature & webhook verification.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {admissions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No admissions with pending balance available for payment.
                </p>
              ) : (
                <>
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label>Select Student Admission</Label>
                      <Select
                        value={selectedAdmissionId}
                        onChange={(e) => {
                          const found = admissions.find((a) => a.id === e.target.value);
                          setSelectedAdmissionId(e.target.value);
                          if (found) setAmountRupees(String(paiseToRupees(found.pending_amount_paise)));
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
                    <div className="space-y-1.5">
                      <Label>Payment Amount (₹)</Label>
                      <Input
                        type="number"
                        min={1}
                        max={selectedAdm ? paiseToRupees(selectedAdm.pending_amount_paise) : undefined}
                        step="0.01"
                        value={amountRupees}
                        onChange={(e) => setAmountRupees(e.target.value)}
                      />
                    </div>
                  </div>

                  {selectedAdm && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 rounded-xl border border-border bg-secondary/40 p-4 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">Total Fee</p>
                        <p className="font-bold">{formatINRFromPaise(selectedAdm.total_amount_paise)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Verified Paid</p>
                        <p className="font-bold text-emerald-600">
                          {formatINRFromPaise(selectedAdm.received_amount_paise)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Pending Balance</p>
                        <p className="font-bold text-orange-600">
                          {formatINRFromPaise(selectedAdm.pending_amount_paise)}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <Button
                      variant="accent"
                      disabled={processing || !serverConfigured}
                      onClick={() => startCheckout("partial")}
                    >
                      <CreditCard className="h-4 w-4" /> Pay ₹{amountRupees} Now
                    </Button>
                    <Button
                      variant="outline"
                      disabled={processing || !serverConfigured}
                      onClick={() => startCheckout("pending")}
                    >
                      Pay Full Pending (
                      {selectedAdm ? formatINRFromPaise(selectedAdm.pending_amount_paise) : "₹0"})
                    </Button>
                    <Button
                      variant="outline"
                      disabled={processing || !serverConfigured}
                      onClick={() => startCheckout("link")}
                    >
                      <Link2 className="h-4 w-4" /> Generate Payment Link
                    </Button>
                  </div>

                  {generatedLink && (
                    <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-3 flex items-center justify-between text-sm">
                      <span>Payment Link Ready: {generatedLink}</span>
                      <Button asChild size="sm" variant="outline">
                        <a href={generatedLink} target="_blank" rel="noreferrer">
                          <ExternalLink className="h-3.5 w-3.5" /> Open
                        </a>
                      </Button>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="transactions">
          <div className="md:hidden space-y-3">
            {transactions.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-muted-foreground">
                  No Razorpay gateway orders created yet.
                </CardContent>
              </Card>
            ) : (
              transactions.map((tx) => (
                <Card key={tx.id}>
                  <CardContent className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-semibold truncate">{tx.razorpay_order_id}</p>
                        <p className="font-heading text-sm font-semibold truncate">
                          {tx.students?.full_name}
                        </p>
                        <p className="font-mono text-muted-foreground">
                          {tx.admissions?.admission_code}
                        </p>
                      </div>
                      <Badge
                        variant={
                          tx.status === "captured"
                            ? "success"
                            : tx.status === "failed"
                            ? "destructive"
                            : "warning"
                        }
                      >
                        {tx.status}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/70 p-2.5">
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={tx.signature_verified ? "success" : "outline"}>
                          Sig {tx.signature_verified ? "OK" : "Pending"}
                        </Badge>
                        <Badge variant={tx.webhook_verified ? "success" : "outline"}>
                          Hook {tx.webhook_verified ? "OK" : "Pending"}
                        </Badge>
                      </div>
                      <p className="text-sm font-bold">{formatINRFromPaise(tx.amount_paise)}</p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-muted-foreground uppercase">
                        {tx.mode} • {formatDateTime(tx.created_at)}
                      </span>
                      <div className="flex gap-2">
                        {tx.payment_id && (
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/api/payments/${tx.payment_id}/receipt`} target="_blank">
                              Receipt
                            </Link>
                          </Button>
                        )}
                        {canRefund && tx.status === "captured" && (
                          <Button size="sm" variant="ghost" onClick={() => handleRefund(tx)}>
                            <RotateCcw className="h-3.5 w-3.5 text-red-600" /> Refund
                          </Button>
                        )}
                      </div>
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
                <TableHead>Order ID</TableHead>
                <TableHead>Student / Admission</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Mode</TableHead>
                <TableHead>Verification</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {transactions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    No Razorpay gateway orders created yet.
                  </TableCell>
                </TableRow>
              ) : (
                transactions.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell className="font-mono text-xs">{tx.razorpay_order_id}</TableCell>
                    <TableCell className="text-xs">
                      <p className="font-medium">{tx.students?.full_name}</p>
                      <p className="font-mono text-muted-foreground">
                        {tx.admissions?.admission_code}
                      </p>
                    </TableCell>
                    <TableCell className="font-semibold">
                      {formatINRFromPaise(tx.amount_paise)}
                    </TableCell>
                    <TableCell className="uppercase text-xs">{tx.mode}</TableCell>
                    <TableCell className="text-xs space-x-1">
                      <Badge variant={tx.signature_verified ? "success" : "outline"}>
                        Sig {tx.signature_verified ? "OK" : "Pending"}
                      </Badge>
                      <Badge variant={tx.webhook_verified ? "success" : "outline"}>
                        Hook {tx.webhook_verified ? "OK" : "Pending"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          tx.status === "captured"
                            ? "success"
                            : tx.status === "failed"
                            ? "destructive"
                            : "warning"
                        }
                      >
                        {tx.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">{formatDateTime(tx.created_at)}</TableCell>
                    <TableCell className="text-right space-x-2">
                      {tx.payment_id && (
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/api/payments/${tx.payment_id}/receipt`} target="_blank">
                            Receipt
                          </Link>
                        </Button>
                      )}
                      {canRefund && tx.status === "captured" && (
                        <Button size="sm" variant="ghost" onClick={() => handleRefund(tx)}>
                          <RotateCcw className="h-3.5 w-3.5 text-red-600" /> Refund
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          </div>
        </TabsContent>

        <TabsContent value="refunds">
          <div className="md:hidden space-y-3">
            {refunds.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-muted-foreground">
                  No refunds recorded.
                </CardContent>
              </Card>
            ) : (
              refunds.map((r) => (
                <Card key={r.id}>
                  <CardContent className="p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold truncate">
                        {r.razorpay_refund_id || r.id}
                      </span>
                      <Badge variant={r.status === "processed" ? "success" : "warning"}>
                        {r.status}
                      </Badge>
                    </div>
                    <p>{r.reason}</p>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-200/60">
                      <span className="text-muted-foreground">{formatDateTime(r.created_at)}</span>
                      <span className="text-sm font-bold">{formatINRFromPaise(r.amount_paise)}</span>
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
                <TableHead>Refund ID</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {refunds.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    No refunds recorded.
                  </TableCell>
                </TableRow>
              ) : (
                refunds.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono text-xs">{r.razorpay_refund_id || r.id}</TableCell>
                    <TableCell className="font-semibold">{formatINRFromPaise(r.amount_paise)}</TableCell>
                    <TableCell>{r.reason}</TableCell>
                    <TableCell>
                      <Badge variant={r.status === "processed" ? "success" : "warning"}>
                        {r.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">{formatDateTime(r.created_at)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          </div>
        </TabsContent>

        {canManageGateway && (
          <TabsContent value="config">
            <Card>
              <CardHeader>
                <CardTitle>Razorpay Gateway Configuration</CardTitle>
                <CardDescription>
                  API secrets are stored strictly in backend environment variables. Live payments
                  remain locked until webhook verification, business approval, and{" "}
                  <code className="font-mono">RAZORPAY_LIVE_MODE_ENABLED=true</code> are active.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label>Gateway Mode</Label>
                    <Select
                      value={gwSettings.mode}
                      onChange={(e) =>
                        setGwSettings({
                          ...gwSettings,
                          mode: e.target.value as "test" | "live",
                        })
                      }
                    >
                      <option value="test">Test Mode (Sandbox)</option>
                      <option value="live">Live Mode (Production)</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Webhook Endpoint URL</Label>
                    <Input readOnly value="/api/razorpay/webhook" />
                  </div>
                </div>
                <div className="flex items-center justify-between border rounded-lg p-3">
                  <span className="text-sm font-medium">Allow Partial Payments</span>
                  <Switch
                    checked={gwSettings.allow_partial_payments}
                    onCheckedChange={(v) =>
                      setGwSettings({ ...gwSettings, allow_partial_payments: v })
                    }
                  />
                </div>
                <div className="flex items-center justify-between border rounded-lg p-3">
                  <span className="text-sm font-medium">Webhook Configured in Razorpay Dashboard</span>
                  <Switch
                    checked={gwSettings.webhook_configured}
                    onCheckedChange={(v) =>
                      setGwSettings({ ...gwSettings, webhook_configured: v })
                    }
                  />
                </div>
                <div className="flex items-center justify-between border rounded-lg p-3">
                  <span className="text-sm font-medium">Business KYC Approved</span>
                  <Switch
                    checked={gwSettings.business_approved}
                    onCheckedChange={(v) =>
                      setGwSettings({ ...gwSettings, business_approved: v })
                    }
                  />
                </div>
                <Button variant="accent" onClick={saveGatewaySettings} disabled={savingSettings}>
                  <CheckCircle2 className="h-4 w-4" />
                  {savingSettings ? "Saving..." : "Save Gateway Configuration"}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
