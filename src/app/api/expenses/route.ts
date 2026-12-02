import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext, hasUserPermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/audit";

const expenseSchema = z.object({
  category: z.string().trim().min(2).max(100),
  amount_paise: z.number().int().positive(),
  expense_date: z.string(),
  description: z.string().trim().min(2).max(400),
});

const patchExpenseSchema = z.object({
  id: z.string().uuid(),
  approval_status: z.enum(["approved", "rejected"]),
  rejection_reason: z.string().trim().max(400).optional(),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("expenses")
    .select("*")
    .eq("organization_id", ctx.organization.id)
    .order("expense_date", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ expenses: data ?? [] });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_manage_expenses")) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = expenseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid expense" }, { status: 400 });
  }

  const supabase = await createClient();
  const autoApprove = hasUserPermission(ctx, "can_approve_expenses");

  const { data, error } = await supabase
    .from("expenses")
    .insert({
      organization_id: ctx.organization.id,
      expense_code: "",
      ...parsed.data,
      created_by: ctx.userId,
      approval_status: autoApprove ? "approved" : "pending",
      approved_by: autoApprove ? ctx.userId : null,
      approved_at: autoApprove ? new Date().toISOString() : null,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await logActivity({
    organizationId: ctx.organization.id,
    userId: ctx.userId,
    action: "expense_created",
    entityType: "expense",
    entityId: data.id,
    newValue: data,
  });

  return NextResponse.json({ expense: data });
}

export async function PATCH(req: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasUserPermission(ctx, "can_approve_expenses")) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = patchExpenseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("expenses")
    .update({
      approval_status: parsed.data.approval_status,
      approved_by: ctx.userId,
      approved_at: new Date().toISOString(),
      rejection_reason: parsed.data.rejection_reason || null,
    })
    .eq("id", parsed.data.id)
    .eq("organization_id", ctx.organization.id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ expense: data });
}
