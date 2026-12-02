"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, ShieldCheck, UserCheck, UserX } from "lucide-react";
import { toast } from "sonner";
import { ROLE_LABELS } from "@/lib/format";
import type { Profile, UserPermissions, UserRole } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/controls";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface UsersManagerProps {
  users: Array<Profile & { permissions?: UserPermissions | null }>;
  currentUserId: string;
  isMainConsultant: boolean;
  canCreate: boolean;
}

const PERMISSION_KEYS: Array<{ key: keyof UserPermissions; label: string }> = [
  { key: "can_create_subordinates", label: "Create Subordinate Users" },
  { key: "can_reassign_users", label: "Reassign Hierarchy Parents" },
  { key: "can_manage_colleges", label: "Manage Colleges" },
  { key: "can_manage_courses", label: "Manage Courses" },
  { key: "can_view_team_financials", label: "View Team Financials" },
  { key: "can_record_payments", label: "Record Student Payments" },
  { key: "can_verify_payments", label: "Verify / Approve Payments" },
  { key: "can_reverse_payments", label: "Reverse Payments & Issue Refunds" },
  { key: "can_manage_commissions", label: "Manage Commission Rules" },
  { key: "can_approve_commissions", label: "Approve Commissions" },
  { key: "can_pay_commissions", label: "Settle / Pay Commissions" },
  { key: "can_manage_expenses", label: "Create Expenses" },
  { key: "can_approve_expenses", label: "Approve Expenses" },
  { key: "can_verify_documents", label: "Verify Student Documents" },
  { key: "can_delete_documents", label: "Delete Student Documents" },
  { key: "can_import_excel", label: "Import Excel / CSV" },
  { key: "can_export_reports", label: "Export Business Reports" },
  { key: "can_manage_gateway", label: "Configure Payment Gateway" },
  { key: "can_view_activity_logs", label: "View Audit Activity Logs" },
];

