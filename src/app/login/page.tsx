"use client";

import { Suspense, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Award,
  Compass,
  Eye,
  EyeOff,
  GraduationCap,
  HeartHandshake,
  Lock,
  Sparkles,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ADMISSION_HINTS = [
  {
    id: "guidance",
    label: "Guidance",
    thought: "Right guidance turns hesitation into confident enrollment.",
    Icon: Compass,
    tint: "bg-[#e7f7ef] text-emerald-700 border-white",
    delay: "0s",
  },
  {
    id: "fit",
    label: "Right Fit",
    thought: "Every confirmed admission opens a lifelong chapter of growth.",
    Icon: GraduationCap,
    tint: "bg-[#eef0ff] text-indigo-700 border-white",
    delay: "1.2s",
  },
  {
    id: "trust",
    label: "Trust",
    thought: "Listen to dreams first — the right college match follows naturally.",
    Icon: HeartHandshake,
    tint: "bg-[#fff1e6] text-amber-700 border-white",
    delay: "2.1s",
  },
  {
    id: "future",
    label: "Future",
    thought: "One clear milestone today builds a brighter career tomorrow.",
    Icon: Award,
    tint: "bg-[#f3eaff] text-violet-700 border-white",
    delay: "0.7s",
  },
];

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="pastel-mesh-bg min-h-screen" />}>
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect") || "/dashboard";
  const redirectTo =
    rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") ? rawRedirect : "/dashboard";
  const errorParam = searchParams.get("error");

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [activeHintId, setActiveHintId] = useState<string | null>(null);

  const activeHint = ADMISSION_HINTS.find((h) => h.id === activeHintId) ?? null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!identifier.trim() || !password) {
      const msg = "Please enter your email or username and password.";
      setFormError(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Invalid credentials";
        setFormError(msg);
        toast.error(msg);
        setLoading(false);
        return;
      }

      toast.success("Signed in");
      // Full navigation ensures fresh auth cookies are attached and avoids stale prefetched redirects
      window.location.assign(redirectTo);
    } catch {
      const msg = "Unable to sign in. Please check your connection and try again.";
      setFormError(msg);
      toast.error(msg);
      setLoading(false);
    }
  }

  return (
    <div className="pastel-mesh-bg min-h-screen w-full flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      <div className="w-full max-w-[900px] flex flex-col md:flex-row items-center justify-center gap-6 md:gap-12">
        {/* Left Side: Luminous Background-Blended Sri Vinayagar */}
        <div className="flex flex-col items-center justify-center shrink-0 select-none">
          <div className="relative flex items-center justify-center">
            <div
              aria-hidden="true"
              className="absolute inset-0 scale-110 rounded-full bg-gradient-to-tr from-[#ffe9d2]/65 via-[#f3ecff]/45 to-[#dff5ec]/65"
            />
            <Image
              src="/images/vinayagar.jpg"
              alt="Sri Vinayagar"
              width={256}
              height={256}
              priority
              className="relative h-28 w-28 sm:h-44 sm:w-44 md:h-60 md:w-60 rounded-full object-cover"
              style={{
                maskImage: "radial-gradient(circle, black 55%, rgba(0,0,0,0.65) 76%, transparent 98%)",
                WebkitMaskImage:
                  "radial-gradient(circle, black 55%, rgba(0,0,0,0.65) 76%, transparent 98%)",
              }}
            />
          </div>
          <p className="hidden md:block mt-4 text-[10px] font-medium uppercase tracking-[0.22em] text-slate-500">
            Sri Vinayagar • Auspicious Beginnings
          </p>
        </div>

        {/* Right Side: Silk-Blended Premium Sign-In Card (all elements inside) */}
        <div className="relative w-full max-w-[390px]">
          <div className="relative z-10 rounded-[30px] border border-white/85 bg-white/45 p-6 sm:p-8 shadow-[0_24px_60px_-20px_rgba(88,100,145,0.18)] space-y-5">
            {/* Brand Lockup */}
            <div className="flex flex-col items-center text-center space-y-2">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-full border border-white bg-gradient-to-br from-[#181c24] via-[#2c3347] to-[#4e38d1] text-white flex items-center justify-center shadow-sm">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div className="text-left">
                  <h1 className="font-heading text-xl font-bold text-[#181c24] leading-none tracking-tight">
                    AdmitFlow
                  </h1>
                  <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#4e38d1] mt-1">
                    Consultancy Portal
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-600 pt-0.5">
                Turn Dreams Into Real{" "}
                <span className="font-semibold text-[#181c24]">Admissions</span>
              </p>
            </div>

            {/* Interactive floating circles inside card + admission thought capsule */}
            <div className="flex flex-col items-center space-y-2.5">
              <div className="flex items-center justify-center gap-3">
                {ADMISSION_HINTS.map((hint) => {
                  const Icon = hint.Icon;
                  const isSelected = activeHintId === hint.id;
                  return (
                    <button
                      key={hint.id}
                      type="button"
                      onClick={() => setActiveHintId(isSelected ? null : hint.id)}
                      onMouseEnter={() => setActiveHintId(hint.id)}
                      style={{ animationDelay: hint.delay }}
                      aria-label={hint.label}
                      title={`Touch for admission thought: ${hint.label}`}
                      className={`animate-float-slow h-10 w-10 rounded-full border-2 ${hint.tint} shadow-sm flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer ${
                        isSelected ? "scale-110 shadow-md" : ""
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  const nextIndex = activeHint
                    ? (ADMISSION_HINTS.findIndex((h) => h.id === activeHint.id) + 1) %
                      ADMISSION_HINTS.length
                    : 0;
                  setActiveHintId(ADMISSION_HINTS[nextIndex].id);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/90 bg-white/70 hover:bg-white/90 px-3.5 py-1.5 text-[11px] text-slate-700 text-center transition-colors cursor-pointer max-w-full shadow-2xs"
              >
                <Sparkles className="h-3 w-3 shrink-0 text-[#6344f5]" />
                <span>
                  {activeHint
                    ? activeHint.thought
                    : "Touch a floating circle for an admission thought"}
                </span>
              </button>
            </div>

            {errorParam === "account_inactive" && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50/90 px-3.5 py-2 text-xs text-rose-700 text-center">
                Account deactivated. Contact your Main Consultant.
              </div>
            )}

            {formError && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50/90 px-3.5 py-2 text-xs text-rose-700 text-center">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <Label htmlFor="identifier" className="text-xs font-medium text-slate-700 pl-1">
                  Email or Username
                </Label>
                <div className="relative">
                  <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
                  <Input
                    id="identifier"
                    type="text"
                    placeholder="name@consultancy.com"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="h-11 rounded-2xl border-white/95 bg-white/75 pl-10 pr-4 text-sm shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] focus-visible:bg-white"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between px-1">
                  <Label htmlFor="password" className="text-xs font-medium text-slate-700">
                    Password
                  </Label>
                  <Link
                    href="/forgot-password"
                    className="text-[11px] font-medium text-slate-600 hover:text-[#181c24] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    className="h-11 rounded-2xl border-white/95 bg-white/75 pl-10 pr-10 text-sm shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] focus-visible:bg-white"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3.5 top-3.5 text-slate-400 hover:text-slate-800 cursor-pointer"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-full font-semibold bg-gradient-to-r from-[#141821] via-[#1f2634] to-[#141821] text-white hover:opacity-95 mt-1 cursor-pointer shadow-[0_12px_26px_-8px_rgba(24,28,36,0.45)]"
              >
                <span>{loading ? "Signing in..." : "Sign In"}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            <p className="text-center text-xs text-slate-600 pt-1">
              New consultancy?{" "}
              <Link
                href="/onboarding"
                className="font-semibold text-[#181c24] hover:underline"
              >
                Create account
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
