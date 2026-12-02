import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { AdmissionStatus, DocumentCategory, UserRole } from "@/types/database";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINRFromPaise(paise: number | null | undefined): string {
  const safe = Number(paise ?? 0);
  const rupees = safe / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
  }).format(rupees);
}

export function rupeesToPaise(rupees: number | string): number {
  const numeric = typeof rupees === "string" ? parseFloat(rupees) : rupees;
  if (Number.isNaN(numeric) || !Number.isFinite(numeric)) return 0;
  return Math.round(numeric * 100);
}

export function paiseToRupees(paise: number | null | undefined): number {
  return Number(paise ?? 0) / 100;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export const ROLE_LABELS: Record<UserRole, string> = {
  main_consultant: "Main Consultant",
  head: "Head",
  manager: "Manager",
  admission_agent: "Admission Agent",
  sub_agent: "Sub-Agent",
  referral_person: "Referral Person",
};

export const ADMISSION_STATUS_LABELS: Record<AdmissionStatus, string> = {
  new_enquiry: "New Enquiry",
  contacted: "Contacted",
  interested: "Interested",
  documents_pending: "Documents Pending",
  application_submitted: "Application Submitted",
  under_review: "Under Review",
  admission_confirmed: "Admission Confirmed",
  payment_pending: "Payment Pending",
  completed: "Completed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export const DOCUMENT_CATEGORIES: Array<{
  key: DocumentCategory;
  label: string;
  required: boolean;
}> = [
  { key: "tenth_marksheet", label: "10th Marksheet", required: true },
  { key: "twelfth_marksheet", label: "12th Marksheet", required: true },
  { key: "transfer_certificate", label: "Transfer Certificate", required: true },
  { key: "community_certificate", label: "Community Certificate", required: true },
  { key: "income_certificate", label: "Income Certificate", required: true },
  { key: "aadhaar_card", label: "Aadhaar Card", required: true },
  { key: "passport_photo", label: "Passport-size Photograph", required: true },
  { key: "signature", label: "Signature", required: true },
  { key: "migration_certificate", label: "Migration Certificate", required: true },
  { key: "entrance_scorecard", label: "Entrance Exam Scorecard", required: true },
  { key: "other", label: "Other Supporting Documents", required: false },
];

export function getRoleCodePrefix(role: UserRole): string {
  switch (role) {
    case "main_consultant":
      return "CON";
    case "head":
      return "HEAD";
    case "manager":
      return "MGR";
    case "admission_agent":
      return "AGT";
    case "sub_agent":
      return "SUB";
    case "referral_person":
      return "REF";
  }
}
