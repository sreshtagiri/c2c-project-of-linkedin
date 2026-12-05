import { z } from './vendor/zod.js';
import { createSchemas, matchesJob, paginateJobs, sortJobs, statuses, validateResumeFile } from './rules.js';

// The publishable key is public. Database RLS policies protect private records.
const db = window.supabase.createClient(
  'https://c--f8f11ea4-207d-4ea9-aa2e-e75c5f653248-prod.lovable.cloud',
  'sb_publishable_t04i95CnONuP1Ggnigsi0w_vJbugYAx'
);

const schema = createSchemas(z);
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const nullable = id => $(id).value.trim() || null;
const number = id => $(id).value === '' ? null : Number($(id).value);

let jobs = [];
let owned = [];
let saved = [];
let applications = [];
let drafts = [];
let recruiterApplicants = [];
let applicantProfiles = new Map();
let currentUser = null;
let profile = null;
let selectedJob = null;
let editingId = null;
let registerMode = false;
let refreshVersion = 0;
let currentPage = 1;
const PAGE_SIZE = 6;

// Toast notifications
const toast = document.createElement('p');
toast.className = 'toast hidden';
toast.setAttribute('role', 'status');
document.body.appendChild(toast);
let toastTimer;
function message(text) {
  toast.textContent = text;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 5000);
}

function validate(s, data) {
  const result = s.safeParse(data);
  if (!result.success) throw new Error(result.error.issues.map(i => i.message).join(' '));
  return result.data;
}

