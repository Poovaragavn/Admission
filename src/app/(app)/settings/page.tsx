import { redirect } from "next/navigation";
import { requireActiveUser } from "@/lib/auth";
import { SettingsForm } from "@/components/settings/settings-form";

export default async function SettingsPage() {
  const ctx = await requireActiveUser();
  if (ctx.profile.role !== "main_consultant") {
    redirect("/dashboard");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight">System Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Configure consultancy profile, duplicate checks, notification channels, and reminder
          schedules.
        </p>
      </div>
      <SettingsForm organization={ctx.organization} />
    </div>
  );
}
