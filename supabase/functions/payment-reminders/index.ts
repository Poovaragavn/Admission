// Supabase Scheduled Edge Function: Automated Payment Reminders
// Deploy with: supabase functions deploy payment-reminders
// Schedule via Supabase Cron / pg_cron to call this function daily

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get("CRON_SECRET");
  if (cronSecret && req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }

  const appUrl = Deno.env.get("APP_URL");
  if (appUrl && cronSecret) {
    const res = await fetch(`${appUrl}/api/jobs/reminders`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cronSecret}` },
    });
    const body = await res.json();
    return new Response(JSON.stringify(body), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // Fallback direct Supabase reminder scan
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  );

  const todayStr = new Date().toISOString().slice(0, 10);
  const { data: overdue } = await supabase
    .from("admissions")
    .select("id, organization_id, admission_code, student_id, pending_amount_paise, payment_due_date, assigned_agent_id, assigned_head_id")
    .gt("pending_amount_paise", 0)
    .lte("payment_due_date", todayStr)
    .not("status", "in", "(cancelled,rejected)");

  return new Response(
    JSON.stringify({ ok: true, scanned: (overdue ?? []).length, date: todayStr }),
    { headers: { "Content-Type": "application/json" } }
  );
});
