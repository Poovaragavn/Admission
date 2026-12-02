import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const markSchema = z.object({
  notificationId: z.string().uuid().optional(),
  markAll: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const parsed = markSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  const supabase = await createClient();
  const now = new Date().toISOString();

  if (parsed.data.markAll) {
    await supabase
      .from("notifications")
      .update({ is_read: true, read_at: now })
      .eq("user_id", ctx.userId)
      .eq("is_read", false);
  } else if (parsed.data.notificationId) {
    await supabase
      .from("notifications")
      .update({ is_read: true, read_at: now })
      .eq("id", parsed.data.notificationId)
      .eq("user_id", ctx.userId);
  }

  return NextResponse.json({ success: true });
}
