ALTER TABLE public.jobs ADD COLUMN owner_id uuid, ADD COLUMN skills text[] NOT NULL DEFAULT '{}', ADD COLUMN experience_years integer, ADD COLUMN salary_min integer, ADD COLUMN salary_max integer, ADD COLUMN is_demo boolean NOT NULL DEFAULT false, ADD COLUMN archived boolean NOT NULL DEFAULT false;
UPDATE public.jobs SET is_demo = true WHERE owner_id IS NULL;
CREATE INDEX jobs_owner_posted_idx ON public.jobs(owner_id, posted DESC);
GRANT INSERT, UPDATE ON public.jobs TO authenticated;
DROP POLICY "Anyone can view jobs" ON public.jobs;
CREATE POLICY "Public active jobs" ON public.jobs FOR SELECT TO anon USING (NOT archived);
CREATE POLICY "Active or own jobs" ON public.jobs FOR SELECT TO authenticated USING (NOT archived OR owner_id = (select auth.uid()));
CREATE POLICY "Post own jobs" ON public.jobs FOR INSERT TO authenticated WITH CHECK (owner_id = (select auth.uid()) AND NOT is_demo AND NOT archived);
CREATE POLICY "Manage own jobs" ON public.jobs FOR UPDATE TO authenticated USING (owner_id = (select auth.uid())) WITH CHECK (owner_id = (select auth.uid()) AND NOT is_demo);
CREATE TABLE public.saved_jobs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, job_id integer NOT NULL REFERENCES public.jobs(id), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,job_id));
GRANT SELECT,INSERT,DELETE ON public.saved_jobs TO authenticated;
GRANT ALL ON public.saved_jobs TO service_role;
ALTER TABLE public.saved_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own bookmarks" ON public.saved_jobs FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Create own bookmarks" ON public.saved_jobs FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Delete own bookmarks" ON public.saved_jobs FOR DELETE TO authenticated USING (user_id = (select auth.uid()));
CREATE INDEX saved_jobs_user_created_idx ON public.saved_jobs(user_id,created_at DESC);
CREATE INDEX saved_jobs_job_idx ON public.saved_jobs(job_id);
CREATE TABLE public.applications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, job_id integer NOT NULL REFERENCES public.jobs(id), status text NOT NULL DEFAULT 'Pending', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,job_id), CONSTRAINT application_status CHECK (status IN ('Applied','Pending','Interview','Rejected')));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.applications TO authenticated;
GRANT ALL ON public.applications TO service_role;
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own applications" ON public.applications FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Create own applications" ON public.applications FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Update own applications" ON public.applications FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Delete own applications" ON public.applications FOR DELETE TO authenticated USING (user_id = (select auth.uid()));
CREATE INDEX applications_user_created_idx ON public.applications(user_id,created_at DESC);
CREATE INDEX applications_job_idx ON public.applications(job_id);
CREATE FUNCTION public.validate_finder_job() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF length(trim(NEW.title)) NOT BETWEEN 1 AND 150 OR length(trim(NEW.company)) NOT BETWEEN 1 AND 150 OR length(trim(NEW.location)) NOT BETWEEN 1 AND 150 OR length(trim(NEW.country)) NOT BETWEEN 1 AND 80 OR length(trim(NEW.job_type)) NOT BETWEEN 1 AND 40 OR length(trim(NEW.description)) NOT BETWEEN 1 AND 10000 OR length(trim(NEW.recruiter_name)) NOT BETWEEN 1 AND 100 OR length(trim(NEW.recruiter_company)) NOT BETWEEN 1 AND 150 THEN RAISE EXCEPTION 'Required listing fields are missing or too long'; END IF;
 IF NEW.experience_years IS NOT NULL AND NEW.experience_years NOT BETWEEN 0 AND 60 THEN RAISE EXCEPTION 'Experience must be between 0 and 60 years'; END IF;
 IF NEW.salary_min < 0 OR NEW.salary_max < 0 OR NEW.salary_min > 10000000 OR NEW.salary_max > 10000000 OR NEW.salary_min > NEW.salary_max THEN RAISE EXCEPTION 'Invalid annual salary range'; END IF;
 IF cardinality(NEW.skills) > 30 OR EXISTS (SELECT 1 FROM unnest(NEW.skills) s WHERE length(trim(s)) NOT BETWEEN 1 AND 80) THEN RAISE EXCEPTION 'Invalid skills'; END IF;
 IF NEW.recruiter_email IS NOT NULL AND (length(NEW.recruiter_email)>255 OR NEW.recruiter_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') THEN RAISE EXCEPTION 'Invalid recruiter email'; END IF;
 IF NEW.recruiter_phone IS NOT NULL AND NEW.recruiter_phone !~ '^[0-9+(). -]{7,30}$' THEN RAISE EXCEPTION 'Invalid phone'; END IF;
 IF NEW.recruiter_linkedin IS NOT NULL AND (length(NEW.recruiter_linkedin)>500 OR NEW.recruiter_linkedin !~ '^https://(www\.)?linkedin\.com/in/[A-Za-z0-9_%/-]+$') THEN RAISE EXCEPTION 'Invalid LinkedIn URL'; END IF;
 IF TG_OP = 'UPDATE' AND (NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.is_demo IS DISTINCT FROM OLD.is_demo) THEN RAISE EXCEPTION 'Listing ownership and demo labels cannot change'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_finder_job BEFORE INSERT OR UPDATE ON public.jobs FOR EACH ROW EXECUTE FUNCTION public.validate_finder_job();
CREATE FUNCTION public.validate_finder_profile() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF NEW.display_name IS NOT NULL AND length(trim(NEW.display_name)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Name must be 1 to 100 characters'; END IF;
 IF NEW.linkedin_url IS NOT NULL AND (length(NEW.linkedin_url)>500 OR NEW.linkedin_url !~ '^https://(www\.)?linkedin\.com/in/[A-Za-z0-9_%/-]+$') THEN RAISE EXCEPTION 'Enter a valid LinkedIn profile URL'; END IF;
 IF NEW.phone IS NOT NULL AND NEW.phone !~ '^[0-9+(). -]{7,30}$' THEN RAISE EXCEPTION 'Enter a valid phone number'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_finder_profile BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.validate_finder_profile();
CREATE FUNCTION public.validate_finder_draft() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN
 IF length(trim(NEW.subject)) NOT BETWEEN 1 AND 200 OR length(trim(NEW.body)) NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'Draft subject or message is missing or too long'; END IF; RETURN NEW; END $$;
CREATE TRIGGER validate_finder_draft BEFORE INSERT ON public.saved_drafts FOR EACH ROW EXECUTE FUNCTION public.validate_finder_draft();