function check(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

function getUserRole() {
  if (!currentUser) return 'guest';
  const role = profile?.role || currentUser.user_metadata?.role || 'job_seeker';
  return role === 'recruiter' ? 'recruiter' : 'job_seeker';
}

function requireLogin(roleHint = null) {
  if (currentUser) return true;
  setAuthMode(!!roleHint, roleHint || 'job_seeker');
  $('authModal').classList.remove('hidden');
  message('Please log in or create an account to continue.');
  return false;
}

async function action(button, fn, target) {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  try {
    await fn();
  } catch (error) {
    const text = error.message || 'Something went wrong. Please try again.';
    if (target) $(target).textContent = text;
    else message(text);
  } finally {
    if (button) button.disabled = false;
  }
}

// Page through the database instead of silently stopping at its row limit.
async function readPages(table, fields, configure = query => query) {
  let result = [];
  let page = 0;
  while (true) {
    const response = await configure(db.from(table).select(fields))
      .order(table === 'jobs' ? 'posted' : 'created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(page * 200, page * 200 + 199);
    const rows = check(response) || [];
    result.push(...rows);
    if (rows.length < 200) return result;
    page++;
  }
}

function toJob(row) {
  return {
    ...row,
    type: row.job_type,
    recruiter: {
      name: row.recruiter_name,
      company: row.recruiter_company,
      email: row.recruiter_email || '',
      phone: row.recruiter_phone || '',
      linkedin: row.recruiter_linkedin || ''
    }
  };
}

function formatDate(date) {
  if (!date) return 'Recently';
  const d = date.includes('T') ? new Date(date) : new Date(date + 'T00:00:00');
  return isNaN(d.getTime()) ? String(date) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function salary(job) {
  const format = v => '$' + Number(v).toLocaleString('en-US');
  if (job.salary_min != null && job.salary_max != null) return format(job.salary_min) + ' – ' + format(job.salary_max) + ' / yr';
  if (job.salary_min != null) return 'From ' + format(job.salary_min) + ' / yr';
  if (job.salary_max != null) return 'Up to ' + format(job.salary_max) + ' / yr';
  return 'Salary not specified';
}

function renderSkillTags(skills = [], limit = 4) {
  if (!skills?.length) return '';
  const shown = skills.slice(0, limit).map(s => `<span class="skill-tag">${esc(s)}</span>`).join('');
  const extra = skills.length > limit ? `<span class="skill-tag">+${skills.length - limit}</span>` : '';
  return `<div class="skill-tags">${shown}${extra}</div>`;
}

function detailsMeta(job) {
  return `
    <div class="meta">💰 ${esc(salary(job))} · ⏱️ ${job.experience_years == null ? 'Experience flexible' : job.experience_years + '+ yrs exp'}</div>
    ${renderSkillTags(job.skills)}
  `;
}

const bookmark = active => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" fill="${active ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" /></svg>`;

function jobCard(job, owner = false) {
  const marked = saved.some(s => s.job_id === job.id);
  const existingApp = applications.find(a => a.job_id === job.id);
  const isRecruiter = getUserRole() === 'recruiter';
  const appCountForJob = owner ? recruiterApplicants.filter(a => a.job_id === job.id).length : 0;

  return `
    <article class="card">
      <div class="card-heading">
        <span class="badge">${esc(job.type)}</span>
        ${job.is_demo ? '<span class="demo-badge">Sample · Demo</span>' : '<span class="source-badge">Recruiter-posted</span>'}
        ${owner && appCountForJob ? `<span class="status-pill status-Applied">${appCountForJob} applicant${appCountForJob === 1 ? '' : 's'}</span>` : ''}
        ${!isRecruiter ? `<button class="btn btn-light icon-btn" type="button" data-save="${job.id}" aria-label="${marked ? 'Unsave' : 'Save'} ${esc(job.title)}" aria-pressed="${marked}" title="${marked ? 'Remove from saved' : 'Save job'}">${bookmark(marked)}</button>` : ''}
      </div>
      <h3>${esc(job.title)}</h3>
      <div class="meta">🏢 ${esc(job.company)} · 📍 ${esc(job.location)}</div>
      ${detailsMeta(job)}
      <p class="desc">${esc(job.description)}</p>
      <div class="meta">Posted ${formatDate(job.posted)}</div>
      <div class="actions">
        <button class="btn" type="button" data-details="${job.id}">View Details</button>
        ${!owner && !isRecruiter ? (
          existingApp
            ? `<span class="status-pill status-${esc(existingApp.status)}">${esc(existingApp.status)}</span>`
            : `<button class="btn btn-light" type="button" data-track="${job.id}">Apply / Track</button>`
        ) : ''}
        ${owner ? `
          <button class="btn btn-light" type="button" data-filter-applicants="${job.id}">Applicants</button>
          <button class="btn btn-light" type="button" data-edit="${job.id}">Edit</button>
          <button class="btn btn-danger" type="button" data-delete-job="${job.id}">Delete</button>
        ` : ''}
      </div>
    </article>
  `;
}

function getFilters() {
  return {
    keyword: $('keyword').value,
    usOnly: $('usOnly').checked,
    location: $('locationFilter').value,
    skills: $('skillsFilter').value,
    jobType: $('jobTypeFilter').value,
    experience: $('experienceFilter').value,
    salary: $('salaryFilter').value,
    source: $('sourceFilter').value,
    sort: $('sortFilter').value
  };
}

function renderJobs() {
  if (!$('experienceFilter').checkValidity() || !$('salaryFilter').checkValidity()) {
    $('matchingJobs').textContent = '0';
    $('jobList').innerHTML = '';
    $('pagination').classList.add('hidden');
    $('resultsSummary').textContent = 'Enter valid numeric experience and salary values.';
    $('noResults').classList.remove('hidden');
    return;
  }

  const f = getFilters();
  const filtered = jobs.filter(job => matchesJob(job, f));
  const sorted = sortJobs(filtered, f.sort, f);
  const paged = paginateJobs(sorted, currentPage, PAGE_SIZE);
  currentPage = paged.page;

  $('matchingJobs').textContent = sorted.length;
  $('resultsSummary').textContent = `Showing ${paged.items.length} of ${sorted.length} matching jobs (${jobs.length} total active)`;
  $('noResults').classList.toggle('hidden', sorted.length > 0);
  $('jobList').innerHTML = paged.items.map(j => jobCard(j)).join('');

  $('pagination').classList.toggle('hidden', paged.totalPages <= 1);
  $('pageIndicator').textContent = `Page ${paged.page} of ${paged.totalPages}`;
  $('prevPageBtn').disabled = paged.page <= 1;
  $('nextPageBtn').disabled = paged.page >= paged.totalPages;
}

async function loadJobs() {
  $('jobsError').classList.add('hidden');
  $('loading').classList.remove('hidden');
  try {
    const [rows, total, demo] = await Promise.all([
      readPages('jobs', '*', q => q.eq('archived', false)),
      db.from('jobs').select('id', { count: 'exact', head: true }).eq('archived', false),
      db.from('jobs').select('id', { count: 'exact', head: true }).eq('archived', false).eq('is_demo', true)
    ]);
    check(total);
    check(demo);
    jobs = rows.map(toJob);
    $('totalJobs').textContent = total.count ?? 0;
    $('demoJobs').textContent = demo.count ?? 0;
    $('loading').classList.add('hidden');
    renderJobs();
  } catch (error) {
    $('loading').classList.add('hidden');
    $('jobsErrorText').textContent = error.message || 'Could not load job listings from the database.';
    $('jobsError').classList.remove('hidden');
  }
}

function resetFilters() {
  ['keyword', 'locationFilter', 'skillsFilter', 'experienceFilter', 'salaryFilter'].forEach(id => $(id).value = '');
  $('jobTypeFilter').value = 'all';
  $('sourceFilter').value = 'all';
  $('sortFilter').value = 'latest';
  $('usOnly').checked = false;
  currentPage = 1;
  document.querySelectorAll('#chips .chip').forEach(c => c.classList.remove('active'));
  renderJobs();
}

// Search & Filter listeners
['keyword', 'locationFilter', 'skillsFilter', 'experienceFilter', 'salaryFilter'].forEach(id => $(id).addEventListener('input', () => { currentPage = 1; renderJobs(); }));
['usOnly', 'jobTypeFilter', 'sourceFilter', 'sortFilter'].forEach(id => $(id).addEventListener('change', () => { currentPage = 1; renderJobs(); }));
$('prevPageBtn').addEventListener('click', () => { if (currentPage > 1) { currentPage--; renderJobs(); $('jobs').scrollIntoView({ behavior: 'smooth' }); } });
$('nextPageBtn').addEventListener('click', () => { currentPage++; renderJobs(); $('jobs').scrollIntoView({ behavior: 'smooth' }); });
$('clearBtn').addEventListener('click', resetFilters);
$('resetEmptyBtn').addEventListener('click', resetFilters);
$('retryJobsBtn').addEventListener('click', loadJobs);

['Java Developer', 'C2C', 'Data Engineer', 'DevOps', 'Bench Sales', 'W2', 'Full-Time', 'Remote'].forEach(k => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.textContent = k;
  b.addEventListener('click', () => {
    const isSame = $('keyword').value === k;
    document.querySelectorAll('#chips .chip').forEach(c => c.classList.remove('active'));
    $('keyword').value = isSame ? '' : k;
    if (!isSame) b.classList.add('active');
    renderJobs();
  });
  $('chips').appendChild(b);
});

// Job Details Modal
function updateModalButtons() {
  if (!selectedJob) return;
  const marked = saved.some(s => s.job_id === selectedJob.id);
  const tracked = applications.find(a => a.job_id === selectedJob.id);
  const isRecruiter = getUserRole() === 'recruiter';

  $('modalSaveBtn').classList.toggle('hidden', isRecruiter);
  $('modalApplyBtn').classList.toggle('hidden', isRecruiter);
  $('modalSaveBtn').textContent = marked ? 'Saved ✓ (Remove)' : 'Save Job';
  $('modalApplyBtn').textContent = tracked ? `Status: ${tracked.status}` : 'Apply / Track Application';
  $('modalApplyBtn').disabled = !!tracked;
}

function openDetails(id) {
  selectedJob = jobs.find(j => j.id === id) || owned.find(j => j.id === id);
  if (!selectedJob) {
    message('This listing is no longer available.');
    return;
  }
  const j = selectedJob;
  const r = j.recruiter;
  const linkedin = /^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9_%/-]+$/.test(r.linkedin) ? r.linkedin : '';

  $('modalContent').innerHTML = `
    <div class="card-heading">
      <span class="badge">${esc(j.type)}</span>
      ${j.is_demo ? '<span class="demo-badge">Sample · Demo (fictional)</span>' : '<span class="source-badge">Recruiter-posted</span>'}
    </div>
    <h2 id="modalTitle">${esc(j.title)}</h2>
    <p class="meta">🏢 ${esc(j.company)} · 📍 ${esc(j.location)} · Posted ${formatDate(j.posted)}</p>
    ${detailsMeta(j)}
    <p style="white-space: pre-wrap; margin-top: 12px;">${esc(j.description)}</p>
    <div class="recruiter">
      <h3>Recruiter Contact</h3>
      <p><strong>Name:</strong> ${esc(r.name)}</p>
      <p><strong>Company:</strong> ${esc(r.company)}</p>
      <p><strong>Email:</strong> ${r.email ? `<a href="mailto:${esc(encodeURIComponent(r.email))}">${esc(r.email)}</a>` : 'Not available'}</p>
      <p><strong>Phone:</strong> ${r.phone ? `<a href="tel:${esc(r.phone.replace(/[^+0-9]/g, ''))}">${esc(r.phone)}</a>` : 'Not available'}</p>
      ${linkedin ? `<p><a href="${esc(linkedin)}" target="_blank" rel="noopener noreferrer">View LinkedIn profile ↗</a></p>` : ''}
    </div>
  `;

  updateModalButtons();
  generateDraft();
  $('copyMsg').textContent = '';
  $('modal').classList.remove('hidden');
  $('closeModal').focus();
}

$('modalSaveBtn').addEventListener('click', e => action(e.currentTarget, async () => {
  if (!requireLogin() || !selectedJob) return;
  const existing = saved.find(s => s.job_id === selectedJob.id);
  check(existing
    ? await db.from('saved_jobs').delete().eq('id', existing.id).eq('user_id', currentUser.id)
    : await db.from('saved_jobs').insert({ user_id: currentUser.id, job_id: selectedJob.id })
  );
  await refreshPrivate();
  updateModalButtons();
  message(existing ? 'Removed from saved jobs.' : 'Job saved to your dashboard.');
}));

async function applyToJob(jobId) {
  if (applications.some(a => a.job_id === jobId)) {
    throw new Error('You have already applied to this job.');
  }
  const res = await db.from('applications').insert({ user_id: currentUser.id, job_id: jobId, status: 'Applied' });
  if (res.error) {
    if (res.error.code === '23505' || /duplicate/i.test(res.error.message)) {
      throw new Error('You have already applied to this job.');
    }
    throw new Error(res.error.message);
  }
}

$('modalApplyBtn').addEventListener('click', e => action(e.currentTarget, async () => {
  if (!requireLogin() || !selectedJob) return;
  await applyToJob(selectedJob.id);
  await refreshPrivate();
  updateModalButtons();
  message('Application submitted and tracked as Applied.');
}));

function generateDraft() {
  if (!selectedJob) return;
  const r = selectedJob.recruiter;
  const contact = [profile?.phone, currentUser?.email, profile?.linkedin_url].filter(Boolean).join(' | ') || '[Phone] | [Email] | [LinkedIn profile URL]';
  $('profileHint').classList.toggle('hidden', !!profile?.display_name);
  $('emailSubject').value = ('Application for ' + selectedJob.title + ' (' + selectedJob.type + ')').slice(0, 200);
  $('emailBody').value = `Hi ${r.name},\n\nI came across the ${selectedJob.title} position at ${r.company} (${selectedJob.location}) and I am very interested in this ${selectedJob.type} opportunity.\n\nI would be glad to share my resume and discuss how my skills and experience align with your requirements.\n\nPlease let me know a convenient time to connect.\n\nThank you for your time.\n\nBest regards,\n${profile?.display_name || '[Your Name]'}\n${contact}`;
  updateMailto();
}

function updateMailto() {
  const result = schema.draft.safeParse({ subject: $('emailSubject').value, body: $('emailBody').value });
  const demo = selectedJob?.is_demo;
  const disabled = !result.success || !!demo || !selectedJob?.recruiter.email;
  $('mailtoBtn').classList.toggle('disabled-link', disabled);
  $('mailtoBtn').setAttribute('aria-disabled', String(disabled));
  $('mailtoBtn').title = demo ? 'Demo contacts are fictional; no email can be sent to them.' : 'Open your email app';
  $('mailtoBtn').href = !disabled
    ? 'mailto:' + encodeURIComponent(selectedJob?.recruiter.email || '') + '?subject=' + encodeURIComponent(result.data.subject) + '&body=' + encodeURIComponent(result.data.body)
    : '#';
}

$('mailtoBtn').addEventListener('click', e => {
  if ($('mailtoBtn').getAttribute('aria-disabled') === 'true') {
    e.preventDefault();
    message(selectedJob?.is_demo ? 'Demo recruiter contacts are fictional. You can still edit and copy the draft.' : 'Enter a valid subject and message first.');
  }
});
$('generateBtn').addEventListener('click', generateDraft);
['emailSubject', 'emailBody'].forEach(id => $(id).addEventListener('input', updateMailto));

$('copyBtn').addEventListener('click', e => action(e.currentTarget, async () => {
  const draft = validate(schema.draft, { subject: $('emailSubject').value, body: $('emailBody').value });
  await navigator.clipboard.writeText('Subject: ' + draft.subject + '\n\n' + draft.body);
  $('copyMsg').textContent = 'Email copied to clipboard.';
}, 'copyMsg'));

$('saveDraftBtn').addEventListener('click', e => action(e.currentTarget, async () => {
  if (!requireLogin() || !selectedJob) return;
  const d = validate(schema.draft, { subject: $('emailSubject').value, body: $('emailBody').value });
  check(await db.from('saved_drafts').insert({ user_id: currentUser.id, job_id: selectedJob.id, ...d }));
  $('copyMsg').textContent = 'Draft saved to My Saved Drafts.';
  await refreshPrivate();
}, 'copyMsg'));

// Authentication
function setAuthMode(reg, defaultRole = 'job_seeker') {
  registerMode = reg;
  $('authTitle').textContent = reg ? 'Create Account' : 'Login';
  $('authSubtitle').textContent = reg ? 'Choose your role to get started with C2C Career Finder.' : 'Sign in to access your personalized dashboard.';
  $('authSubmit').textContent = reg ? 'Register' : 'Login';
  $('nameField').classList.toggle('hidden', !reg);
  $('authName').required = reg;
  $('authRole').value = defaultRole;
  $('authPassword').minLength = reg ? 8 : 6;
  $('authPassword').autocomplete = reg ? 'new-password' : 'current-password';
  $('toggleAuth').textContent = reg ? 'Already have an account? Login' : 'New here? Create an account';
  $('authMsg').textContent = '';
  $('resendVerifyBtn')?.classList.add('hidden');
}

$('loginBtn').addEventListener('click', () => { setAuthMode(false); $('authModal').classList.remove('hidden'); $('authEmail').focus(); });
$('heroCtaRecruiter').addEventListener('click', () => {
  if (currentUser) {
    if (getUserRole() === 'recruiter') { location.hash = '#recruiter'; openJobForm(); }
    else message('You are signed in as a Job Seeker. Register a Recruiter account to post jobs.');
    return;
  }
  setAuthMode(true, 'recruiter');
  $('authModal').classList.remove('hidden');
  $('authName').focus();
});
$('toggleAuth').addEventListener('click', e => { e.preventDefault(); setAuthMode(!registerMode); });

$('authForm').addEventListener('submit', e => {
  e.preventDefault();
  action($('authSubmit'), async () => {
    $('authMsg').textContent = 'Please wait…';
    const values = { email: $('authEmail').value.trim(), password: $('authPassword').value };
    if (registerMode) {
      const data = validate(schema.registration, {
        ...values,
        display_name: $('authName').value.trim(),
        role: $('authRole').value
      });
      const result = await db.auth.signUp({
        email: data.email,
        password: data.password,
        options: {
          emailRedirectTo: window.location.origin,
          data: { display_name: data.display_name, role: data.role }
        }
      });
      check(result);
      $('authMsg').textContent = result.data.session
        ? 'Account created and signed in.'
        : 'Verification email sent! Please confirm your email address, then log in.';
      if (result.data.session) $('authModal').classList.add('hidden');
    } else {
      validate(schema.auth, values);
      const res = await db.auth.signInWithPassword(values);
      if (res.error) {
        const msg = res.error.message || 'Authentication failed.';
        if (/email not confirmed/i.test(msg)) {
          $('resendVerifyBtn').classList.remove('hidden');
          throw new Error('Your email is not confirmed yet. Check your inbox or click "Resend Verification Email" below.');
        }
        if (/invalid login credentials/i.test(msg)) {
          throw new Error('Invalid email or password. Please check your credentials and try again.');
        }
        throw new Error(msg);
      }
      $('resendVerifyBtn').classList.add('hidden');
      $('authModal').classList.add('hidden');
      message('Signed in successfully.');
    }
    $('authPassword').value = '';
  }, 'authMsg');
});

$('logoutBtn').addEventListener('click', e => action(e.currentTarget, async () => {
  check(await db.auth.signOut());
  location.hash = '#dashboard';
  message('You have been logged out.');
}));

db.auth.onAuthStateChange((event, session) => {
  if (!['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT', 'USER_UPDATED'].includes(event)) return;
  currentUser = session?.user || null;
  setTimeout(() => refreshPrivate().catch(error => message(error.message)), 0);
});

// Application status timeline helper
function renderTimeline(status) {
  if (status === 'Rejected') {
    return `<div class="timeline-rejected">Status: Rejected — Application closed</div>`;
  }
  const steps = ['Applied', 'Pending', 'Interview', 'Selected'];
  const currentIdx = Math.max(0, steps.indexOf(status));
  return `
    <div class="timeline" aria-label="Application status timeline">
      ${steps.map((step, idx) => {
        const done = idx < currentIdx;
        const current = idx === currentIdx;
        const cls = [
          'timeline-step',
          done ? 'done' : '',
          current ? 'current' : '',
          step === 'Selected' ? 'selected-step' : ''
        ].filter(Boolean).join(' ');
        return `<div class="${cls}"><div class="timeline-dot"></div><span>${step}</span></div>`;
      }).join('')}
    </div>
  `;
}

async function refreshPrivate() {
  const version = ++refreshVersion;
  const user = currentUser;

  if (!user) {
    profile = null;
    saved = [];
    applications = [];
    drafts = [];
    owned = [];
    recruiterApplicants = [];
    applicantProfiles = new Map();
    selectedJob = null;
    editingId = null;
    ['emailSubject', 'emailBody', 'authPassword', 'authName', 'authEmail'].forEach(id => $(id).value = '');
    ['savedCount', 'applicationCount', 'pendingCount', 'interviewCount', 'dashTotalApps', 'dashSavedJobs', 'dashPendingApps', 'dashInterviews', 'dashSelectedApps', 'recTotalJobs', 'recTotalApps', 'recInterviewApps', 'recSelectedApps'].forEach(id => $(id).textContent = '0');
    ['savedList', 'applicationList', 'draftList', 'ownedList', 'recentActivityList', 'applicantList'].forEach(id => $(id).innerHTML = '');
    ['profileForm', 'jobForm'].forEach(id => $(id).reset());
    ['modal', 'jobModal', 'authModal'].forEach(id => $(id).classList.add('hidden'));
    $('applicantError').classList.add('hidden');
  } else {
    const [p, s, a, d, o, sc, ac, pc, ic] = await Promise.all([
      db.from('profiles').select('display_name,linkedin_url,phone').eq('id', user.id).maybeSingle(),
      readPages('saved_jobs', 'id,job_id,created_at,jobs(*)', q => q.eq('user_id', user.id)),
      readPages('applications', 'id,job_id,status,created_at,updated_at,jobs(*)', q => q.eq('user_id', user.id)),
      readPages('saved_drafts', 'id,subject,body,created_at', q => q.eq('user_id', user.id)),
      readPages('jobs', '*', q => q.eq('owner_id', user.id).eq('archived', false)),
      db.from('saved_jobs').select('id', { head: true, count: 'exact' }).eq('user_id', user.id),
      db.from('applications').select('id', { head: true, count: 'exact' }).eq('user_id', user.id),
      db.from('applications').select('id', { head: true, count: 'exact' }).eq('user_id', user.id).eq('status', 'Pending'),
      db.from('applications').select('id', { head: true, count: 'exact' }).eq('user_id', user.id).eq('status', 'Interview')
    ]);
    if (version !== refreshVersion || user.id !== currentUser?.id) return;

    profile = check(p) || {};
    check(sc); check(ac); check(pc); check(ic);
    saved = s;
    applications = a;
    drafts = d;
    owned = o.map(toJob);

    // Fetch applicants for recruiter-owned jobs
    recruiterApplicants = [];
    applicantProfiles = new Map();
    $('applicantError').classList.add('hidden');

    if (owned.length) {
      try {
        const ownedIds = owned.map(j => j.id);
        const appRows = await readPages(
          'applications',
          'id,user_id,job_id,status,created_at,updated_at',
          q => q.in('job_id', ownedIds)
        );
        recruiterApplicants = appRows;
        const userIds = [...new Set(appRows.map(r => r.user_id).filter(Boolean))];
        if (userIds.length) {
          const profRes = await db.from('profiles').select('id,display_name,linkedin_url,phone').in('id', userIds);
          if (!profRes.error && profRes.data) {
            profRes.data.forEach(pr => applicantProfiles.set(pr.id, pr));
          }
        }
      } catch (err) {
        $('applicantError').textContent = 'Applicant details require the latest database RLS policy (DATABASE_MIGRATION_0002.sql).';
        $('applicantError').classList.remove('hidden');
      }
    }

    const selectedCount = applications.filter(app => app.status === 'Selected').length;
    $('savedCount').textContent = sc.count ?? 0;
    $('applicationCount').textContent = ac.count ?? 0;
    $('pendingCount').textContent = pc.count ?? 0;
    $('interviewCount').textContent = ic.count ?? 0;

    $('dashTotalApps').textContent = ac.count ?? 0;
    $('dashSavedJobs').textContent = sc.count ?? 0;
    $('dashPendingApps').textContent = pc.count ?? 0;
    $('dashInterviews').textContent = ic.count ?? 0;
    $('dashSelectedApps').textContent = selectedCount;

    $('recTotalJobs').textContent = owned.length;
    $('recTotalApps').textContent = recruiterApplicants.length;
    $('recInterviewApps').textContent = recruiterApplicants.filter(r => r.status === 'Interview').length;
    $('recSelectedApps').textContent = recruiterApplicants.filter(r => r.status === 'Selected').length;

    const role = getUserRole();
    $('pName').value = profile.display_name || user.user_metadata?.display_name || '';
    $('pLinkedin').value = profile.linkedin_url || '';
    $('pPhone').value = profile.phone || '';
    $('pEmail').value = user.email || '';
    $('pRoleDisplay').value = role === 'recruiter' ? 'Recruiter' : 'Job Seeker';
    const resumeName = user.user_metadata?.resume_name || '';
    $('resumeStatus').textContent = resumeName ? `Uploaded resume: ${resumeName}` : 'No resume uploaded yet.';
    $('removeResumeBtn').classList.toggle('hidden', !resumeName);
  }

  if (version !== refreshVersion) return;

  const role = getUserRole();
  const isSeeker = !!user && role === 'job_seeker';
  const isRecruiter = !!user && role === 'recruiter';

  $('navSeekerDash').classList.toggle('hidden', !isSeeker);
  $('navSaved').classList.toggle('hidden', !isSeeker);
  $('navApplications').classList.toggle('hidden', !isSeeker);
  $('navDrafts').classList.toggle('hidden', !user);
  $('navRecruiter').classList.toggle('hidden', !isRecruiter);

  $('roleBadge').classList.toggle('hidden', !user);
  $('roleBadge').textContent = isRecruiter ? 'Recruiter' : 'Job Seeker';

  $('profileBtn').classList.toggle('hidden', !user);
  $('logoutBtn').classList.toggle('hidden', !user);
  $('loginBtn').classList.toggle('hidden', !!user);

  document.querySelectorAll('.stat.seeker-only').forEach(el => el.classList.toggle('hidden', !isSeeker));

  renderPrivate();
  renderJobs();
  showView();
  if (selectedJob && !$('modal').classList.contains('hidden')) {
    updateModalButtons();
    generateDraft();
  }
}

function renderPrivate() {
  // Saved Jobs
  $('savedList').innerHTML = saved.map(s => (
    s.jobs && !s.jobs.archived
      ? jobCard(toJob(s.jobs))
      : `<article class="card"><h3>Listing no longer available</h3><p class="meta">This job was archived by its recruiter.</p><button class="btn btn-light" type="button" data-save="${s.job_id}">Remove bookmark</button></article>`
  )).join('');

  // Recent Activity (Job Seeker Dashboard)
  const recent = [...applications].slice(0, 5);
  $('recentActivityList').innerHTML = recent.map(a => `
    <div class="activity-item">
      <div>
        <strong>${esc(a.jobs?.title || 'Job Listing')}</strong>
        <div class="meta">${esc(a.jobs?.company || 'Company')} · Updated ${formatDate(a.updated_at || a.created_at)}</div>
      </div>
      <span class="status-pill status-${esc(a.status)}">${esc(a.status)}</span>
    </div>
  `).join('');
  $('noRecentActivity').classList.toggle('hidden', recent.length > 0);

  // Applications with filter & timeline
  const appFilter = $('appStatusFilter').value;
  const filteredApps = appFilter === 'all' ? applications : applications.filter(a => a.status === appFilter);
  $('applicationList').innerHTML = filteredApps.map(a => `
    <article class="card">
      <div class="card-heading">
        <span class="status-pill status-${esc(a.status)}">${esc(a.status)}</span>
        ${a.jobs?.is_demo ? '<span class="demo-badge">Sample · Demo</span>' : ''}
      </div>
      <h3>${esc(a.jobs?.title || 'Listing no longer available')}</h3>
      <div class="meta">🏢 ${esc(a.jobs?.company || 'Unknown')} · Applied ${formatDate(a.created_at)}</div>
      ${renderTimeline(a.status)}
      <label for="status-${a.id}">Update status</label>
      <select id="status-${a.id}" data-status="${a.id}">
        ${statuses.map(status => `<option value="${status}" ${status === a.status ? 'selected' : ''}>${status}</option>`).join('')}
      </select>
      <div class="actions">
        ${a.jobs && !a.jobs.archived ? `<button class="btn" type="button" data-details="${a.job_id}">View Details</button>` : ''}
        <button class="btn btn-danger" type="button" data-delete-application="${a.id}">Remove</button>
      </div>
    </article>
  `).join('');

  // Recruiter owned jobs
  $('ownedList').innerHTML = owned.map(j => jobCard(j, true)).join('');

  // Populate applicant job filter dropdown
  const prevJobFilter = $('applicantJobFilter').value;
  $('applicantJobFilter').innerHTML = `<option value="all">All posted jobs</option>` +
    owned.map(j => `<option value="${j.id}">${esc(j.title)} (${esc(j.company)})</option>`).join('');
  if (owned.some(j => String(j.id) === prevJobFilter)) $('applicantJobFilter').value = prevJobFilter;

  renderApplicants();

  // Drafts
  $('draftList').innerHTML = drafts.map(d => `
    <article class="card draft">
      <h3>${esc(d.subject)}</h3>
      <div class="meta">Saved ${formatDate(d.created_at)}</div>
      <pre>${esc(d.body)}</pre>
      <div class="actions">
        <button class="btn btn-danger" type="button" data-delete-draft="${d.id}">Delete</button>
      </div>
    </article>
  `).join('');

  $('noSaved').classList.toggle('hidden', saved.length > 0);
  $('noApplications').classList.toggle('hidden', filteredApps.length > 0);
  $('noOwned').classList.toggle('hidden', owned.length > 0);
  $('noDrafts').classList.toggle('hidden', drafts.length > 0);
}

function renderApplicants() {
  const jobFilter = $('applicantJobFilter').value;
  const statusFilter = $('applicantStatusFilter').value;
  const filtered = recruiterApplicants.filter(a =>
    (jobFilter === 'all' || String(a.job_id) === jobFilter) &&
    (statusFilter === 'all' || a.status === statusFilter)
  );

  $('applicantList').innerHTML = filtered.map(a => {
    const job = owned.find(j => j.id === a.job_id);
    const cand = applicantProfiles.get(a.user_id);
    const name = cand?.display_name || `Candidate (${a.user_id.slice(0, 8)})`;
    const linkedin = cand?.linkedin_url && /^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9_%/-]+$/.test(cand.linkedin_url) ? cand.linkedin_url : '';

    return `
      <div class="applicant-row">
        <div class="applicant-info">
          <strong>${esc(name)}</strong>
          <div class="meta">
            Applied for <strong>${esc(job?.title || 'Job #' + a.job_id)}</strong> · ${formatDate(a.created_at)}
            ${cand?.phone ? ` · 📞 ${esc(cand.phone)}` : ''}
            ${linkedin ? ` · <a href="${esc(linkedin)}" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>` : ''}
          </div>
        </div>
        <div class="applicant-controls">
          <span class="status-pill status-${esc(a.status)}">${esc(a.status)}</span>
          <select data-recruiter-status="${a.id}" aria-label="Update status for ${esc(name)}">
            ${statuses.map(st => `<option value="${st}" ${st === a.status ? 'selected' : ''}>${st}</option>`).join('')}
          </select>
        </div>
      </div>
    `;
  }).join('');

  $('noApplicants').classList.toggle('hidden', filtered.length > 0);
}

$('appStatusFilter').addEventListener('change', renderPrivate);
$('applicantJobFilter').addEventListener('change', renderApplicants);
$('applicantStatusFilter').addEventListener('change', renderApplicants);

// Navigation & Role-based View Routing
function showView() {
  const hash = location.hash.slice(1);
  const role = getUserRole();
  const privateViews = ['seekerDashboard', 'saved', 'applications', 'recruiter', 'drafts', 'profile'];
  let target = hash;

  if (currentUser) {
    if (role === 'recruiter' && ['seekerDashboard', 'saved', 'applications'].includes(target)) {
      target = 'recruiter';
      location.hash = '#recruiter';
      return;
    }
    if (role === 'job_seeker' && target === 'recruiter') {
      target = 'seekerDashboard';
      location.hash = '#seekerDashboard';
      return;
    }
  }

  const isPrivateView = privateViews.includes(target);
  ['dashboard', 'search', 'jobs'].forEach(id => $(id).classList.toggle('hidden', !!currentUser && isPrivateView));
  ['seekerDashboard', 'saved', 'applications', 'recruiter', 'drafts', 'profilePage'].forEach(id => {
    const mapped = target === 'profile' ? 'profilePage' : target;
    $(id).classList.toggle('hidden', !currentUser || id !== mapped);
  });

  if (isPrivateView && !currentUser) {
    ['dashboard', 'search', 'jobs'].forEach(id => $(id).classList.remove('hidden'));
  }

  document.querySelectorAll('.nav-links a[data-nav]').forEach(a => {
    a.classList.toggle('active', a.dataset.nav === (target || 'dashboard'));
  });
}

window.addEventListener('hashchange', showView);

// Mobile menu toggle
$('menuToggle').addEventListener('click', () => {
  const open = $('navLinks').classList.toggle('open');
  $('menuToggle').setAttribute('aria-expanded', String(open));
});
$('navLinks').addEventListener('click', e => {
  if (e.target.closest('a, button')) {
    $('navLinks').classList.remove('open');
    $('menuToggle').setAttribute('aria-expanded', 'false');
  }
});

// Profile update
$('profileBtn').addEventListener('click', () => { location.hash = '#profile'; });
$('profileForm').addEventListener('submit', e => {
  e.preventDefault();
  action(e.submitter, async () => {
    if (!requireLogin()) return;
    const row = validate(schema.profile, {
      display_name: $('pName').value,
      linkedin_url: nullable('pLinkedin'),
      phone: nullable('pPhone')
    });
    check(await db.from('profiles').upsert({ id: currentUser.id, ...row, updated_at: new Date().toISOString() }));
    profile = { ...profile, ...row };
    $('profileMsg').textContent = 'Profile saved successfully.';
    message('Profile updated.');
  }, 'profileMsg');
});

// Recruiter Job Post / Edit
const jobFields = {
  title: 'jTitle', company: 'jCompany', location: 'jLocation', country: 'jCountry',
  job_type: 'jType', description: 'jDescription', recruiter_name: 'jRecruiter',
  recruiter_company: 'jRecruiterCompany', recruiter_email: 'jEmail',
  recruiter_phone: 'jPhone', recruiter_linkedin: 'jLinkedin',
  experience_years: 'jExperience', salary_min: 'jSalaryMin', salary_max: 'jSalaryMax'
};

function openJobForm(id = null) {
  if (!requireLogin('recruiter')) return;
  if (getUserRole() !== 'recruiter') {
    message('Only Recruiter accounts can post or manage job listings.');
    return;
  }
  const job = id == null ? null : owned.find(j => j.id === id);
  if (id != null && !job) {
    message('You can only edit your own job listings.');
    return;
  }
  editingId = id;
  $('jobForm').reset();
  $('jobFormTitle').textContent = job ? 'Edit Job Listing' : 'Post New Job';
  $('jobFormMsg').textContent = '';

  if (job) {
    Object.entries(jobFields).forEach(([field, element]) => $(element).value = job[field] ?? '');
    $('jSkills').value = (job.skills || []).join(', ');
  } else {
    $('jRecruiter').value = profile?.display_name || currentUser.user_metadata?.display_name || '';
    $('jEmail').value = currentUser.email || '';
    $('jPhone').value = profile?.phone || '';
    $('jLinkedin').value = profile?.linkedin_url || '';
  }

  $('jobModal').classList.remove('hidden');
  $('jTitle').focus();
}

$('postJobBtn').addEventListener('click', () => openJobForm());

$('jobForm').addEventListener('submit', e => {
  e.preventDefault();
  action(e.submitter, async () => {
    if (!requireLogin('recruiter')) return;
    if (getUserRole() !== 'recruiter') throw new Error('Only Recruiter accounts can post jobs.');
    if (!$('jAuthorized').checked) throw new Error('Confirm you are authorized to share this listing.');

    const row = Object.fromEntries(Object.entries(jobFields).map(([field, id]) => [
      field,
      ['experience_years', 'salary_min', 'salary_max'].includes(field)
        ? number(id)
        : ['recruiter_phone', 'recruiter_linkedin'].includes(field)
          ? nullable(id)
          : $(id).value.trim()
    ]));
    row.skills = $('jSkills').value.split(',').map(s => s.trim()).filter(Boolean);

    const data = validate(schema.job, row);
    const response = editingId == null
      ? await db.from('jobs').insert({ ...data, owner_id: currentUser.id })
      : await db.from('jobs').update(data).eq('id', editingId).eq('owner_id', currentUser.id).select('id');

    check(response);
    if (editingId != null && !response.data?.length) throw new Error('Listing could not be updated or you do not own it.');
    $('jobModal').classList.add('hidden');
    await Promise.all([loadJobs(), refreshPrivate()]);
    message(editingId == null ? 'Job listing published.' : 'Job listing updated.');
  }, 'jobFormMsg');
});

// Delegated click actions
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;

  if (b.dataset.details) { openDetails(Number(b.dataset.details)); return; }
  if (b.dataset.edit) { openJobForm(Number(b.dataset.edit)); return; }
  if (b.dataset.close) { $(b.dataset.close).classList.add('hidden'); return; }
  if (b.dataset.filterApplicants) {
    $('applicantJobFilter').value = b.dataset.filterApplicants;
    renderApplicants();
    document.querySelector('.applicants-panel')?.scrollIntoView({ behavior: 'smooth' });
    return;
  }

  if (b.dataset.save) action(b, async () => {
    if (!requireLogin()) return;
    const jobId = Number(b.dataset.save);
    const existing = saved.find(s => s.job_id === jobId);
    check(existing
      ? await db.from('saved_jobs').delete().eq('id', existing.id).eq('user_id', currentUser.id)
      : await db.from('saved_jobs').insert({ user_id: currentUser.id, job_id: jobId })
    );
    await refreshPrivate();
    message(existing ? 'Removed from saved jobs.' : 'Job saved.');
  });

  if (b.dataset.track) action(b, async () => {
    if (!requireLogin()) return;
    await applyToJob(Number(b.dataset.track));
    await refreshPrivate();
    message('Application submitted and tracked as Applied.');
  });

  if (b.dataset.deleteJob) action(b, async () => {
    if (!requireLogin('recruiter') || !confirm('Delete this listing from public search?')) return;
    const result = await db.from('jobs').update({ archived: true }).eq('id', Number(b.dataset.deleteJob)).eq('owner_id', currentUser.id).select('id');
    check(result);
    if (!result.data?.length) throw new Error('Listing could not be deleted or you do not own it.');
    await Promise.all([loadJobs(), refreshPrivate()]);
    message('Job listing deleted.');
  });

  if (b.dataset.deleteApplication || b.dataset.deleteDraft) action(b, async () => {
    if (!requireLogin() || !confirm('Remove this record?')) return;
    const table = b.dataset.deleteApplication ? 'applications' : 'saved_drafts';
    const id = b.dataset.deleteApplication || b.dataset.deleteDraft;
    check(await db.from(table).delete().eq('id', id).eq('user_id', currentUser.id));
    await refreshPrivate();
    message('Record removed.');
  });
});

