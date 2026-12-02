import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/rate-limit";

const schema = z.object({
  identifier: z.string().trim().min(2).max(120),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = checkRateLimit(`resolve:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many login attempts. Please wait a minute." }, { status: 429 });
  }

  try {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !serviceKey || serviceKey.startsWith("PASTE_YOUR_")) {
      return NextResponse.json(
        { error: "Paste your full unmasked SUPABASE_SERVICE_ROLE_KEY (sb_secret_...) into .env.local." },
        { status: 503 }
      );
    }

    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid email or username" }, { status: 400 });
    }

    const identifier = parsed.data.identifier.toLowerCase();
    const admin = createAdminClient();

    const isEmail = identifier.includes("@");
    const query = admin
      .from("profiles")
      .select("email, is_active, organization_id, organizations(is_active)")
      .limit(1);

    const { data, error } = isEmail
      ? await query.eq("email", identifier).maybeSingle()
      : await query.eq("username", identifier).maybeSingle();

    if (error) {
      if (error.code === "PGRST205" || error.code === "42P01") {
        return NextResponse.json(
          { error: "Database tables are not created yet. Run supabase/setup_all_with_demo.sql in Supabase SQL Editor." },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const orgRecord = Array.isArray(data.organizations)
      ? data.organizations[0]
      : data.organizations;

    if (!data.is_active || (orgRecord && !orgRecord.is_active)) {
      return NextResponse.json(
        { error: "This account is deactivated. Contact your Main Consultant." },
        { status: 403 }
      );
    }

    return NextResponse.json({ email: data.email });
  } catch {
    return NextResponse.json({ error: "Unable to verify identifier" }, { status: 500 });
  }
}
