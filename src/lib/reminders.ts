import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmailIfConfigured, sendWhatsAppIfConfigured } from "@/lib/messaging";

export async function runPaymentRemindersJob(targetOrgId?: string): Promise<{
  processedOrgs: number;
  remindersCreated: number;
}> {
  const admin = createAdminClient();
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);

  let orgQuery = admin.from("organizations").select("*").eq("is_active", true);
  if (targetOrgId) orgQuery = orgQuery.eq("id", targetOrgId);
  const { data: orgs } = await orgQuery;

  let remindersCreated = 0;

  for (const org of orgs ?? []) {
    const remCfg = org.reminder_settings ?? {
      enabled: true,
      days_before_due: [7, 3, 1],
      remind_on_due_date: true,
      overdue_interval_days: 3,
    };

    if (!remCfg.enabled) continue;

    const { data: admissions } = await admin
      .from("admissions")
      .select(
        "id, admission_code, student_id, total_amount_paise, received_amount_paise, pending_amount_paise, payment_due_date, assigned_agent_id, assigned_head_id, students(full_name, main_consultant_id)"
      )
      .eq("organization_id", org.id)
      .gt("pending_amount_paise", 0)
      .not("payment_due_date", "is", null)
      .not("status", "in", "(cancelled,rejected)");

    for (const adm of admissions ?? []) {
      const dueDate = new Date(adm.payment_due_date + "T00:00:00Z");
      const diffDays = Math.round((dueDate.getTime() - new Date(todayStr + "T00:00:00Z").getTime()) / 86_400_000);

      let eventType: "due_in_advance" | "due_today" | "overdue" | null = null;
      if (diffDays === 0 && remCfg.remind_on_due_date) {
        eventType = "due_today";
      } else if (diffDays > 0 && (remCfg.days_before_due || []).includes(diffDays)) {
        eventType = "due_in_advance";
      } else if (diffDays < 0 && Math.abs(diffDays) % Math.max(1, remCfg.overdue_interval_days || 3) === 0) {
        eventType = "overdue";
      }

      if (!eventType) continue;

      const dedupeKey = `${adm.id}:${eventType}:${todayStr}`;
      const studentRel = Array.isArray(adm.students) ? adm.students[0] : adm.students;
      const recipients = Array.from(
        new Set(
          [adm.assigned_agent_id, adm.assigned_head_id, studentRel?.main_consultant_id].filter(
            Boolean
          )
        )
      ) as string[];

      const summaryMsg = `${studentRel?.full_name || "Student"} (${adm.admission_code}): Total ₹${(
        adm.total_amount_paise / 100
      ).toLocaleString("en-IN")} | Received ₹${(
        adm.received_amount_paise / 100
      ).toLocaleString("en-IN")} | Pending ₹${(
        adm.pending_amount_paise / 100
      ).toLocaleString("en-IN")} | Due: ${adm.payment_due_date}`;

      const { data: inserted, error } = await admin
        .from("payment_reminders")
        .upsert(
          {
            organization_id: org.id,
            admission_id: adm.id,
            student_id: adm.student_id,
            event_type: eventType,
            scheduled_for: todayStr,
            pending_amount_paise: adm.pending_amount_paise,
            status: "sent",
            notified_user_ids: recipients,
            sent_at: new Date().toISOString(),
            dedupe_key: dedupeKey,
            message: summaryMsg,
          },
          { onConflict: "organization_id,dedupe_key", ignoreDuplicates: true }
        )
        .select()
        .maybeSingle();

      if (error || !inserted) continue;
      remindersCreated += 1;

      const { data: recipientProfiles } = await admin
        .from("profiles")
        .select("id, email, phone, whatsapp_number")
        .in("id", recipients);

      for (const rp of recipientProfiles ?? []) {
        const emailResult = await sendEmailIfConfigured({
          enabledByOrg: Boolean(org.settings?.email_notifications_enabled),
          to: rp.email,
          subject: `AdmitFlow Payment Reminder (${eventType.replace("_", " ").toUpperCase()})`,
          html: `<p>${summaryMsg}</p>`,
        });
        const waResult = await sendWhatsAppIfConfigured({
          enabledByOrg: Boolean(org.settings?.whatsapp_notifications_enabled),
          toPhone: rp.whatsapp_number || rp.phone,
          message: summaryMsg,
        });

        await admin.from("notifications").insert({
          organization_id: org.id,
          user_id: rp.id,
          type: eventType === "overdue" ? "payment_overdue" : "payment_reminder",
          title:
            eventType === "overdue"
              ? `Overdue Payment — ${studentRel?.full_name}`
              : `Payment Reminder — ${studentRel?.full_name}`,
          message: summaryMsg,
          entity_type: "admission",
          entity_id: adm.id,
          action_url: `/admissions/${adm.id}`,
          email_status: emailResult.status,
          whatsapp_status: waResult.status,
          delivery_metadata: { email: emailResult.detail, whatsapp: waResult.detail },
        });
      }
    }
  }

  return {
    processedOrgs: (orgs ?? []).length,
    remindersCreated,
  };
}
