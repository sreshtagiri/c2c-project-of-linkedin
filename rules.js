// Shared rules: pure filtering/sorting/pagination is easy to test; Zod validates every editable form.
export const statuses = ['Applied', 'Pending', 'Interview', 'Selected', 'Rejected'];
export const roles = ['job_seeker', 'recruiter'];
export const jobTypes = ['C2C', 'W2', 'Full-Time', 'Contract'];

export function matchesJob(job, f = {}) {
  const text = [job.title, job.company, job.location, job.type, job.description, ...(job.skills || [])]
    .join(' ')
    .toLowerCase();
  const words = (f.keyword || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const skills = (f.skills || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);

  return words.every(w => text.includes(w))
    && (!f.usOnly || job.country === 'USA')
    && (!f.jobType || f.jobType === 'all' || job.type === f.jobType)
    && (!f.location || (job.location || '').toLowerCase().includes(f.location.trim().toLowerCase()))
    && skills.every(s => (job.skills || []).some(v => v.toLowerCase().includes(s)))
    && (f.experience === '' || f.experience == null || (job.experience_years != null && job.experience_years <= Number(f.experience)))
    && (f.salary === '' || f.salary == null || (job.salary_max != null && job.salary_max >= Number(f.salary)))
    && (f.source !== 'real' || !job.is_demo)
    && (f.source !== 'demo' || job.is_demo);
}

export function relevanceScore(job, f = {}) {
  const words = (f.keyword || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const skills = (f.skills || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  const tokens = [...new Set([...words, ...skills])];
  if (!tokens.length) return 0;

  const title = (job.title || '').toLowerCase();
  const company = (job.company || '').toLowerCase();
  const location = (job.location || '').toLowerCase();
  const jobSkills = (job.skills || []).map(s => s.toLowerCase());
  const desc = (job.description || '').toLowerCase();

  let score = 0;
  for (const t of tokens) {
    if (title.includes(t)) score += 4;
    if (jobSkills.some(s => s.includes(t))) score += 3;
    if (company.includes(t)) score += 2;
    if (location.includes(t)) score += 1;
    if (desc.includes(t)) score += 1;
  }
  return score;
}

export function sortJobs(list, sortBy = 'latest', f = {}) {
  const copy = [...list];
  if (sortBy === 'relevance') {
    return copy.sort((a, b) => {
      const diff = relevanceScore(b, f) - relevanceScore(a, f);
      if (diff !== 0) return diff;
      return String(b.posted || '').localeCompare(String(a.posted || '')) || (Number(b.id) || 0) - (Number(a.id) || 0);
    });
  }
  if (sortBy === 'salary_desc') {
    return copy.sort((a, b) => {
      const salA = a.salary_max ?? a.salary_min ?? -1;
      const salB = b.salary_max ?? b.salary_min ?? -1;
      if (salB !== salA) return salB - salA;
      return String(b.posted || '').localeCompare(String(a.posted || '')) || (Number(b.id) || 0) - (Number(a.id) || 0);
    });
  }
  return copy.sort((a, b) => String(b.posted || '').localeCompare(String(a.posted || '')) || (Number(b.id) || 0) - (Number(a.id) || 0));
}

export function paginateJobs(list, page = 1, pageSize = 6) {
  const totalItems = list.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: list.slice(start, start + pageSize),
    page: safePage,
    totalPages,
    totalItems
  };
}

export function validateResumeFile(file) {
  if (!file) return 'Choose a resume file first.';
  const allowed = /\.(pdf|doc|docx)$/i;
  if (!allowed.test(file.name || '')) return 'Resume must be a PDF, DOC, or DOCX file.';
  if (file.size > 5 * 1024 * 1024) return 'Resume file size must be 5 MB or smaller.';
  return null;
}

export function createSchemas(z) {
  const text = n => z.string().trim().min(1, 'This field is required.').max(n);
  const linkedin = z.string().max(500).regex(/^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9_%/-]+$/, 'Enter an https://www.linkedin.com/in/ profile URL.').nullable();
  const phone = z.string().regex(/^[0-9+(). -]{7,30}$/, 'Enter a valid phone number.').nullable();
  return {
    profile: z.object({ display_name: text(100), linkedin_url: linkedin, phone }),
    auth: z.object({ email: z.email().max(255), password: z.string().min(6).max(128) }),
    registration: z.object({
      display_name: text(100),
      email: z.email().max(255),
      password: z.string().min(8, 'Use at least 8 characters.').max(128),
      role: z.enum(roles).default('job_seeker')
    }),
    draft: z.object({ subject: text(200), body: text(10000) }),
    status: z.enum(statuses),
    job: z.object({
      title: text(150),
      company: text(150),
      location: text(150),
      country: text(80),
      job_type: text(40),
      description: text(10000),
      recruiter_name: text(100),
      recruiter_company: text(150),
      recruiter_email: z.email().max(255),
      recruiter_phone: phone,
      recruiter_linkedin: linkedin,
      skills: z.array(text(80)).max(30),
      experience_years: z.number().int().min(0).max(60).nullable(),
      salary_min: z.number().int().min(0).max(10000000).nullable(),
      salary_max: z.number().int().min(0).max(10000000).nullable()
    }).refine(j => j.salary_min == null || j.salary_max == null || j.salary_min <= j.salary_max, {
      message: 'Maximum salary must be at least the minimum salary.',
      path: ['salary_max']
    })
  };
}