// Job Seeker application status update
$('applicationList').addEventListener('change', e => {
  const select = e.target.closest('select[data-status]');
  if (!select) return;
  action(select, async () => {
    if (!currentUser) return;
    const status = validate(schema.status, select.value);
    check(await db.from('applications').update({ status, updated_at: new Date().toISOString() }).eq('id', select.dataset.status).eq('user_id', currentUser.id));
    await refreshPrivate();
    message(`Application status updated to ${status}.`);
  });
});

// Recruiter applicant status update
$('applicantList').addEventListener('change', e => {
  const select = e.target.closest('select[data-recruiter-status]');
  if (!select) return;
  action(select, async () => {
    if (!currentUser || getUserRole() !== 'recruiter') return;
    const status = validate(schema.status, select.value);
    const res = await db.from('applications')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', select.dataset.recruiterStatus)
      .select('id');
    check(res);
    if (!res.data?.length) throw new Error('Could not update applicant status. Ensure DATABASE_MIGRATION_0002.sql is applied.');
    await refreshPrivate();
    message(`Applicant status updated to ${status}.`);
  });
});

// Modal closing & keyboard accessibility
$('closeModal').addEventListener('click', () => $('modal').classList.add('hidden'));
['modal', 'authModal', 'jobModal'].forEach(id => $(id).addEventListener('click', e => {
  if (e.target === $(id)) $(id).classList.add('hidden');
}));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') ['modal', 'authModal', 'jobModal'].forEach(id => $(id).classList.add('hidden'));
  if (e.key === 'Tab') {
    const dialog = [...document.querySelectorAll('.modal:not(.hidden)')].at(-1);
    if (!dialog) return;
    const controls = [...dialog.querySelectorAll('button:not(:disabled), input:not([type=hidden]), textarea, select, a[href]')].filter(el => el.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (e.shiftKey && document.activeElement === first && last) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last && first) { e.preventDefault(); first.focus(); }
  }
});


