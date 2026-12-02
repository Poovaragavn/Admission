"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Organization } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/controls";

export function SettingsForm({ organization }: { organization: Organization }) {
  const router = useRouter();
  const [name, setName] = useState(organization.name);
  const [email, setEmail] = useState(organization.email || "");
  const [phone, setPhone] = useState(organization.phone || "");
  const [address, setAddress] = useState(organization.address || "");

  const [dupMobile, setDupMobile] = useState(organization.settings?.duplicate_check_mobile ?? true);
  const [dupEmail, setDupEmail] = useState(organization.settings?.duplicate_check_email ?? false);
  const [emailNotifs, setEmailNotifs] = useState(
    organization.settings?.email_notifications_enabled ?? false
  );
  const [whatsappNotifs, setWhatsappNotifs] = useState(
    organization.settings?.whatsapp_notifications_enabled ?? false
  );

  const [remindersEnabled, setRemindersEnabled] = useState(
    organization.reminder_settings?.enabled ?? true
  );
  const [daysBefore, setDaysBefore] = useState(
    (organization.reminder_settings?.days_before_due ?? [7, 3, 1]).join(", ")
  );
  const [remindOnDue, setRemindOnDue] = useState(
    organization.reminder_settings?.remind_on_due_date ?? true
  );
  const [overdueDays, setOverdueDays] = useState(
    String(organization.reminder_settings?.overdue_interval_days ?? 3)
  );
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const parsedDays = daysBefore
        .split(",")
        .map((x) => parseInt(x.trim(), 10))
        .filter((n) => !Number.isNaN(n) && n >= 0 && n <= 90);

      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email: email || null,
          phone: phone || null,
          address: address || null,
          settings: {
            duplicate_check_mobile: dupMobile,
            duplicate_check_email: dupEmail,
            email_notifications_enabled: emailNotifs,
            whatsapp_notifications_enabled: whatsappNotifs,
          },
          reminder_settings: {
            enabled: remindersEnabled,
            days_before_due: parsedDays.length ? parsedDays : [7, 3, 1],
            remind_on_due_date: remindOnDue,
            overdue_interval_days: Math.max(1, parseInt(overdueDays, 10) || 3),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save settings");
        return;
      }
      toast.success("Organization settings saved");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleCleanupDemo() {
    if (
      !confirm(
        "This will permanently delete the demo organization and all demo records. Proceed?"
      )
    ) {
      return;
    }
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cleanup_demo" }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Demo cleanup failed");
      return;
    }
    toast.success("Demo organization cleaned up.");
    router.push("/login");
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Consultancy Profile</CardTitle>
          <CardDescription>Organization details used on receipts and reports.</CardDescription>
        </CardHeader>
        <CardContent className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Organization Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label>Contact Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Contact Phone</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Office Address</Label>
            <Input value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <div className="grid md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Registration & Notification Rules</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Duplicate Mobile Check</p>
                <p className="text-xs text-muted-foreground">Prevent duplicate student mobiles</p>
              </div>
              <Switch checked={dupMobile} onCheckedChange={setDupMobile} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Duplicate Email Check</p>
                <p className="text-xs text-muted-foreground">Block duplicate student emails</p>
              </div>
              <Switch checked={dupEmail} onCheckedChange={setDupEmail} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Email Notifications</p>
                <p className="text-xs text-muted-foreground">Requires RESEND_API_KEY in server env</p>
              </div>
              <Switch checked={emailNotifs} onCheckedChange={setEmailNotifs} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">WhatsApp Business Notifications</p>
                <p className="text-xs text-muted-foreground">Requires Meta WhatsApp credentials</p>
              </div>
              <Switch checked={whatsappNotifs} onCheckedChange={setWhatsappNotifs} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Automated Payment Reminder Schedule</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Enable Automated Reminders</p>
              <Switch checked={remindersEnabled} onCheckedChange={setRemindersEnabled} />
            </div>
            <div className="space-y-1.5">
              <Label>Advance Reminder Days (comma-separated)</Label>
              <Input value={daysBefore} onChange={(e) => setDaysBefore(e.target.value)} />
            </div>
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Remind on Due Date</p>
              <Switch checked={remindOnDue} onCheckedChange={setRemindOnDue} />
            </div>
            <div className="space-y-1.5">
              <Label>Overdue Repeat Interval (days)</Label>
              <Input
                type="number"
                min={1}
                value={overdueDays}
                onChange={(e) => setOverdueDays(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <Button type="submit" variant="accent" disabled={saving}>
        <Save className="h-4 w-4" />
        {saving ? "Saving..." : "Save System Settings"}
      </Button>

      {organization.is_demo && (
        <Card className="border-red-300 dark:border-red-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" />
              Safe Demo Data Cleanup
            </CardTitle>
            <CardDescription>
              This workspace is flagged as a Demo Organization. Cleaning up removes all seeded
              demo records safely without affecting real customer organizations.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" variant="destructive" onClick={handleCleanupDemo}>
              <Trash2 className="h-4 w-4" /> Purge Demo Dataset
            </Button>
          </CardContent>
        </Card>
      )}
    </form>
  );
}
