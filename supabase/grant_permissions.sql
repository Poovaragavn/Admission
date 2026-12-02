-- Paste and RUN this inside your Supabase Dashboard -> SQL Editor (browser)
-- 1. Grant PostgREST role privileges on public schema tables, sequences, and functions
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

-- 2. Allow Main Consultant and Head to view all organization records while restricting below-head roles
CREATE OR REPLACE FUNCTION public.is_main_consultant()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.auth_role() IN ('main_consultant', 'head'), false);
$$;

NOTIFY pgrst, 'reload schema';
