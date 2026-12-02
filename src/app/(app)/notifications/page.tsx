import { requireActiveUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NotificationsCenter } from "@/components/notifications/notifications-center";

export default async function NotificationsPage() {
  const ctx = await requireActiveUser();
  const supabase = await createClient();

  const [{ data: notifications }, { data: reminders }] = await Promise.all([
    supabase
      .from("notifications")
      .select("*")
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("payment_reminders")
      .select("*")
      .eq("organization_id", ctx.organization.id)
      .order("scheduled_for", { ascending: false })
      .limit(50),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">
          Notification Center & Payment Reminders
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Real-time alerts, automated fee reminders, and external channel delivery tracking.
        </p>
      </div>
      <NotificationsCenter
        notifications={notifications ?? []}
        reminders={reminders ?? []}
        isMainConsultant={ctx.profile.role === "main_consultant"}
      />
    </div>
  );
}
