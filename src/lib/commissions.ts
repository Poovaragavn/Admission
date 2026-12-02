import { createAdminClient } from "@/lib/supabase/admin";

interface CommissionRuleRow {
  id: string;
  name: string;
  college_id: string | null;
  course_id: string | null;
  role_target: string;
  calculation_type: "fixed" | "percentage";
  fixed_amount_paise: number;
  percentage_bps: number;
  head_fixed_paise: number;
  head_percentage_bps: number;
  agent_fixed_paise: number;
  agent_percentage_bps: number;
  sub_agent_fixed_paise: number;
  sub_agent_percentage_bps: number;
  min_admission_amount_paise: number;
  eligibility_trigger: "admission_confirmed" | "partial_payment" | "full_payment";
  priority: number;
}

export function computeRuleAmountPaise(
  calculationType: "fixed" | "percentage",
  fixedPaise: number,
  bps: number,
  baseAmountPaise: number
): number {
  if (calculationType === "fixed") {
    return Math.max(0, Math.round(fixedPaise));
  }
  return Math.max(0, Math.round((baseAmountPaise * bps) / 10000));
}

export async function allocateCommissionsForAdmission(
  admissionId: string,
  organizationId: string
): Promise<{ createdCount: number }> {
  const admin = createAdminClient();

  const { data: admission } = await admin
    .from("admissions")
    .select("*, students(original_referral_user_id, assigned_agent_id, assigned_head_id)")
    .eq("id", admissionId)
    .eq("organization_id", organizationId)
    .single();

  if (!admission) return { createdCount: 0 };
  if (["rejected", "cancelled"].includes(admission.status)) return { createdCount: 0 };

  const { data: rules } = await admin
    .from("commission_rules")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .order("priority", { ascending: true });

  if (!rules || rules.length === 0) return { createdCount: 0 };

  const typedRules = rules as CommissionRuleRow[];

  // Select most specific matching rule: course-specific > college-specific > global
  const rule =
    typedRules.find((r) => r.course_id === admission.course_id) ||
    typedRules.find((r) => !r.course_id && r.college_id === admission.college_id) ||
    typedRules.find((r) => !r.course_id && !r.college_id);

  if (!rule) return { createdCount: 0 };

  if (admission.total_amount_paise < rule.min_admission_amount_paise) {
    return { createdCount: 0 };
  }

  // Check eligibility trigger
  const isConfirmed = ["admission_confirmed", "payment_pending", "completed"].includes(
    admission.status
  );
  const hasPartialPayment = admission.received_amount_paise > 0;
  const hasFullPayment =
    admission.total_amount_paise > 0 &&
    admission.received_amount_paise >= admission.total_amount_paise;

  if (rule.eligibility_trigger === "admission_confirmed" && !isConfirmed) {
    return { createdCount: 0 };
  }
  if (rule.eligibility_trigger === "partial_payment" && !hasPartialPayment) {
    return { createdCount: 0 };
  }
  if (rule.eligibility_trigger === "full_payment" && !hasFullPayment) {
    return { createdCount: 0 };
  }

  const studentRel = Array.isArray(admission.students)
    ? admission.students[0]
    : admission.students;

  const agentId: string | null = admission.assigned_agent_id || studentRel?.assigned_agent_id;
  const headId: string | null = admission.assigned_head_id || studentRel?.assigned_head_id;
  const referralId: string | null = studentRel?.original_referral_user_id || null;

  // Gather all hierarchy participants below the main consultant
  const seedUserId = referralId || agentId;
  const chainIds = new Set<string>();
  if (referralId) chainIds.add(referralId);
  if (agentId) chainIds.add(agentId);
  if (headId) chainIds.add(headId);

  if (seedUserId) {
    const { data: hier } = await admin
      .from("user_hierarchy")
      .select("path")
      .eq("user_id", seedUserId)
      .maybeSingle();
    (hier?.path ?? []).forEach((uid: string) => chainIds.add(uid));
  }

  const beneficiaries: Array<{
    userId: string;
    role: string;
    depth: number;
    amountPaise: number;
  }> = [];

  if (chainIds.size > 0) {
    const { data: chainProfiles } = await admin
      .from("profiles")
      .select("id, role")
      .in("id", Array.from(chainIds));

    for (const prof of chainProfiles ?? []) {
      if (prof.role === "main_consultant") continue;

      let amt = 0;
      let depth = 1;

      if (prof.role === "head" || prof.role === "manager") {
        depth = 1;
        amt =
          rule.role_target === "multi_level"
            ? computeRuleAmountPaise(
                rule.calculation_type,
                rule.head_fixed_paise,
                rule.head_percentage_bps,
                admission.total_amount_paise
              )
            : rule.role_target === "head" || rule.role_target === "manager"
            ? computeRuleAmountPaise(
                rule.calculation_type,
                rule.fixed_amount_paise,
                rule.percentage_bps,
                admission.total_amount_paise
              )
            : 0;
      } else if (prof.role === "admission_agent") {
        depth = 2;
        amt =
          rule.role_target === "multi_level"
            ? computeRuleAmountPaise(
                rule.calculation_type,
                rule.agent_fixed_paise,
                rule.agent_percentage_bps,
                admission.total_amount_paise
              )
            : rule.role_target === "admission_agent"
            ? computeRuleAmountPaise(
                rule.calculation_type,
                rule.fixed_amount_paise,
                rule.percentage_bps,
                admission.total_amount_paise
              )
            : 0;
      } else if (prof.role === "sub_agent" || prof.role === "referral_person") {
        depth = 3;
        amt =
          rule.role_target === "multi_level"
            ? computeRuleAmountPaise(
                rule.calculation_type,
                rule.sub_agent_fixed_paise,
                rule.sub_agent_percentage_bps,
                admission.total_amount_paise
              )
            : rule.role_target === "sub_agent" || rule.role_target === "referral_person"
            ? computeRuleAmountPaise(
                rule.calculation_type,
                rule.fixed_amount_paise,
                rule.percentage_bps,
                admission.total_amount_paise
              )
            : 0;
      }

      if (amt > 0) {
        beneficiaries.push({ userId: prof.id, role: prof.role, depth, amountPaise: amt });
      }
    }
  }

  let createdCount = 0;
  for (const b of beneficiaries) {
    const { error } = await admin
      .from("commissions")
      .upsert(
        {
          organization_id: organizationId,
          commission_code: "",
          admission_id: admission.id,
          student_id: admission.student_id,
          rule_id: rule.id,
          rule_snapshot: {
            rule_name: rule.name,
            calculation_type: rule.calculation_type,
            eligibility_trigger: rule.eligibility_trigger,
            head_fixed_paise: rule.head_fixed_paise,
            agent_fixed_paise: rule.agent_fixed_paise,
            sub_agent_fixed_paise: rule.sub_agent_fixed_paise,
            head_percentage_bps: rule.head_percentage_bps,
            agent_percentage_bps: rule.agent_percentage_bps,
            sub_agent_percentage_bps: rule.sub_agent_percentage_bps,
          },
          beneficiary_user_id: b.userId,
          beneficiary_role: b.role,
          level_depth: b.depth,
          base_admission_amount_paise: admission.total_amount_paise,
          commission_amount_paise: b.amountPaise,
          status: "pending",
        },
        { onConflict: "admission_id,beneficiary_user_id,beneficiary_role", ignoreDuplicates: true }
      );
    if (!error) createdCount += 1;
  }

  return { createdCount };
}
