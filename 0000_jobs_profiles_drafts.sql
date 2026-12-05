CREATE TABLE public.jobs (
  id serial PRIMARY KEY,
  title text NOT NULL, company text NOT NULL, location text NOT NULL, country text NOT NULL,
  job_type text NOT NULL, description text NOT NULL, posted date NOT NULL DEFAULT current_date,
  recruiter_name text NOT NULL, recruiter_company text NOT NULL,
  recruiter_email text, recruiter_phone text, recruiter_linkedin text
);
GRANT SELECT ON public.jobs TO anon, authenticated;
GRANT ALL ON public.jobs TO service_role;
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view jobs" ON public.jobs FOR SELECT TO anon, authenticated USING (true);

INSERT INTO public.jobs (title,company,location,country,job_type,description,posted,recruiter_name,recruiter_company,recruiter_email,recruiter_phone) VALUES
('Senior Java Developer','Bluepeak Systems','Dallas, TX, USA','USA','C2C','Spring Boot, microservices and AWS. 12+ month contract. C2C and W2 accepted.','2026-12-01','Priya Sharma','Bluepeak Systems','priya.sharma@bluepeak.example','(214) 555-0142'),
('Java Full Stack Developer','Northgate Tech','Remote, USA','USA','W2','Java 17, React and Kafka. Long-term W2 role for a banking client.','2026-11-29','Michael Brown','Northgate Tech','m.brown@northgate.example',null),
('Bench Sales Recruiter','TalentBridge Inc','Edison, NJ, USA','USA','Full-Time','Market bench consultants, manage hotlist and build vendor relationships. Bench sales experience required.','2026-11-28','Anita Rao','TalentBridge Inc','anita.rao@talentbridge.example','(732) 555-0187'),
('Data Engineer (C2C)','Cloudline Partners','Charlotte, NC, USA','USA','C2C','Python, Spark and Snowflake. Hybrid 3 days onsite. C2C only.','2026-11-27','David Lee','Cloudline Partners','david.lee@cloudline.example','(704) 555-0119'),
('Sales Executive - IT Staffing','Vertex Staffing','Chicago, IL, USA','USA','Full-Time','Grow client accounts for IT staffing services. Full-Time with commission.','2026-11-25','Sarah Johnson','Vertex Staffing','sarah.j@vertex.example',null),
('Hotlist Coordinator','Apex Consulting','Austin, TX, USA','USA','W2','Share daily hotlist of available consultants with vendors. Bench and C2C knowledge a plus.','2026-11-24','Ravi Kumar','Apex Consulting','ravi.kumar@apex.example','(512) 555-0163'),
('DevOps Engineer','Maple Digital','Toronto, ON, Canada','Canada','Full-Time','Kubernetes, Terraform and Azure. Full-Time role in Canada.','2026-11-23','Emily Chen','Maple Digital','emily.chen@maple.example',null),
('Java Developer - Contract','Thames Software','London, UK','UK','C2C','Core Java and Spring for a fintech client. 6-month contract.','2026-11-22','James Wilson','Thames Software','j.wilson@thames.example',null),
('.NET Developer','Summit IT Group','Atlanta, GA, USA','USA','C2C','C#, .NET Core and Azure. Open to C2C and W2 candidates.','2026-11-20','Kavya Reddy','Summit IT Group','kavya.reddy@summit.example','(404) 555-0178'),
('QA Automation Engineer','Pinecrest Labs','Bangalore, India','India','Full-Time','Selenium, Java and CI/CD pipelines. Full-Time role.','2026-11-18','Arjun Mehta','Pinecrest Labs','arjun.m@pinecrest.example',null);

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text, linkedin_url text, phone text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own profile select" ON public.profiles FOR SELECT TO authenticated USING ((select auth.uid()) = id);
CREATE POLICY "Own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = id);
CREATE POLICY "Own profile update" ON public.profiles FOR UPDATE TO authenticated USING ((select auth.uid()) = id) WITH CHECK ((select auth.uid()) = id);

CREATE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name) VALUES (NEW.id, NEW.raw_user_meta_data->>'display_name');
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM public, anon, authenticated;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE public.saved_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  job_id int REFERENCES public.jobs(id) ON DELETE SET NULL,
  subject text NOT NULL, body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.saved_drafts TO authenticated;
GRANT ALL ON public.saved_drafts TO service_role;
ALTER TABLE public.saved_drafts ENABLE ROW LEVEL SECURITY;
CREATE INDEX saved_drafts_user_idx ON public.saved_drafts (user_id, created_at DESC);
CREATE INDEX saved_drafts_job_idx ON public.saved_drafts (job_id);
CREATE POLICY "Own drafts select" ON public.saved_drafts FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Own drafts insert" ON public.saved_drafts FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Own drafts delete" ON public.saved_drafts FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);