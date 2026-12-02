"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronRight,
  GitBranch,
  Phone,
  Plus,
  Search,
  Table2,
  UserCheck,
  UserCog,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { formatINRFromPaise, ROLE_LABELS } from "@/lib/format";
import type { HierarchyNode, UserRole } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/controls";

interface HierarchyBrowserProps {
  nodes: HierarchyNode[];
  canCreate: boolean;
  canReassign: boolean;
  isMainConsultant: boolean;
}

interface TreeItem extends HierarchyNode {
  children: TreeItem[];
}

export function HierarchyBrowser({
  nodes,
  canCreate,
  canReassign,
  isMainConsultant,
}: HierarchyBrowserProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    nodes.forEach((n) => {
      init[n.user_id] = true;
    });
    return init;
  });
  const [selectedUser, setSelectedUser] = useState<HierarchyNode | null>(null);
  const [addParent, setAddParent] = useState<HierarchyNode | null>(null);
  const [reassignTarget, setReassignTarget] = useState<HierarchyNode | null>(null);
  const [newParentId, setNewParentId] = useState("");
  const [saving, setSaving] = useState(false);

  const [newUserForm, setNewUserForm] = useState({
    fullName: "",
    username: "",
    email: "",
    phone: "",
    role: "admission_agent" as Exclude<UserRole, "main_consultant">,
    creationMode: "password" as "password" | "invite",
    password: "",
  });

  const filteredNodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return nodes;
    return nodes.filter(
      (n) =>
        n.full_name.toLowerCase().includes(q) ||
        n.phone.toLowerCase().includes(q) ||
        n.user_code.toLowerCase().includes(q) ||
        n.email.toLowerCase().includes(q)
    );
  }, [nodes, search]);

  const treeRoots = useMemo(() => {
    const map = new Map<string, TreeItem>();
    nodes.forEach((n) => map.set(n.user_id, { ...n, children: [] }));
    const roots: TreeItem[] = [];
    map.forEach((item) => {
      if (item.parent_id && map.has(item.parent_id)) {
        map.get(item.parent_id)!.children.push(item);
      } else {
        roots.push(item);
      }
    });
    return roots;
  }, [nodes]);

  const matchingIds = useMemo(() => new Set(filteredNodes.map((n) => n.user_id)), [filteredNodes]);

  function toggleExpand(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function handleCreateSubordinate(e: React.FormEvent) {
    e.preventDefault();
    if (!addParent) return;
    setSaving(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newUserForm,
          parentId: addParent.user_id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to add user");
        return;
      }
      toast.success(`User created (${data.userCode})`);
      setAddParent(null);
      setNewUserForm({
        fullName: "",
        username: "",
        email: "",
        phone: "",
        role: "admission_agent",
        creationMode: "password",
        password: "",
      });
      router.refresh();
    } catch {
      toast.error("Failed to create user");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(node: HierarchyNode) {
    try {
      const res = await fetch(`/api/users/${node.user_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !node.is_active }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update status");
        return;
      }
      toast.success(node.is_active ? "User deactivated" : "User activated");
      setSelectedUser(null);
      router.refresh();
    } catch {
      toast.error("Error updating user status");
    }
  }

  async function handleReassign(e: React.FormEvent) {
    e.preventDefault();
    if (!reassignTarget || !newParentId) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/users/${reassignTarget.user_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentId: newParentId }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Reassignment failed");
        return;
      }
      toast.success("Hierarchy parent reassigned");
      setReassignTarget(null);
      router.refresh();
    } catch {
      toast.error("Error reassigning user");
    } finally {
      setSaving(false);
    }
  }

  function renderTreeNode(node: TreeItem): React.ReactNode {
    const isExpanded = expanded[node.user_id] ?? true;
    const hasChildren = node.children.length > 0;
    const highlighted = search.trim() !== "" && matchingIds.has(node.user_id);

    return (
      <div key={node.user_id} className="space-y-2">
        <div
          className={`rounded-xl border p-4 transition-all bg-card ${
            highlighted ? "border-accent ring-2 ring-accent/20" : "border-border"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {hasChildren ? (
                <button
                  onClick={() => toggleExpand(node.user_id)}
                  className="h-7 w-7 rounded-md border border-border flex items-center justify-center hover:bg-secondary cursor-pointer"
                  aria-label="Toggle subordinates"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </button>
              ) : (
                <div className="w-7" />
              )}

              <div className="h-10 w-10 rounded-full bg-primary/10 text-primary dark:bg-purple-950 dark:text-purple-200 flex items-center justify-center font-bold text-sm shrink-0">
                {node.full_name.slice(0, 2).toUpperCase()}
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setSelectedUser(node)}
                    className="font-heading font-semibold text-foreground hover:text-accent text-left cursor-pointer"
                  >
                    {node.full_name}
                  </button>
                  <Badge variant="accent">{ROLE_LABELS[node.role]}</Badge>
                  <span className="text-xs font-mono text-muted-foreground">{node.user_code}</span>
                  <Badge variant={node.is_active ? "success" : "destructive"}>
                    {node.is_active ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground mt-1">
                  <span className="flex items-center gap-1">
                    <Phone className="h-3 w-3" /> {node.phone}
                  </span>
                  <span>Level {node.depth}</span>
                  <span>Subordinates: {node.direct_subordinates_count}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 sm:gap-4 w-full sm:w-auto">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left sm:text-right w-full sm:w-auto">
                <div>
                  <p className="text-[11px] text-muted-foreground">Students</p>
                  <p className="text-sm font-semibold">{node.total_students_referred}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Confirmed</p>
                  <p className="text-sm font-semibold">{node.total_confirmed_admissions}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Admission Value</p>
                  <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatINRFromPaise(node.total_admission_amount_paise)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Pending</p>
                  <p className="text-sm font-semibold text-orange-600 dark:text-orange-400">
                    {formatINRFromPaise(node.total_pending_amount_paise)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canCreate && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setAddParent(node)}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Subordinate
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setSelectedUser(node)}>
                  Details
                </Button>
              </div>
            </div>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="ml-2.5 sm:ml-8 pl-2.5 sm:pl-4 border-l-2 border-border space-y-2">
            {node.children.map((child) => renderTreeNode(child))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
          <Input
            placeholder="Search by user name, mobile number, or User ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const all: Record<string, boolean> = {};
              nodes.forEach((n) => (all[n.user_id] = true));
              setExpanded(all);
            }}
          >
            Expand All
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setExpanded({})}
          >
            Collapse All
          </Button>
        </div>
      </div>

      <Tabs defaultValue="tree">
        <TabsList>
          <TabsTrigger value="tree" className="gap-2">
            <GitBranch className="h-4 w-4" /> Tree View
          </TabsTrigger>
          <TabsTrigger value="table" className="gap-2">
            <Table2 className="h-4 w-4" /> Table View
          </TabsTrigger>
        </TabsList>

        <TabsContent value="tree" className="space-y-3">
          {treeRoots.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                No users found in this hierarchy.
              </CardContent>
            </Card>
          ) : (
            treeRoots.map((root) => renderTreeNode(root))
          )}
        </TabsContent>

        <TabsContent value="table">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Level</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Subordinates</TableHead>
                <TableHead>Students</TableHead>
                <TableHead>Confirmed</TableHead>
                <TableHead>Admission Amount</TableHead>
                <TableHead>Pending</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredNodes.map((n) => (
                <TableRow key={n.user_id}>
                  <TableCell>
                    <div>
                      <p className="font-medium">{n.full_name}</p>
                      <p className="text-xs text-muted-foreground font-mono">{n.user_code}</p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="accent">{ROLE_LABELS[n.role]}</Badge>
                  </TableCell>
                  <TableCell>L{n.depth}</TableCell>
                  <TableCell>{n.phone}</TableCell>
                  <TableCell>{n.direct_subordinates_count}</TableCell>
                  <TableCell>{n.total_students_referred}</TableCell>
                  <TableCell>{n.total_confirmed_admissions}</TableCell>
                  <TableCell>{formatINRFromPaise(n.total_admission_amount_paise)}</TableCell>
                  <TableCell className="text-orange-600 font-medium">
                    {formatINRFromPaise(n.total_pending_amount_paise)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={n.is_active ? "success" : "destructive"}>
                      {n.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right space-x-2">
                    <Button size="sm" variant="ghost" onClick={() => setSelectedUser(n)}>
                      Profile
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>

      {/* User Details Modal */}
      <Dialog open={Boolean(selectedUser)} onOpenChange={(o) => !o && setSelectedUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCog className="h-5 w-5 text-accent" />
              {selectedUser?.full_name} ({selectedUser?.user_code})
            </DialogTitle>
          </DialogHeader>
          {selectedUser && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg bg-secondary/50 p-3">
                  <p className="text-xs text-muted-foreground">Role</p>
                  <p className="font-semibold">{ROLE_LABELS[selectedUser.role]}</p>
                </div>
                <div className="rounded-lg bg-secondary/50 p-3">
                  <p className="text-xs text-muted-foreground">Hierarchy Depth</p>
                  <p className="font-semibold">Level {selectedUser.depth}</p>
                </div>
                <div className="rounded-lg bg-secondary/50 p-3">
                  <p className="text-xs text-muted-foreground">Email</p>
                  <p className="font-medium break-all">{selectedUser.email}</p>
                </div>
                <div className="rounded-lg bg-secondary/50 p-3">
                  <p className="text-xs text-muted-foreground">Mobile</p>
                  <p className="font-medium">{selectedUser.phone}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Students</p>
                  <p className="text-lg font-bold">{selectedUser.total_students_referred}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Confirmed</p>
                  <p className="text-lg font-bold">{selectedUser.total_confirmed_admissions}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Collected</p>
                  <p className="text-lg font-bold text-emerald-600">
                    {formatINRFromPaise(selectedUser.total_received_amount_paise)}
                  </p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">Pending</p>
                  <p className="text-lg font-bold text-orange-600">
                    {formatINRFromPaise(selectedUser.total_pending_amount_paise)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                {canCreate && (
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => {
                      setAddParent(selectedUser);
                      setSelectedUser(null);
                    }}
                  >
                    <Plus className="h-4 w-4" /> Add Subordinate
                  </Button>
                )}
                {(isMainConsultant || canReassign) && selectedUser.role !== "main_consultant" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setReassignTarget(selectedUser);
                      setNewParentId(selectedUser.parent_id || "");
                      setSelectedUser(null);
                    }}
                  >
                    Reassign Parent
                  </Button>
                )}
                {selectedUser.role !== "main_consultant" && (
                  <Button
                    variant={selectedUser.is_active ? "destructive" : "default"}
                    size="sm"
                    onClick={() => handleToggleActive(selectedUser)}
                  >
                    {selectedUser.is_active ? (
                      <>
                        <UserX className="h-4 w-4" /> Deactivate Account
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-4 w-4" /> Activate Account
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Subordinate Modal */}
      <Dialog open={Boolean(addParent)} onOpenChange={(o) => !o && setAddParent(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Subordinate under {addParent?.full_name}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSubordinate} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Full Name</Label>
                <Input
                  required
                  value={newUserForm.fullName}
                  onChange={(e) => setNewUserForm({ ...newUserForm, fullName: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Username</Label>
                <Input
                  required
                  value={newUserForm.username}
                  onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input
                  type="email"
                  required
                  value={newUserForm.email}
                  onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Mobile Number</Label>
                <Input
                  required
                  value={newUserForm.phone}
                  onChange={(e) => setNewUserForm({ ...newUserForm, phone: e.target.value })}
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Role</Label>
                <Select
                  value={newUserForm.role}
                  onChange={(e) =>
                    setNewUserForm({
                      ...newUserForm,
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
                <Label>Account Setup</Label>
                <Select
                  value={newUserForm.creationMode}
                  onChange={(e) =>
                    setNewUserForm({
                      ...newUserForm,
                      creationMode: e.target.value as "password" | "invite",
                    })
                  }
                >
                  <option value="password">Set Initial Password</option>
                  <option value="invite">Send Email Invitation</option>
                </Select>
              </div>
            </div>
            {newUserForm.creationMode === "password" && (
              <div className="space-y-1.5">
                <Label>Initial Password (min 8 chars)</Label>
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={newUserForm.password}
                  onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                />
              </div>
            )}
            <Button type="submit" variant="accent" className="w-full" disabled={saving}>
              {saving ? "Creating..." : "Create Subordinate Account"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reassign Parent Modal */}
      <Dialog open={Boolean(reassignTarget)} onOpenChange={(o) => !o && setReassignTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reassign Parent for {reassignTarget?.full_name}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleReassign} className="space-y-4">
            <div className="space-y-2">
              <Label>New Parent Manager / Head / Agent</Label>
              <Select
                value={newParentId}
                onChange={(e) => setNewParentId(e.target.value)}
                required
              >
                <option value="">Select parent user...</option>
                {nodes
                  .filter((n) => n.user_id !== reassignTarget?.user_id)
                  .map((n) => (
                    <option key={n.user_id} value={n.user_id}>
                      {n.full_name} ({ROLE_LABELS[n.role]} • {n.user_code})
                    </option>
                  ))}
              </Select>
              <p className="text-xs text-muted-foreground">
                Circular hierarchy relationships are automatically blocked by PostgreSQL constraints.
              </p>
            </div>
            <Button type="submit" variant="accent" className="w-full" disabled={saving}>
              {saving ? "Reassigning..." : "Confirm Reassignment"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
