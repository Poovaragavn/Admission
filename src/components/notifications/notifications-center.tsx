"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Clock, ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { formatDate, formatDateTime, formatINRFromPaise } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/controls";

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  message: string;
  action_url: string | null;
  is_read: boolean;
  email_status: string;
  whatsapp_status: string;
  created_at: string;
}

interface ReminderRow {
  id: string;
  event_type: string;
  scheduled_for: string;
  pending_amount_paise: number;
  status: string;
  message: string | null;
  admission_id: string;
}

export function NotificationsCenter({
  notifications,
  reminders,
  isMainConsultant,
}: {
  notifications: NotificationRow[];
  reminders: ReminderRow[];
  isMainConsultant: boolean;
}) {
  const router = useRouter();
  const [runningJob, setRunningJob] = useState(false);

  async function markRead(notificationId?: string, markAll = false) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationId, markAll }),
    });
    router.refresh();
  }

  async function triggerReminderScan() {
    setRunningJob(true);
    try {
      const res = await fetch("/api/jobs/reminders", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Reminder scan failed");
        return;
      }
      toast.success(`Reminder scan complete (${data.remindersCreated} new reminders sent)`);
      router.refresh();
    } finally {
      setRunningJob(false);
    }
  }

  return (
    <Tabs defaultValue="notifications">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList>
          <TabsTrigger value="notifications">
            In-App Notifications ({notifications.filter((n) => !n.is_read).length} unread)
          </TabsTrigger>
          <TabsTrigger value="reminders">Automated Payment Reminders</TabsTrigger>
        </TabsList>

        <div className="flex gap-2">
          {notifications.some((n) => !n.is_read) && (
            <Button variant="outline" size="sm" onClick={() => markRead(undefined, true)}>
              <CheckCheck className="h-4 w-4" /> Mark All Read
            </Button>
          )}
          {isMainConsultant && (
            <Button variant="accent" size="sm" onClick={triggerReminderScan} disabled={runningJob}>
              <RefreshCw className={`h-4 w-4 ${runningJob ? "animate-spin" : ""}`} />
              Run Payment Reminder Check
            </Button>
          )}
        </div>
      </div>

      <TabsContent value="notifications" className="space-y-3">
        {notifications.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center space-y-2">
              <Bell className="h-10 w-10 mx-auto text-muted-foreground" />
              <p className="font-heading font-semibold">You are all caught up</p>
              <p className="text-sm text-muted-foreground">
                Real-time notifications for registrations, payments, documents, and commissions
                will appear here.
              </p>
            </CardContent>
          </Card>
        ) : (
          notifications.map((n) => (
            <Card
              key={n.id}
              className={n.is_read ? "opacity-80" : "border-accent/60 bg-accent/5"}
            >
              <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-sm">{n.title}</p>
                    {!n.is_read && <Badge variant="accent">Unread</Badge>}
                    <Badge variant="outline" className="text-[10px]">
                      Email: {n.email_status}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      WhatsApp: {n.whatsapp_status}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{n.message}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(n.created_at)}</p>
                </div>

                <div className="flex items-center gap-2">
                  {!n.is_read && (
                    <Button size="sm" variant="ghost" onClick={() => markRead(n.id)}>
                      Mark Read
                    </Button>
                  )}
                  {n.action_url && (
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      onClick={() => !n.is_read && markRead(n.id)}
                    >
                      <Link href={n.action_url}>
                        Open <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </TabsContent>

      <TabsContent value="reminders" className="space-y-3">
        {reminders.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center space-y-2">
              <Clock className="h-10 w-10 mx-auto text-muted-foreground" />
              <p className="font-heading font-semibold">No scheduled payment reminders yet</p>
            </CardContent>
          </Card>
        ) : (
          reminders.map((r) => (
            <Card key={r.id}>
              <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge variant={r.event_type === "overdue" ? "destructive" : "warning"}>
                      {r.event_type.replace("_", " ").toUpperCase()}
                    </Badge>
                    <Badge variant="outline">{r.status}</Badge>
                    <span className="text-xs text-muted-foreground">
                      Scheduled: {formatDate(r.scheduled_for)}
                    </span>
                  </div>
                  <p className="text-sm">{r.message}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-orange-600">
                    {formatINRFromPaise(r.pending_amount_paise)}
                  </span>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/admissions/${r.admission_id}`}>View Admission</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </TabsContent>
    </Tabs>
  );
}
