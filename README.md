# AdmitFlow — College Admission Consultancy Management Platform

AdmitFlow is a production-ready, multi-tenant, database-connected SaaS web application built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase (PostgreSQL, Auth, Storage, Realtime, Edge Functions)**, **Razorpay**, **ExcelJS**, **Recharts**, and **jsPDF**.

## Architecture Highlights

- **20 PostgreSQL Tables** in [`supabase/migrations/`](./supabase/migrations) with UUID primary keys, integer paise financial precision, automatic sequential codes, cycle-preventing unlimited hierarchy triggers, immutable referral ownership, immutable payment/audit ledgers, and atomic balance recalculation.
- **Complete Row Level Security (RLS)** on all 20 tables and 4 private Supabase Storage buckets (`student-documents`, `payment-proofs`, `expense-receipts`, `avatars`).
- **Strict Single-Record Demo Seed** in [`supabase/seed.sql`](./supabase/seed.sql) (`1` Demo Consultancy, `1` Consultant, `1` Head, `1` Agent, `1` Sub-Agent, `1` Student, `1` College, `1` Course, `1` Admission of ₹35,000, `1` Payment of ₹20,000 leaving ₹15,000 pending, `1` Commission Rule, `1` Commission, `1` Expense, `1` Notification, `1` Payment Reminder) plus `fn_cleanup_demo_data()` safe cleanup.
- **New Real Organizations** start completely empty of business data via `/onboarding`.

## Setup Instructions

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment**:
   Copy `.env.example` to `.env.local` and supply your Supabase project credentials and Razorpay Test Mode keys:
   ```bash
   cp .env.example .env.local
   ```
3. **Run Supabase migrations**:
   Apply the SQL migrations in order against your Supabase PostgreSQL instance:
   - `supabase/migrations/20261201000001_initial_schema.sql`
   - `supabase/migrations/20261201000002_functions_and_triggers.sql`
   - `supabase/migrations/20261201000003_rls_and_storage.sql`
4. **(Optional) Seed single connected demo dataset**:
   Run `supabase/seed.sql` (Demo login password: `DemoUser@2026`, e.g., `demo_consultant` / `demo-consultant@admitflow.example`).
5. **Deploy Edge Function for scheduled payment reminders**:
   ```bash
   supabase functions deploy payment-reminders
   ```
6. **Run locally / build / test**:
   ```bash
   npm run typecheck
   npm test
   npm run lint
   npm run build
   npm run dev
   ```
