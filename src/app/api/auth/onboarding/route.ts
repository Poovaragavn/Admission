import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/rate-limit";
import { getDefaultPermissionsForRole } from "@/lib/auth";
import { logActivity } from "@/lib/audit";

const onboardingSchema = z.object({
  organizationName: z.string().trim().min(2).max(120),
  fullName: z.string().trim().min(2).max(120),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(40)
    .regex(/^[a-z0-9_.-]+$/, "Username may contain only letters, numbers, dots, underscores, and hyphens"),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().min(8).max(20),
  password: z.string().min(8).max(72),
});

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = checkRateLimit(`onboarding:${ip}`, 5, 300_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many onboarding requests. Please wait." }, { status: 429 });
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
    const parsed = onboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const { organizationName, fullName, username, email, phone, password } = parsed.data;
    const admin = createAdminClient();

    // Create auth user first
    const { data: authData, error: authError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role: "main_consultant" },
    });

    if (authError || !authData.user) {
      return NextResponse.json(
        { error: authError?.message || "Failed to create consultant account" },
        { status: 400 }
      );
    }

    const userId = authData.user.id;
    const slug = `${slugify(organizationName)}-${Date.now().toString(36).slice(-4)}`;

    // Create clean organization (never populated with demo records)
    const { data: org, error: orgError } = await admin
      .from("organizations")
      .insert({
        name: organizationName,
        slug,
        email,
        phone,
        is_demo: false,
        is_active: true,
      })
      .select()
      .single();

    if (orgError || !org) {
      await admin.auth.admin.deleteUser(userId);
      return NextResponse.json({ error: orgError?.message || "Failed to create organization" }, { status: 500 });
    }

    const { error: profileError } = await admin.from("profiles").insert({
      id: userId,
      organization_id: org.id,
      user_code: "CON-0001",
      username,
      email,
      full_name: fullName,
      phone,
      role: "main_consultant",
      is_active: true,
    });

    if (profileError) {
      await admin.from("organizations").delete().eq("id", org.id);
      await admin.auth.admin.deleteUser(userId);
      return NextResponse.json({ error: profileError.message }, { status: 400 });
    }

    await admin.from("user_hierarchy").insert({
      organization_id: org.id,
      user_id: userId,
      parent_id: null,
      root_consultant_id: userId,
    });

    await admin.from("user_permissions").insert({
      organization_id: org.id,
      user_id: userId,
      ...getDefaultPermissionsForRole("main_consultant"),
    });

    await logActivity({
      organizationId: org.id,
      userId,
      action: "organization_onboarded",
      entityType: "organization",
      entityId: org.id,
      newValue: { organizationName, email, role: "main_consultant" },
    });

    return NextResponse.json({
      success: true,
      organizationId: org.id,
      userId,
      message: "Consultancy workspace created with clean empty business data.",
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Onboarding failed" }, { status: 500 });
  }
}
