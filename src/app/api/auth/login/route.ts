import { NextRequest, NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/rate-limit";

const loginSchema = z.object({
  identifier: z.string().trim().min(2).max(120),
  password: z.string().min(1).max(200),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = checkRateLimit(`login:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait a minute." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please enter valid login credentials." },
        { status: 400 }
      );
    }

    const identifier = parsed.data.identifier.toLowerCase();
    const password = parsed.data.password;
    const isEmail = identifier.includes("@");

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.json(
        { error: "Supabase URL or anon key is not configured." },
        { status: 503 }
      );
    }

    const hasAdmin = Boolean(serviceKey) && !serviceKey!.startsWith("PASTE_YOUR_");
    const forwardedProto = req.headers.get("x-forwarded-proto");
    const isHttps =
      forwardedProto !== null
        ? forwardedProto.split(",")[0].trim() === "https"
        : req.nextUrl.protocol === "https:";

    const pendingCookies: Array<{ name: string; value: string; options: CookieOptions }> = [];

    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
          pendingCookies.push(...cookiesToSet);
        },
      },
    });

    function jsonWithCookies(payload: unknown, status = 200) {
      const res = NextResponse.json(payload, { status });
      pendingCookies.forEach(({ name, value, options }) => {
        res.cookies.set(name, value, {
          ...options,
          // Allow cookies over http://192.168.x.x LAN testing on mobile browsers
          secure: isHttps ? (options.secure ?? true) : false,
        });
      });
      return res;
    }

    if (isEmail) {
      const signInPromise = supabase.auth.signInWithPassword({
        email: identifier,
        password,
      });

      const statusPromise = hasAdmin
        ? createAdminClient()
            .from("profiles")
            .select("is_active, organizations(is_active)")
            .eq("email", identifier)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null });

      const [{ error: signInError }, { data: profileRow, error: profileError }] = await Promise.all([
        signInPromise,
        statusPromise,
      ]);

      if (profileError && (profileError.code === "PGRST205" || profileError.code === "42P01")) {
        return NextResponse.json(
          {
            error:
              "Database tables are not created yet. Run supabase/setup_all_with_demo.sql in Supabase SQL Editor.",
          },
          { status: 503 }
        );
      }

      if (profileRow) {
        const orgRecord = Array.isArray(profileRow.organizations)
          ? profileRow.organizations[0]
          : profileRow.organizations;

        if (!profileRow.is_active || (orgRecord && !orgRecord.is_active)) {
          await supabase.auth.signOut();
          return jsonWithCookies(
            { error: "This account is deactivated. Contact your Main Consultant." },
            403
          );
        }
      }

      if (signInError) {
        return NextResponse.json(
          { error: signInError.message || "Invalid credentials" },
          { status: 401 }
        );
      }

      return jsonWithCookies({ ok: true });
    }

    if (!hasAdmin) {
      return NextResponse.json(
        {
          error:
            "Paste your full unmasked SUPABASE_SERVICE_ROLE_KEY (sb_secret_...) into .env.local.",
        },
        { status: 503 }
      );
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("profiles")
      .select("email, is_active, organizations(is_active)")
      .eq("username", identifier)
      .maybeSingle();

    if (error) {
      if (error.code === "PGRST205" || error.code === "42P01") {
        return NextResponse.json(
          {
            error:
              "Database tables are not created yet. Run supabase/setup_all_with_demo.sql in Supabase SQL Editor.",
          },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!data?.email) {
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

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: data.email,
      password,
    });

    if (signInError) {
      return NextResponse.json(
        { error: signInError.message || "Invalid credentials" },
        { status: 401 }
      );
    }

    return jsonWithCookies({ ok: true });
  } catch {
    return NextResponse.json({ error: "Unable to sign in. Please try again." }, { status: 500 });
  }
}