export function UsersManager({
  users,
  currentUserId,
  isMainConsultant,
  canCreate,
}: UsersManagerProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [permUser, setPermUser] = useState<(Profile & { permissions?: UserPermissions | null }) | null>(
    null
  );
  const [permState, setPermState] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    fullName: "",
    username: "",
    email: "",
    phone: "",
    role: "admission_agent" as Exclude<UserRole, "main_consultant">,
    parentId: currentUserId,
    creationMode: "password" as "password" | "invite",
    password: "",
  });

  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      u.full_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.phone.toLowerCase().includes(q) ||
      u.user_code.toLowerCase().includes(q);
    const matchesRole = roleFilter === "all" || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create user");
        return;
      }
      toast.success(`Created user ${data.userCode}`);
      setCreateOpen(false);
      router.refresh();
    } catch {
      toast.error("Network error creating user");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(u: Profile) {
    const res = await fetch(`/api/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !u.is_active }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Failed");
      return;
    }
    toast.success(u.is_active ? "Account deactivated" : "Account activated");
    router.refresh();
  }

  function openPermissions(u: Profile & { permissions?: UserPermissions | null }) {
    const state: Record<string, boolean> = {};
    PERMISSION_KEYS.forEach(({ key }) => {
      state[key] = Boolean(u.permissions?.[key]);
    });
    setPermState(state);
    setPermUser(u);
  }

  async function savePermissions() {
    if (!permUser) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/users/${permUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: permState }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update permissions");
        return;
      }
      toast.success("Permissions updated");
      setPermUser(null);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="flex flex-col sm:flex-row flex-1 gap-3 max-w-xl">
          <Input
            placeholder="Search users by name, code, phone, email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select
            className="w-full sm:w-48"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="all">All Roles</option>
            <option value="main_consultant">Main Consultant</option>
            <option value="head">Head</option>
            <option value="manager">Manager</option>
            <option value="admission_agent">Admission Agent</option>
            <option value="sub_agent">Sub-Agent</option>
            <option value="referral_person">Referral Person</option>
          </Select>
        </div>
        {canCreate && (
          <Button variant="accent" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Create User
          </Button>
        )}
      </div>

      <div className="md:hidden space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-[22px] border border-white bg-white/80 p-8 text-center text-sm text-muted-foreground">
            No team members match your filter.
          </div>
        ) : (
          filtered.map((u) => (
            <div
              key={u.id}
              className="rounded-[22px] border border-white bg-white/85 p-4 space-y-3 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-heading font-semibold truncate">{u.full_name}</p>
                  <p className="text-xs font-mono text-muted-foreground truncate">
                    {u.user_code} • @{u.username}
                  </p>
                </div>
                <Badge variant={u.is_active ? "success" : "destructive"}>
                  {u.is_active ? "Active" : "Inactive"}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="accent">{ROLE_LABELS[u.role]}</Badge>
                <span className="text-muted-foreground truncate">{u.phone}</span>
                <span className="text-muted-foreground break-all">{u.email}</span>
              </div>
              {u.role !== "main_consultant" && (
                <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-200/60">
                  {isMainConsultant && (
                    <Button size="sm" variant="outline" onClick={() => openPermissions(u)}>
                      <ShieldCheck className="h-3.5 w-3.5" /> Permissions
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant={u.is_active ? "ghost" : "default"}
                    onClick={() => toggleStatus(u)}
                  >
                    {u.is_active ? (
                      <>
                        <UserX className="h-3.5 w-3.5" /> Deactivate
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5" /> Activate
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div className="hidden md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>User</TableHead>
            <TableHead>Username</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Contact</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                No team members match your filter.
              </TableCell>
            </TableRow>
          ) : (
            filtered.map((u) => (
              <TableRow key={u.id}>
                <TableCell>
                  <div>
                    <p className="font-semibold">{u.full_name}</p>
                    <p className="text-xs font-mono text-muted-foreground">{u.user_code}</p>
                  </div>
                </TableCell>
                <TableCell className="font-mono text-xs">{u.username}</TableCell>
                <TableCell>
                  <Badge variant="accent">{ROLE_LABELS[u.role]}</Badge>
                </TableCell>
                <TableCell>
                  <div className="text-xs">
                    <p>{u.phone}</p>
                    <p className="text-muted-foreground">{u.email}</p>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={u.is_active ? "success" : "destructive"}>
                    {u.is_active ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right space-x-2">
                  {isMainConsultant && u.role !== "main_consultant" && (
                    <Button size="sm" variant="outline" onClick={() => openPermissions(u)}>
                      <ShieldCheck className="h-3.5 w-3.5" /> Permissions
                    </Button>
                  )}
                  {u.role !== "main_consultant" && (
                    <Button
                      size="sm"
                      variant={u.is_active ? "ghost" : "default"}
                      onClick={() => toggleStatus(u)}
                    >
                      {u.is_active ? (
                        <>
                          <UserX className="h-3.5 w-3.5" /> Deactivate
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5" /> Activate
                        </>
                      )}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      </div>

      {/* Create User Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New User Account</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Full Name</Label>
                <Input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Username</Label>
                <Input
                  required
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Role</Label>
                <Select
                  value={form.role}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      role: e.target.value as Exclude<UserRole, "main_consultant">,
                    })
                  }
                >
                  <option value="head">Head</option>
                  <option value="manager">Manager</option>
                  <option value="admission_agent">Admission Agent</option>
                  <option value="sub_agent">Sub-Agent</option>
                  <option value="referral_person">Referral Person</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Reports To (Parent User)</Label>
                <Select
                  value={form.parentId}
                  onChange={(e) => setForm({ ...form, parentId: e.target.value })}
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({ROLE_LABELS[u.role]})
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Account Mode</Label>
                <Select
                  value={form.creationMode}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      creationMode: e.target.value as "password" | "invite",
                    })
                  }
                >
                  <option value="password">Direct Password Setup</option>
                  <option value="invite">Send Email Invitation</option>
                </Select>
              </div>
              {form.creationMode === "password" && (
                <div className="space-y-1.5">
                  <Label>Password</Label>
                  <Input
                    type="password"
                    required
                    minLength={8}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                </div>
              )}
            </div>
            <Button type="submit" variant="accent" className="w-full" disabled={saving}>
              {saving ? "Creating..." : "Create User"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Permissions Dialog */}
      <Dialog open={Boolean(permUser)} onOpenChange={(o) => !o && setPermUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Permissions — {permUser?.full_name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-2">
            {PERMISSION_KEYS.map(({ key, label }) => (
              <div
                key={key}
                className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5"
              >
                <span className="text-sm font-medium">{label}</span>
                <Switch
                  checked={Boolean(permState[key])}
                  onCheckedChange={(checked) =>
                    setPermState((prev) => ({ ...prev, [key]: checked }))
                  }
                />
              </div>
            ))}
          </div>
          <Button variant="accent" onClick={savePermissions} disabled={saving}>
            {saving ? "Saving..." : "Save Permissions"}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
