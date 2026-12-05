-- C2C Career Finder: Migration 0002
-- Run this script in your Supabase / Lovable Cloud SQL Editor to enable:
-- 1. 'Selected' application status
-- 2. User role and resume metadata columns on public.profiles
-- 3. Recruiter access to view and update applications for jobs they own
-- 4. Recruiter access to view applicant profile details for their job postings
-- 5. Private 'resumes' Storage bucket with owner-scoped RLS policies

-- 1. Allow 'Selected' in application_status constraint
ALTER TABLE public.applications
  DROP CONSTRAINT IF EXISTS application_status;

ALTER TABLE public.applications
  ADD CONSTRAINT application_status
  CHECK (status IN ('Applied', 'Pending', 'Interview', 'Selected', 'Rejected'));

-- 2. Store user role and resume metadata in profiles and sync role from auth metadata on signup
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'job_seeker',
  ADD COLUMN IF NOT EXISTS resume_path text,
  ADD COLUMN IF NOT EXISTS resume_name text;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('job_seeker', 'recruiter'));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_role text;
BEGIN
  user_role := COALESCE(NEW.raw_user_meta_data->>'role', 'job_seeker');
  IF user_role NOT IN ('job_seeker', 'recruiter') THEN
    user_role := 'job_seeker';
  END IF;

  INSERT INTO public.profiles (id, display_name, role)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'display_name', user_role)
  ON CONFLICT (id) DO UPDATE
    SET display_name = COALESCE(EXCLUDED.display_name, public.profiles.display_name),
        role = EXCLUDED.role;

  RETURN NEW;
END $$;

-- 3. Allow recruiters to view and update applications for jobs they own
DROP POLICY IF EXISTS "Recruiters read own job applications" ON public.applications;
CREATE POLICY "Recruiters read own job applications"
  ON public.applications
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.jobs j
      WHERE j.id = applications.job_id
        AND j.owner_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "Recruiters update own job applications" ON public.applications;
CREATE POLICY "Recruiters update own job applications"
  ON public.applications
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.jobs j
      WHERE j.id = applications.job_id
        AND j.owner_id = (select auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.jobs j
      WHERE j.id = applications.job_id
        AND j.owner_id = (select auth.uid())
    )
  );

-- 4. Allow recruiters to read basic profile info of applicants who applied to their jobs
DROP POLICY IF EXISTS "Recruiters read applicant profiles" ON public.profiles;
CREATE POLICY "Recruiters read applicant profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.applications a
      JOIN public.jobs j ON j.id = a.job_id
      WHERE a.user_id = profiles.id
        AND j.owner_id = (select auth.uid())
    )
  );

-- 5. Private 'resumes' storage bucket (owner-scoped read/write/delete)
INSERT INTO storage.buckets (id, name, public)
VALUES ('resumes', 'resumes', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Users manage own resumes" ON storage.objects;
CREATE POLICY "Users manage own resumes"
  ON storage.objects
  FOR ALL
  TO authenticated
  USING (
    bucket_id = 'resumes'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'resumes'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );
