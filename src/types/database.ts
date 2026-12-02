export type UserRole =
  | "main_consultant"
  | "head"
  | "manager"
  | "admission_agent"
  | "sub_agent"
  | "referral_person";

export type AdmissionStatus =
  | "new_enquiry"
  | "contacted"
  | "interested"
  | "documents_pending"
  | "application_submitted"
  | "under_review"
  | "admission_confirmed"
  | "payment_pending"
  | "completed"
  | "rejected"
  | "cancelled";

export type DocumentCategory =
  | "tenth_marksheet"
  | "twelfth_marksheet"
  | "transfer_certificate"
  | "community_certificate"
  | "income_certificate"
  | "aadhaar_card"
  | "passport_photo"
  | "signature"
  | "migration_certificate"
  | "entrance_scorecard"
  | "other";

export type PaymentMethod =
  | "cash"
  | "upi"
  | "bank_transfer"
  | "card"
  | "cheque"
  | "razorpay"
  | "wallet"
  | "netbanking";

export type PaymentVerificationStatus = "pending" | "verified" | "rejected" | "reversed";
export type CommissionStatus = "pending" | "approved" | "paid" | "cancelled";
export type DocumentVerificationStatus = "pending" | "verified" | "rejected";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  logo_url: string | null;
  is_demo: boolean;
  is_active: boolean;
  settings: {
    duplicate_check_mobile?: boolean;
    duplicate_check_email?: boolean;
    email_notifications_enabled?: boolean;
    whatsapp_notifications_enabled?: boolean;
  };
  payment_gateway_settings: {
    provider: string;
    mode: "test" | "live";
    live_enabled: boolean;
    webhook_configured: boolean;
    business_approved: boolean;
    allow_partial_payments: boolean;
  };
  reminder_settings: {
    enabled: boolean;
    days_before_due: number[];
    remind_on_due_date: boolean;
    overdue_interval_days: number;
  };
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  organization_id: string;
  user_code: string;
  username: string;
  email: string;
  full_name: string;
  phone: string;
  whatsapp_number: string | null;
  avatar_url: string | null;
  role: UserRole;
  is_active: boolean;
  is_invited: boolean;
  invited_at: string | null;
  last_login_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserPermissions {
  id: string;
  organization_id: string;
  user_id: string;
  can_create_subordinates: boolean;
  can_reassign_users: boolean;
  can_manage_colleges: boolean;
  can_manage_courses: boolean;
  can_view_team_financials: boolean;
  can_record_payments: boolean;
  can_verify_payments: boolean;
  can_reverse_payments: boolean;
  can_manage_commissions: boolean;
  can_approve_commissions: boolean;
  can_pay_commissions: boolean;
  can_manage_expenses: boolean;
  can_approve_expenses: boolean;
  can_verify_documents: boolean;
  can_delete_documents: boolean;
  can_import_excel: boolean;
  can_export_reports: boolean;
  can_manage_gateway: boolean;
  can_view_activity_logs: boolean;
}

export interface HierarchyNode {
  user_id: string;
  parent_id: string | null;
  user_code: string;
  username: string;
  full_name: string;
  email: string;
  phone: string;
  avatar_url: string | null;
  role: UserRole;
  is_active: boolean;
  depth: number;
  path: string[];
  direct_subordinates_count: number;
  total_students_referred: number;
  total_confirmed_admissions: number;
  total_admission_amount_paise: number;
  total_received_amount_paise: number;
  total_pending_amount_paise: number;
}

export interface Student {
  id: string;
  organization_id: string;
  student_code: string;
  full_name: string;
  date_of_birth: string | null;
  gender: string | null;
  mobile: string;
  whatsapp_number: string | null;
  email: string | null;
  parent_name: string | null;
  parent_contact: string | null;
  address: string | null;
  district: string | null;
  state: string | null;
  pin_code: string | null;
  tenth_marks: string | null;
  twelfth_marks: string | null;
  education_board: string | null;
  passing_year: number | null;
  diploma_details: string | null;
  entrance_exam_details: string | null;
  previous_qualification: string | null;
  original_referral_user_id: string;
  assigned_agent_id: string;
  assigned_head_id: string | null;
  main_consultant_id: string;
  owner_user_id: string;
  referral_source: string | null;
  registered_at: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface College {
  id: string;
  organization_id: string;
  name: string;
  code: string;
  address: string | null;
  district: string | null;
  state: string | null;
  contact_number: string | null;
  email: string | null;
  representative_name: string | null;
  admission_available: boolean;
  is_active: boolean;
  created_at: string;
}

export interface Course {
  id: string;
  organization_id: string;
  college_id: string;
  name: string;
  department: string | null;
  duration: string | null;
  eligibility: string | null;
  course_fee_paise: number;
  academic_year: string;
  available_seats: number;
  admission_type: string;
  is_active: boolean;
  created_at: string;
}

export interface Admission {
  id: string;
  organization_id: string;
  admission_code: string;
  student_id: string;
  college_id: string;
  course_id: string;
  admission_type: string;
  academic_year: string;
  application_date: string;
  confirmation_date: string | null;
  application_ref_number: string | null;
  status: AdmissionStatus;
  status_history: Array<{
    from_status?: string;
    status: string;
    changed_at: string;
    changed_by?: string | null;
  }>;
  total_amount_paise: number;
  received_amount_paise: number;
  pending_amount_paise: number;
  payment_due_date: string | null;
  payment_status: "paid" | "unpaid" | "partial";
  assigned_agent_id: string;
  assigned_head_id: string | null;
  notes: string | null;
  created_at: string;
}