// Resend verification email
$('resendVerifyBtn').addEventListener('click', e => action(e.currentTarget, async () => {
  const email = $('authEmail').value.trim();
  if (!email) throw new Error('Enter your email address first.');
  check(await db.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: window.location.origin }
  }));
  $('authMsg').textContent = 'Verification email resent. Please check your inbox.';
}, 'authMsg'));

// Resume upload & removal
$('uploadResumeBtn').addEventListener('click', e => action(e.currentTarget, async () => {
  if (!requireLogin()) return;
  const file = $('pResumeFile').files?.[0];
  const fileError = validateResumeFile(file);
  if (fileError) throw new Error(fileError);

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${currentUser.id}/${Date.now()}_${safeName}`;
  const uploadRes = await db.storage.from('resumes').upload(path, file, { upsert: true });
  if (uploadRes.error) {
    throw new Error('Resume storage bucket not configured yet. Run DATABASE_MIGRATION_0002.sql in Supabase SQL Editor.');
  }
  check(await db.auth.updateUser({ data: { resume_path: path, resume_name: file.name } }));
  $('pResumeFile').value = '';
  $('resumeStatus').textContent = `Uploaded resume: ${file.name}`;
  $('removeResumeBtn').classList.remove('hidden');
  message('Resume uploaded and saved to your profile.');
}, 'profileMsg'));

$('removeResumeBtn').addEventListener('click', e => action(e.currentTarget, async () => {
  if (!requireLogin()) return;
  const path = currentUser.user_metadata?.resume_path;
  if (path) await db.storage.from('resumes').remove([path]);
  check(await db.auth.updateUser({ data: { resume_path: null, resume_name: null } }));
  $('resumeStatus').textContent = 'No resume uploaded yet.';
  $('removeResumeBtn').classList.add('hidden');
  message('Resume removed from your profile.');
}, 'profileMsg'));

showView();
loadJobs();
