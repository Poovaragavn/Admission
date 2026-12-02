"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Plus } from "lucide-react";
import { toast } from "sonner";
import type { College } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/controls";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function CollegesManager({
  colleges,
  canManage,
}: {
  colleges: Array<College & { courses?: Array<{ count: number }> }>;
  canManage: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    code: "",
    address: "",
    district: "",
    state: "",
    contact_number: "",
    email: "",
    representative_name: "",
    admission_available: true,
  });

  const filtered = colleges.filter((c) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      (c.district || "").toLowerCase().includes(q)
    );
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/colleges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to add college");
        return;
      }
      toast.success("College added");
      setOpen(false);
      setForm({
        name: "",
        code: "",
        address: "",
        district: "",
        state: "",
        contact_number: "",
        email: "",
        representative_name: "",
        admission_available: true,
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(c: College) {
    const res = await fetch(`/api/colleges/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !c.is_active }),
    });
    if (res.ok) {
      toast.success(c.is_active ? "College deactivated" : "College activated");
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <Input
          placeholder="Search colleges by name, code, or district..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-md"
        />
        {canManage && (
          <Button variant="accent" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Add College
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <Building2 className="h-10 w-10 mx-auto text-muted-foreground" />
            <p className="font-heading font-semibold">No colleges registered yet</p>
            <p className="text-sm text-muted-foreground">
              Add partner colleges to link courses and student admissions.
            </p>
            {canManage && (
              <Button variant="accent" onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4" /> Add College
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {filtered.map((c) => (
              <Card key={c.id}>
                <CardContent className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-heading font-semibold truncate">{c.name}</p>
                      <p className="text-xs font-mono text-muted-foreground">{c.code}</p>
                    </div>
                    <div className="flex flex-wrap gap-1 shrink-0">
                      <Badge variant={c.admission_available ? "success" : "warning"}>
                        {c.admission_available ? "Open" : "Closed"}
                      </Badge>
                      <Badge variant={c.is_active ? "success" : "destructive"}>
                        {c.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  </div>
                  <div className="text-xs text-muted-foreground space-y-0.5">
                    <p>{[c.district, c.state].filter(Boolean).join(", ") || "—"}</p>
                    <p>
                      {c.representative_name || "No Rep"} • {c.contact_number || "—"}
                    </p>
                  </div>
                  {canManage && (
                    <div className="pt-1 border-t border-slate-200/60 flex justify-end">
                      <Button size="sm" variant="outline" onClick={() => toggleStatus(c)}>
                        {c.is_active ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>College</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Representative</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Admissions</TableHead>
                  <TableHead>Status</TableHead>
                  {canManage && <TableHead className="text-right">Action</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <p className="font-semibold">{c.name}</p>
                      <p className="text-xs font-mono text-muted-foreground">{c.code}</p>
                    </TableCell>
                    <TableCell className="text-xs">
                      {[c.district, c.state].filter(Boolean).join(", ") || "—"}
                    </TableCell>
                    <TableCell>{c.representative_name || "—"}</TableCell>
                    <TableCell className="text-xs">
                      <p>{c.contact_number || "—"}</p>
                      <p className="text-muted-foreground">{c.email || ""}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={c.admission_available ? "success" : "warning"}>
                        {c.admission_available ? "Open" : "Closed"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={c.is_active ? "success" : "destructive"}>
                        {c.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" onClick={() => toggleStatus(c)}>
                          {c.is_active ? "Deactivate" : "Activate"}
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Partner College</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>College Name</Label>
                <Input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>College Code</Label>
                <Input
                  required
                  placeholder="COL-001"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Address</Label>
              <Input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>District</Label>
                <Input
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>State</Label>
                <Input
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Representative</Label>
                <Input
                  value={form.representative_name}
                  onChange={(e) => setForm({ ...form, representative_name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Contact Phone</Label>
                <Input
                  value={form.contact_number}
                  onChange={(e) => setForm({ ...form, contact_number: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="text-sm font-medium">Admissions Currently Open</span>
              <Switch
                checked={form.admission_available}
                onCheckedChange={(v) => setForm({ ...form, admission_available: v })}
              />
            </div>
            <Button type="submit" variant="accent" className="w-full" disabled={saving}>
              {saving ? "Saving..." : "Create College"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
