"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Receipt,
  Settings,
  Shield,
  User,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { cn, ROLE_LABELS } from "@/lib/format";
import type { Organization, Profile, UserPermissions } from "@/types/database";
import { Button } from "@/components/ui/button";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

interface NavGroup {
  id: string;
  title: string;
  alwaysOpen?: boolean;
  items: NavItem[];
}

interface AppShellProps {
  profile: Profile;
  organization: Organization;
  permissions: UserPermissions;
  initialUnreadCount: number;
  children: React.ReactNode;
}

export function AppShell({
  profile,
  organization,
  permissions,
  initialUnreadCount,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [showAllSections, setShowAllSections] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    main: true,
    team: false,
    catalog: false,
    finance: false,
    analytics: false,
  });

  const isHeadOrAbove = profile.role === "main_consultant" || profile.role === "head";
  const isMain = profile.role === "main_consultant";

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        id: "main",
        title: "Main Menu",
        alwaysOpen: true,
        items: [
          { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, visible: true },
          {
            label: isHeadOrAbove ? "Student Management" : "My Students",
            href: "/students",
            icon: Users,
            visible: true,
          },
          {
            label: isHeadOrAbove ? "Admission Management" : "My Admissions",
            href: "/admissions",
            icon: GraduationCap,
            visible: true,
          },
          { label: "Document Vault", href: "/documents", icon: FileText, visible: true },
          {
            label: "My Commissions",
            href: "/commissions",
            icon: Award,
            visible: !isHeadOrAbove,
          },
          { label: "Notifications", href: "/notifications", icon: Bell, visible: true },
          { label: "My Profile", href: "/profile", icon: User, visible: true },
        ],
      },
      {
        id: "team",
        title: "Team & Hierarchy",
        items: [
          { label: "Organization Hierarchy", href: "/hierarchy", icon: Network, visible: isHeadOrAbove },
          { label: "User Management", href: "/users", icon: UserCog, visible: isHeadOrAbove },
        ],
      },
      {
        id: "catalog",
        title: "Colleges & Courses",
        items: [
          { label: "College Management", href: "/colleges", icon: Building2, visible: isHeadOrAbove },
          { label: "Course Management", href: "/courses", icon: BookOpen, visible: isHeadOrAbove },
        ],
      },
      {
        id: "finance",
        title: "Finance & Payouts",
        items: [
          { label: "Financial Dashboard", href: "/financials", icon: IndianRupee, visible: isHeadOrAbove },
          { label: "Payment Collection", href: "/payments", icon: Wallet, visible: isHeadOrAbove },
          { label: "Payment Gateway", href: "/payment-gateway", icon: CreditCard, visible: isHeadOrAbove },
          { label: "Pending Payments", href: "/pending-payments", icon: Clock, visible: isHeadOrAbove },
          { label: "Agent Payouts & Commissions", href: "/commissions", icon: Award, visible: isHeadOrAbove },
          { label: "Expense Management", href: "/expenses", icon: Receipt, visible: isHeadOrAbove },
        ],
      },
      {
        id: "analytics",
        title: "Reports & Admin",
        items: [
          { label: "Reports & Analytics", href: "/reports", icon: BarChart3, visible: isHeadOrAbove },
          { label: "Excel Import / Export", href: "/excel", icon: FileSpreadsheet, visible: isHeadOrAbove },
          { label: "Activity Logs", href: "/activity-logs", icon: Activity, visible: isHeadOrAbove },
          {
            label: "Settings",
            href: "/settings",
            icon: Settings,
            visible: isMain || (isHeadOrAbove && permissions.can_manage_gateway),
          },
        ],
      },
    ],
    [isHeadOrAbove, isMain, permissions.can_manage_gateway]
  );

  const activeGroupId = useMemo(() => {
    for (const group of navGroups) {
      if (
        group.items.some(
          (item) =>
            item.visible &&
            (pathname === item.href ||
              (item.href !== "/dashboard" && pathname.startsWith(item.href + "/")))
        )
      ) {
        return group.id;
      }
    }
    return "main";
  }, [navGroups, pathname]);

  const topQuickNav = useMemo(
    () => [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Students", href: "/students", icon: Users },
      { label: "Admissions", href: "/admissions", icon: GraduationCap },
      {
        label: isHeadOrAbove ? "Agent Payouts" : "Commissions",
        href: "/commissions",
        icon: Award,
      },
      { label: "Profile", href: "/profile", icon: User },
    ],
    [isHeadOrAbove]
  );

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`notifications:${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${profile.id}`,
        },
        async () => {
          const { count } = await supabase
            .from("notifications")
            .select("*", { count: "exact", head: true })
            .eq("user_id", profile.id)
            .eq("is_read", false);
          setUnreadCount(count ?? 0);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile.id]);

  function toggleGroup(id: string) {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function handleToggleShowAll() {
    const next = !showAllSections;
    setShowAllSections(next);
    setOpenGroups({
      main: true,
      team: next,
      catalog: next,
      finance: next,
      analytics: next,
    });
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    toast.success("Signed out safely");
    router.push("/login");
    router.refresh();
  }

  const visibleGroups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => i.visible) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="pastel-mesh-bg min-h-screen w-full flex overflow-x-hidden text-foreground">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/20 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Clean Translucent Pastel Sidebar matching reference */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-[84vw] max-w-[300px] lg:w-68 bg-white lg:bg-white/75 border-r border-white/90 flex flex-col shadow-[6px_0_28px_-14px_rgba(99,115,148,0.16)] transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/50">
          <Link href="/dashboard" className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-[#181c24] text-white flex items-center justify-center shadow-sm shrink-0">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-heading text-base font-bold text-[#181c24] leading-none">
                AdmitFlow
              </p>
              <p className="text-[11px] text-slate-500 truncate max-w-[155px] mt-1">
                {organization.name}
              </p>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-500 hover:text-slate-800"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {organization.is_demo && (
          <div className="mx-4 mt-3 rounded-full bg-white/85 border border-white px-3 py-1.5 text-xs text-slate-600 flex items-center gap-2 shadow-2xs">
            <Shield className="h-3.5 w-3.5 text-slate-700 shrink-0" />
            <span>Demo Consultancy Mode</span>
          </div>
        )}

        {isHeadOrAbove && visibleGroups.length > 1 && (
          <div className="px-4 pt-3">
            <button
              type="button"
              onClick={handleToggleShowAll}
              className="w-full flex items-center justify-between rounded-full border border-white/90 bg-white/80 hover:bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors cursor-pointer shadow-2xs"
            >
              <span className="flex items-center gap-2">
                {showAllSections ? (
                  <EyeOff className="h-3.5 w-3.5 text-slate-700" />
                ) : (
                  <Eye className="h-3.5 w-3.5 text-slate-700" />
                )}
                <span>{showAllSections ? "Hide Extra Sections" : "Show All Sections"}</span>
              </span>
              <span className="text-[10px] text-slate-400">
                {showAllSections ? "Compact" : "Expand"}
              </span>
            </button>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
          {visibleGroups.map((group) => {
            const isOpen =
              group.alwaysOpen ||
              showAllSections ||
              Boolean(openGroups[group.id]) ||
              activeGroupId === group.id;

            return (
              <div key={group.id} className="space-y-1">
                {!group.alwaysOpen ? (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <span>{group.title}</span>
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </button>
                ) : (
                  <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {group.title}
                  </p>
                )}

                {isOpen && (
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active =
                        pathname === item.href ||
                        (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"));
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setSidebarOpen(false)}
                          className={cn(
                            "flex items-center justify-between rounded-full px-3.5 py-2 text-sm font-medium transition-all",
                            active
                              ? "bg-[#181c24] text-white shadow-sm"
                              : "text-slate-600 hover:bg-white/80 hover:text-[#181c24]"
                          )}
                        >
                          <span className="flex items-center gap-3">
                            <Icon
                              className={cn(
                                "h-4 w-4 shrink-0",
                                active ? "text-white" : "text-slate-500"
                              )}
                            />
                            <span>{item.label}</span>
                          </span>
                          {item.href === "/notifications" && unreadCount > 0 && (
                            <span
                              className={cn(
                                "ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold",
                                active ? "bg-white text-[#181c24]" : "bg-[#181c24] text-white"
                              )}
                            >
                              {unreadCount}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="p-4 space-y-2 border-t border-slate-200/50">
          <Button
            variant="outline"
            size="sm"
            onClick={handleLogout}
            className="w-full justify-start rounded-full"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </Button>
        </div>
      </aside>

      {/* Full-Page Main Area */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 min-h-screen">
        <header className="sticky top-0 z-30 h-16 border-b border-white/85 bg-white/70 px-3.5 sm:px-7 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-full p-2 hover:bg-white/80"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="font-heading text-sm sm:text-base font-semibold text-foreground truncate">
                {organization.name}
              </p>
              <p className="text-[11px] text-muted-foreground hidden sm:block truncate">
                {ROLE_LABELS[profile.role]} • {profile.user_code}
              </p>
            </div>
          </div>

          <div className="hidden xl:flex items-center gap-1 rounded-full border border-white/90 bg-white/75 p-1 shadow-2xs">
            {topQuickNav.map((tab) => {
              const TabIcon = tab.icon;
              const isActive =
                pathname === tab.href ||
                (tab.href !== "/dashboard" && pathname.startsWith(tab.href + "/"));
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors",
                    isActive
                      ? "bg-[#181c24] text-white"
                      : "text-slate-600 hover:bg-white hover:text-[#181c24]"
                  )}
                >
                  <TabIcon className="h-3.5 w-3.5" />
                  {tab.label}
                </Link>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/90 bg-white/80 hover:bg-white"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4 text-slate-600" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 rounded-full bg-[#181c24] text-[10px] font-bold text-white flex items-center justify-center">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </Link>

            <Link
              href="/profile"
              className="flex items-center gap-2.5 rounded-full border border-white/90 bg-white/80 pl-1.5 pr-3.5 py-1 text-sm hover:bg-white transition-colors"
            >
              <div className="h-7 w-7 rounded-full bg-[#181c24] text-white flex items-center justify-center text-xs font-bold">
                {profile.full_name.slice(0, 2).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <p className="text-xs font-semibold text-foreground max-w-[120px] truncate">
                  {profile.full_name}
                </p>
                <p className="text-[10px] text-muted-foreground">{ROLE_LABELS[profile.role]}</p>
              </div>
            </Link>
          </div>
        </header>

        <main className="flex-1 w-full min-w-0 p-3.5 sm:p-6 lg:p-7 space-y-5 sm:space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
