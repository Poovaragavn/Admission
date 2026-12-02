import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth";
import { runPaymentRemindersJob } from "@/lib/reminders";

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    const result = await runPaymentRemindersJob();
    return NextResponse.json({ ok: true, ...result });
  }

  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.profile.role !== "main_consultant") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await runPaymentRemindersJob(ctx.organization.id);
  return NextResponse.json({ ok: true, ...result });
}
