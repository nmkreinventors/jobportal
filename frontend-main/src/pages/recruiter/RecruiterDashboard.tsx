import { useEffect, useState, useCallback, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  Plus, Pencil, Trash2, Archive, RefreshCw, Users, Share2, X,
  ChevronDown, ChevronUp, Calendar, Star, FileText, MessageSquare,
  CheckCircle, RotateCcw, ClipboardList, Brain, ChevronLeft, ChevronRight,
} from 'lucide-react';
import {
  getJobDashboard, getJobById, createJob, updateJob, archiveJob, unarchiveJob,
  permanentDeleteJob, uploadJobDescriptionFile, shareJob,
} from '../../api/jobs';
import { getJobApplicants, updateApplicationStatus, assignRecruiter, saveRecruiterNotes, scoreCandidate, AiScoreResult } from '../../api/applications';
import {
  getInterviewers, addInterviewer, getAllRecruiters, scheduleInterview, addInterviewSlots,
  cancelInterviewRound, updateInterview, saveInterviewFeedback, completeInterview,
  getApplicationResume, getCandidateForRecruiter, generateEmailProxy, generateInterviewQuestions,
} from '../../api/recruiter';
import { Job, Application, ApplicationStatus, Interviewer, Recruiter, EmploymentType, InterviewRound } from '../../types';
import Layout from '../../components/layout/Layout';
import Card, { CardHeader } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input, { TextArea, Select } from '../../components/ui/Input';
import { PageSpinner } from '../../components/ui/Spinner';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import StatusBadge from '../../components/shared/StatusBadge';
import Modal from '../../components/ui/Modal';

const STATUSES: ApplicationStatus[] = ['applied', 'shortlisted', 'interview', 'offered', 'rejected'];
const EMP_TYPES: EmploymentType[] = ['Full-time', 'Part-time', 'Contract', 'Internship'];

// Short human-readable job ID from the UUID
function jobShortId(id: string) {
  return 'NMK-' + (id ?? '').replace(/-/g, '').toUpperCase().slice(0, 6);
}

// ── Initial job form state ────────────────────────────────────────────────────
const emptyJob = {
  title: '', location: '', employment_type: 'Full-time' as EmploymentType,
  min_experience: 0, max_experience: 0, salary_min: 0, salary_max: 0,
  skills: '', description: '',
};

export default function RecruiterDashboard() {
  const [ownedJobs, setOwnedJobs] = useState<Job[]>([]);
  const [sharedJobs, setSharedJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'jobs' | 'candidates'>('jobs');
  const [jobFilter, setJobFilter] = useState<'All' | 'Active' | 'Archived' | 'My Jobs' | 'Shared'>('All');
  // Job search filters
  const [searchKeyword, setSearchKeyword] = useState('');
  const [searchLocation, setSearchLocation] = useState('');
  const [searchMinExp, setSearchMinExp] = useState('');

  // Modals / panels
  const [showPostForm, setShowPostForm] = useState(false);
  const [editJob, setEditJob] = useState<Job | null>(null);
  const [expandedApplicants, setExpandedApplicants] = useState<string | null>(null);
  const [shareJobId, setShareJobId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Post job form
  const [jobForm, setJobForm] = useState(emptyJob);
  const [jdType, setJdType] = useState<'text' | 'file'>('text');
  const [jdFile, setJdFile] = useState<File | null>(null);
  const [posting, setPosting] = useState(false);

  // Applicant panel
  const [applicants, setApplicants] = useState<Application[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);

  // Interviewers
  const [interviewers, setInterviewers] = useState<Interviewer[]>([]);
  const [recruiters, setRecruiters] = useState<Recruiter[]>([]);
  const [newIvName, setNewIvName] = useState('');
  const [newIvEmail, setNewIvEmail] = useState('');

  // Share panel
  const [shareRecruiters, setShareRecruiters] = useState<string[]>([]);

  // Candidate management (Tab 2)
  const [selectedMgmtJobId, setSelectedMgmtJobId] = useState('');
  const [mgmtApplicants, setMgmtApplicants] = useState<Application[]>([]);
  const [mgmtLoading, setMgmtLoading] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [scoringAll, setScoringAll] = useState(false);
  const [scoreAllProgress, setScoreAllProgress] = useState({ done: 0, total: 0 });
  const [scoreRange, setScoreRange] = useState<[number, number]>([0, 100]);
  const [scoreFilterActive, setScoreFilterActive] = useState(false);
  // Full AiScoreResult keyed by application_id — passed down to cards so debug fields survive
  const [scoreResults, setScoreResults] = useState<Record<string, AiScoreResult>>({});

  function showAlert(type: 'success' | 'error', msg: string) {
    setAlert({ type, msg });
    setTimeout(() => setAlert(null), 5000);
  }

  const loadDashboard = useCallback(async () => {
    try {
      const data = await getJobDashboard();
      const owned: Job[] = Array.isArray(data.owned_jobs) ? data.owned_jobs : [];
      const others: Job[] = Array.isArray(data.other_company_jobs) ? data.other_company_jobs : [];
      const shared: Job[] = Array.isArray(data.shared_jobs) ? data.shared_jobs : [];
      setOwnedJobs(owned);
      setSharedJobs([...others, ...shared]);
    } catch { showAlert('error', 'Failed to load dashboard'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    loadDashboard();
    getInterviewers().then(setInterviewers).catch(() => {});
    getAllRecruiters().then(setRecruiters).catch((err) => {
      console.error('getAllRecruiters failed:', err?.response?.status, err?.response?.data);
      showAlert('error', 'Could not load recruiters list');
    });
  }, [loadDashboard]);

  // ── Post / Edit Job ────────────────────────────────────────────────────────
  async function handlePostJob(e: React.FormEvent) {
    e.preventDefault();
    const skillList = jobForm.skills.split(',').map((s) => s.trim()).filter(Boolean);
    if (!jobForm.title) { showAlert('error', 'Job title is required'); return; }
    if (!skillList.length) { showAlert('error', 'At least one skill is required'); return; }
    if (jdType === 'text' && !jobForm.description) { showAlert('error', 'Job description is required'); return; }
    if (jdType === 'file' && !jdFile) { showAlert('error', 'Please upload a JD file'); return; }

    setPosting(true);
    try {
      const payload = {
        title: jobForm.title, location: jobForm.location,
        employment_type: jobForm.employment_type,
        min_experience: jobForm.min_experience, max_experience: jobForm.max_experience,
        salary_min: jobForm.salary_min, salary_max: jobForm.salary_max,
        skills: skillList,
        description: jdType === 'text' ? jobForm.description : null,
        description_file_key: null,
      };

      const created = await createJob(payload);
      if (jdType === 'file' && jdFile) {
        await uploadJobDescriptionFile(created.id, jdFile);
      }
      showAlert('success', 'Job posted successfully');
      setShowPostForm(false);
      setJobForm(emptyJob);
      setJdFile(null);
      loadDashboard();
    } catch { showAlert('error', 'Failed to post job'); }
    finally { setPosting(false); }
  }

  async function handleUpdateJob(e: React.FormEvent) {
    e.preventDefault();
    if (!editJob) return;
    setPosting(true);
    try {
      const skillList = jobForm.skills.split(',').map((s) => s.trim()).filter(Boolean);
      await updateJob(editJob.id, {
        title: jobForm.title, location: jobForm.location,
        employment_type: jobForm.employment_type,
        min_experience: jobForm.min_experience, max_experience: jobForm.max_experience,
        salary_min: jobForm.salary_min, salary_max: jobForm.salary_max,
        skills: skillList,
        description: jobForm.description,
      });
      showAlert('success', 'Job updated');
      setEditJob(null);
      loadDashboard();
    } catch { showAlert('error', 'Failed to update job'); }
    finally { setPosting(false); }
  }

  async function startEdit(job: Job) {
    // Fetch full job details — dashboard response only includes summary fields.
    let fullJob = job;
    try {
      fullJob = await getJobById(job.id);
    } catch { /* fall back to dashboard data */ }
    setJobForm({
      title: fullJob.title, location: fullJob.location ?? '',
      employment_type: fullJob.employment_type,
      min_experience: fullJob.min_experience, max_experience: fullJob.max_experience,
      salary_min: fullJob.salary_min, salary_max: fullJob.salary_max,
      skills: (fullJob.skills ?? []).join(', '),
      description: fullJob.description ?? '',
    });
    setEditJob(fullJob);
  }

  // ── Applicants ─────────────────────────────────────────────────────────────
  async function loadApplicants(jobId: string) {
    if (expandedApplicants === jobId) { setExpandedApplicants(null); return; }
    setExpandedApplicants(jobId);
    setAppsLoading(true);
    try {
      const { applicants: data } = await getJobApplicants(jobId);
      setApplicants(data);
    } catch { showAlert('error', 'Failed to load applicants'); }
    finally { setAppsLoading(false); }
  }

  async function handleStatusUpdate(appId: string, status: ApplicationStatus) {
    try {
      await updateApplicationStatus(appId, status);
      setApplicants((prev) => prev.map((a) => a.application_id === appId ? { ...a, status } : a));
      showAlert('success', 'Status updated');
    } catch { showAlert('error', 'Failed to update status'); }
  }

  async function handleMgmtStatusUpdate(appId: string, status: ApplicationStatus) {
    try {
      await updateApplicationStatus(appId, status);
      setMgmtApplicants((prev) => prev.map((a) => a.application_id === appId ? { ...a, status } : a));
      showAlert('success', 'Status updated');
    } catch { showAlert('error', 'Failed to update status'); }
  }

  async function handleScoreAll(refresh = false) {
    const toScore = refresh ? mgmtApplicants : mgmtApplicants.filter((a) => a.ai_score == null);
    if (toScore.length === 0) return;
    setScoringAll(true);
    setScoreAllProgress({ done: 0, total: toScore.length });
    for (const app of toScore) {
      try {
        const result = await scoreCandidate(app.application_id, refresh);
        setMgmtApplicants((prev) =>
          prev.map((a) =>
            a.application_id === app.application_id
              ? { ...a, ai_score: result.match_score, ai_strengths: result.strengths as string[], ai_gaps: result.gaps as string[], ai_overall_assessment: result.overall_assessment }
              : a
          )
        );
        // Store full result (incl. debug fields) so cards can display Profile Used / Resume correctly
        setScoreResults((prev) => ({ ...prev, [app.application_id]: result }));
      } catch { /* skip failed candidates */ }
      setScoreAllProgress((prev) => ({ ...prev, done: prev.done + 1 }));
    }
    setScoringAll(false);
  }

  // ── Share job ──────────────────────────────────────────────────────────────
  async function handleShareJob(jobId: string) {
    if (!shareRecruiters.length) { showAlert('error', 'Select at least one recruiter'); return; }
    try {
      await shareJob(jobId, shareRecruiters);
      showAlert('success', 'Job shared successfully');
      setShareJobId(null);
      setShareRecruiters([]);
    } catch { showAlert('error', 'Failed to share job'); }
  }

  // ── Archive / Delete ───────────────────────────────────────────────────────
  async function handleArchive(jobId: string) {
    try { await archiveJob(jobId); loadDashboard(); showAlert('success', 'Job archived'); }
    catch { showAlert('error', 'Failed to archive job'); }
  }

  async function handleUnarchive(jobId: string) {
    try { await unarchiveJob(jobId); loadDashboard(); showAlert('success', 'Job unarchived'); }
    catch { showAlert('error', 'Failed to unarchive job'); }
  }

  async function handleDelete(jobId: string) {
    try {
      await permanentDeleteJob(jobId);
      showAlert('success', 'Job deleted');
      setConfirmDeleteId(null);
      loadDashboard();
    } catch { showAlert('error', 'Failed to delete job'); }
  }

  // ── Add interviewer ────────────────────────────────────────────────────────
  async function handleAddInterviewer() {
    if (!newIvName || !newIvEmail) { showAlert('error', 'Name and email are required'); return; }
    try {
      const iv = await addInterviewer({ name: newIvName, email: newIvEmail });
      setInterviewers([...interviewers, iv]);
      setNewIvName(''); setNewIvEmail('');
      showAlert('success', 'Interviewer added');
    } catch { showAlert('error', 'Failed to add interviewer'); }
  }

  // ── Candidate management tab ───────────────────────────────────────────────
  const allJobs = [...ownedJobs, ...sharedJobs];

  useEffect(() => {
    if (activeTab !== 'candidates' || !selectedMgmtJobId) return;
    setMgmtLoading(true);
    getJobApplicants(selectedMgmtJobId)
      .then(({ applicants: data }) => setMgmtApplicants(data))
      .catch(() => showAlert('error', 'Failed to load applicants'))
      .finally(() => setMgmtLoading(false));
  }, [selectedMgmtJobId, activeTab]);

  useEffect(() => {
    if (activeTab === 'candidates' && allJobs.length && !selectedMgmtJobId) {
      setSelectedMgmtJobId(allJobs[0]?.id ?? '');
    }
  }, [activeTab, allJobs.length]);

  function filterJobs(jobs: Job[]) {
    return jobs.filter((j) => {
      if (jobFilter === 'Active' && !j.is_active) return false;
      if (jobFilter === 'Archived' && j.is_active) return false;
      if (searchKeyword.trim()) {
        const q = searchKeyword.trim().toLowerCase();
        const id = jobShortId(j.id ?? '').toLowerCase();
        const matches =
          id.includes(q) ||
          (j.title ?? '').toLowerCase().includes(q) ||
          (j.location ?? '').toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (searchLocation.trim()) {
        if (!(j.location ?? '').toLowerCase().includes(searchLocation.trim().toLowerCase())) return false;
      }
      if (searchMinExp !== '') {
        if ((j.min_experience ?? 0) < +searchMinExp) return false;
      }
      return true;
    });
  }

  if (loading) return <Layout><PageSpinner /></Layout>;

  // ── Job form (shared between post & edit) ──────────────────────────────────
  const JobFormFields = (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-4">
        <Input label="Job Title *" value={jobForm.title} onChange={(e) => setJobForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. Backend Engineer" />
        <Input label="Location" value={jobForm.location} onChange={(e) => setJobForm((f) => ({ ...f, location: e.target.value }))} placeholder="Bangalore / Remote" />
        <Select label="Employment Type" value={jobForm.employment_type} onChange={(e) => setJobForm((f) => ({ ...f, employment_type: e.target.value as EmploymentType }))} options={EMP_TYPES.map((t) => ({ value: t, label: t }))} />
        <Input label="Min Experience (yrs)" type="number" value={jobForm.min_experience} onChange={(e) => setJobForm((f) => ({ ...f, min_experience: +e.target.value }))} min={0} />
        <Input label="Max Experience (yrs)" type="number" value={jobForm.max_experience} onChange={(e) => setJobForm((f) => ({ ...f, max_experience: +e.target.value }))} min={0} />
        <Input label="Salary Min (₹ LPA)" type="number" value={jobForm.salary_min} onChange={(e) => setJobForm((f) => ({ ...f, salary_min: +e.target.value }))} min={0} />
        <Input label="Salary Max (₹ LPA)" type="number" value={jobForm.salary_max} onChange={(e) => setJobForm((f) => ({ ...f, salary_max: +e.target.value }))} min={0} />
        <Input label="Skills * (comma separated)" value={jobForm.skills} onChange={(e) => setJobForm((f) => ({ ...f, skills: e.target.value }))} placeholder="Python, FastAPI, PostgreSQL" className="sm:col-span-2" />
      </div>

      {!editJob && (
        <div className="flex gap-3">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="radio" checked={jdType === 'text'} onChange={() => setJdType('text')} />
            Text Editor
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="radio" checked={jdType === 'file'} onChange={() => setJdType('file')} />
            Upload PDF / Word
          </label>
        </div>
      )}

      {(editJob || jdType === 'text') && (
        <TextArea label="Job Description *" value={jobForm.description} onChange={(e) => setJobForm((f) => ({ ...f, description: e.target.value }))} rows={5} placeholder="Responsibilities, requirements, benefits..." />
      )}

      {!editJob && jdType === 'file' && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Upload JD (PDF/DOC/DOCX) *</label>
          <input type="file" accept=".pdf,.doc,.docx" onChange={(e) => setJdFile(e.target.files?.[0] ?? null)} className="block w-full text-sm text-gray-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-brand-50 file:text-brand-700 hover:file:bg-brand-100" />
        </div>
      )}
    </div>
  );

  return (
    <Layout>
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Recruiter Dashboard</h1>
            <p className="text-gray-500 mt-1">Post jobs, manage candidates, and track hiring</p>
          </div>
          <Button onClick={() => { setShowPostForm(true); setJobForm(emptyJob); }}>
            <Plus size={16} />Post New Job
          </Button>
        </div>

        {alert && <Alert type={alert.type}>{alert.msg}</Alert>}

        {/* Tabs */}
        <div className="flex gap-1 bg-gray-100 p-1 rounded-xl w-fit">
          {(['jobs', 'candidates'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={['px-4 py-2 rounded-lg text-sm font-medium transition', activeTab === tab ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'].join(' ')}
            >
              {tab === 'jobs' ? 'Job Management' : 'Candidate Management'}
            </button>
          ))}
        </div>

        {/* ── TAB 1: Jobs ── */}
        {activeTab === 'jobs' && (
          <div className="space-y-4">
            {/* Search */}
            <div className="grid sm:grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Search by ID, title, location…"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              <input
                type="text"
                placeholder="Filter by location"
                value={searchLocation}
                onChange={(e) => setSearchLocation(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              <input
                type="number"
                placeholder="Min experience (yrs)"
                value={searchMinExp}
                onChange={(e) => setSearchMinExp(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                min={0}
              />
            </div>

            {/* Filter pills */}
            <div className="flex flex-wrap gap-2">
              {(['All', 'My Jobs', 'Shared', 'Active', 'Archived'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setJobFilter(f)}
                  className={['px-3 py-1 rounded-full text-xs font-medium transition', jobFilter === f ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'].join(' ')}
                >
                  {f}
                </button>
              ))}
            </div>

            {/* My Jobs section */}
            {jobFilter !== 'Shared' && (
              <>
                {jobFilter === 'My Jobs' && ownedJobs.length === 0 && (
                  <Alert type="info">You haven't posted any jobs yet. Click "Post New Job" to get started.</Alert>
                )}
                {filterJobs(ownedJobs).map((job) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    onEdit={() => startEdit(job)}
                    onArchive={() => handleArchive(job.id)}
                    onUnarchive={() => handleUnarchive(job.id)}
                    onDelete={() => setConfirmDeleteId(job.id)}
                    onShare={() => setShareJobId(job.id)}
                    onViewApplicants={() => loadApplicants(job.id)}
                    expandedApplicants={expandedApplicants === job.id}
                    applicants={applicants}
                    appsLoading={appsLoading}
                    onStatusUpdate={handleStatusUpdate}
                  />
                ))}
              </>
            )}

            {/* Shared jobs section */}
            {jobFilter !== 'My Jobs' && sharedJobs.length > 0 && (
              <>
                {jobFilter !== 'Shared' && <h3 className="font-semibold text-gray-700 mt-2">Shared with me</h3>}
                {filterJobs(sharedJobs).map((job) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    shared
                    onViewApplicants={() => loadApplicants(job.id)}
                    expandedApplicants={expandedApplicants === job.id}
                    applicants={applicants}
                    appsLoading={appsLoading}
                    onStatusUpdate={handleStatusUpdate}
                  />
                ))}
              </>
            )}

            {/* Empty state for Shared filter when no shared jobs */}
            {jobFilter === 'Shared' && sharedJobs.length === 0 && (
              <Alert type="info">No jobs have been shared with you yet.</Alert>
            )}

            {/* Empty state for All/Active/Archived when nothing matches */}
            {['All', 'Active', 'Archived'].includes(jobFilter) &&
              ownedJobs.length === 0 && sharedJobs.length === 0 && (
                <Alert type="info">No jobs found.</Alert>
              )}
          </div>
        )}

        {/* ── TAB 2: Candidate Management ── */}
        {activeTab === 'candidates' && (
          <div className="space-y-5">
            {/* Add interviewer */}
            <Card>
              <CardHeader title="Manage Interviewers" />
              <div className="flex gap-3">
                <Input placeholder="Interviewer name" value={newIvName} onChange={(e) => setNewIvName(e.target.value)} />
                <Input placeholder="Email" value={newIvEmail} onChange={(e) => setNewIvEmail(e.target.value)} />
                <Button onClick={handleAddInterviewer} className="shrink-0"><Plus size={14} />Add</Button>
              </div>
              {interviewers.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {interviewers.map((iv) => (
                    <Badge key={iv.id} variant="blue">{iv.name}</Badge>
                  ))}
                </div>
              )}
            </Card>

            {allJobs.length === 0 ? (
              <Alert type="info">No jobs available.</Alert>
            ) : (
              <>
                {/* Job selector + Score All */}
                <div className="flex items-end gap-3">
                  <div className="flex-1">
                    <Select
                      label="Select Job"
                      value={selectedMgmtJobId}
                      onChange={(e) => setSelectedMgmtJobId(e.target.value)}
                      options={allJobs.map((j) => ({ value: j.id, label: `${jobShortId(j.id)}: ${j.title} (${j.is_active ? 'Active' : 'Archived'})` }))}
                    />
                  </div>
                  {selectedMgmtJobId && mgmtApplicants.length > 0 && (
                    <div className="flex gap-2 shrink-0">
                      <Button
                        variant="secondary"
                        loading={scoringAll}
                        onClick={() => handleScoreAll(false)}
                        className="shrink-0"
                      >
                        <Star size={14} />
                        {scoringAll
                          ? `Scoring… ${scoreAllProgress.done}/${scoreAllProgress.total}`
                          : `Score All${mgmtApplicants.filter((a) => a.ai_score == null).length > 0 ? ` (${mgmtApplicants.filter((a) => a.ai_score == null).length} unscored)` : ' ✓'}`}
                      </Button>
                      {mgmtApplicants.some((a) => a.ai_score != null) && (
                        <Button
                          variant="ghost"
                          loading={scoringAll}
                          onClick={() => handleScoreAll(true)}
                          className="shrink-0"
                          title="Force rescore all candidates, even those already scored"
                        >
                          <RotateCcw size={14} />
                          Rescore All
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {mgmtLoading && <PageSpinner />}

                {!mgmtLoading && mgmtApplicants.length === 0 && (
                  <Alert type="info">No candidates have applied for this job yet.</Alert>
                )}

                {!mgmtLoading && mgmtApplicants.length > 0 && (
                  <input
                    type="text"
                    placeholder="Search by candidate name or email…"
                    value={candidateSearch}
                    onChange={(e) => setCandidateSearch(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                )}

                {/* Score range filter — shown when at least one candidate has a score */}
                {!mgmtLoading && mgmtApplicants.some((a) => a.ai_score != null) && (
                  <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-gray-700 flex items-center gap-1.5">
                        <Star size={13} className="text-yellow-500" />
                        Filter by Score
                      </p>
                      <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={scoreFilterActive}
                          onChange={(e) => setScoreFilterActive(e.target.checked)}
                          className="rounded border-gray-300"
                        />
                        Apply
                      </label>
                    </div>
                    {/* Two-slider range — min and max independently draggable */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-gray-500 w-6">Min</span>
                        <input
                          type="range" min={0} max={100} step={1}
                          value={scoreRange[0]}
                          onChange={(e) => setScoreRange([Math.min(+e.target.value, scoreRange[1] - 5), scoreRange[1]])}
                          className="flex-1 accent-brand-600 cursor-pointer"
                        />
                        <span className="text-xs font-semibold text-brand-600 w-6 text-right">{scoreRange[0]}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-gray-500 w-6">Max</span>
                        <input
                          type="range" min={0} max={100} step={1}
                          value={scoreRange[1]}
                          onChange={(e) => setScoreRange([scoreRange[0], Math.max(+e.target.value, scoreRange[0] + 5)])}
                          className="flex-1 accent-brand-600 cursor-pointer"
                        />
                        <span className="text-xs font-semibold text-brand-600 w-6 text-right">{scoreRange[1]}</span>
                      </div>
                    </div>
                  </div>
                )}

                {mgmtApplicants
                  .filter((a) => {
                    if (candidateSearch.trim()) {
                      const q = candidateSearch.trim().toLowerCase();
                      const nameEmailMatch =
                        (a.candidate_name ?? '').toLowerCase().includes(q) ||
                        (a.candidate_email ?? '').toLowerCase().includes(q);
                      if (!nameEmailMatch) return false;
                    }
                    if (scoreFilterActive) {
                      if (a.ai_score == null) return false;
                      return a.ai_score >= scoreRange[0] && a.ai_score <= scoreRange[1];
                    }
                    return true;
                  })
                  .map((app) => (
                    <CandidateManagementCard
                      key={app.application_id}
                      app={app}
                      recruiters={recruiters}
                      interviewers={interviewers}
                      jobId={selectedMgmtJobId}
                      job={allJobs.find((j) => j.id === selectedMgmtJobId)}
                      onStatusUpdate={handleMgmtStatusUpdate}
                      showAlert={showAlert}
                      onAssigned={(appId) => setMgmtApplicants((prev) => prev.filter((a) => a.application_id !== appId))}
                      externalScore={scoreResults[app.application_id]}
                      onScoreResult={(appId, result) =>
                        setScoreResults((prev) => ({ ...prev, [appId]: result }))
                      }
                    />
                  ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* ── Post Job Modal ── */}
      <Modal open={showPostForm} onClose={() => setShowPostForm(false)} title="Post New Job" size="lg">
        <form onSubmit={handlePostJob} className="space-y-5">
          {JobFormFields}
          <div className="flex gap-3 pt-2">
            <Button type="submit" loading={posting}>Publish Job</Button>
            <Button type="button" variant="secondary" onClick={() => setShowPostForm(false)}>Cancel</Button>
          </div>
        </form>
      </Modal>

      {/* ── Edit Job Modal ── */}
      <Modal open={!!editJob} onClose={() => setEditJob(null)} title="Edit Job" size="lg">
        <form onSubmit={handleUpdateJob} className="space-y-5">
          {JobFormFields}
          <div className="flex gap-3 pt-2">
            <Button type="submit" loading={posting}>Update Job</Button>
            <Button type="button" variant="secondary" onClick={() => setEditJob(null)}>Cancel</Button>
          </div>
        </form>
      </Modal>

      {/* ── Share Job Modal ── */}
      <Modal open={!!shareJobId} onClose={() => setShareJobId(null)} title="Share Job with Recruiters">
        <div className="space-y-4">
          <p className="text-sm text-gray-600">Select recruiters to share this job posting with:</p>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {recruiters.map((r) => (
              <label key={r.id} className="flex items-center gap-2 text-sm text-gray-700 p-2 hover:bg-gray-50 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareRecruiters.includes(r.id)}
                  onChange={(e) => setShareRecruiters(e.target.checked ? [...shareRecruiters, r.id] : shareRecruiters.filter((id) => id !== r.id))}
                  className="rounded border-gray-300"
                />
                {r.full_name} <span className="text-gray-400">({r.email})</span>
              </label>
            ))}
          </div>
          <div className="flex gap-3">
            <Button onClick={() => shareJobId && handleShareJob(shareJobId)}>Share Now</Button>
            <Button variant="secondary" onClick={() => { setShareJobId(null); setShareRecruiters([]); }}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* ── Confirm Delete Modal ── */}
      <Modal open={!!confirmDeleteId} onClose={() => setConfirmDeleteId(null)} title="Confirm Delete" size="sm">
        <div className="space-y-4">
          <Alert type="warning">This action cannot be undone. The job will be permanently deleted.</Alert>
          <div className="flex gap-3">
            <Button variant="danger" onClick={() => confirmDeleteId && handleDelete(confirmDeleteId)}>Delete</Button>
            <Button variant="secondary" onClick={() => setConfirmDeleteId(null)}>Cancel</Button>
          </div>
        </div>
      </Modal>
    </Layout>
  );
}

// ── Job Card component ────────────────────────────────────────────────────────
function JobCard({
  job, shared = false, onEdit, onArchive, onUnarchive, onDelete, onShare,
  onViewApplicants, expandedApplicants, applicants, appsLoading, onStatusUpdate,
}: {
  job: Job; shared?: boolean;
  onEdit?: () => void; onArchive?: () => void; onUnarchive?: () => void;
  onDelete?: () => void; onShare?: () => void;
  onViewApplicants: () => void;
  expandedApplicants: boolean;
  applicants: Application[]; appsLoading: boolean;
  onStatusUpdate: (id: string, s: ApplicationStatus) => void;
}) {
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              {shared && <Badge variant="purple">Shared</Badge>}
              <Badge variant={job.is_active ? 'green' : 'gray'}>{job.is_active ? 'Active' : 'Archived'}</Badge>
            </div>
            <h3 className="text-lg font-semibold text-gray-900">
              <span className="text-xs font-mono text-gray-400 mr-2">{jobShortId(job.id)}</span>
              {job.title}
            </h3>
            <p className="text-sm text-gray-500">
              {job.location} · {job.employment_type} · {job.min_experience}–{job.max_experience} yrs · ₹{job.salary_min}–{job.salary_max} LPA
            </p>
            {job.description && (
              <p className="text-sm text-gray-600 mt-2 line-clamp-2">{job.description}</p>
            )}
            {job.skills && job.skills.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {job.skills.slice(0, 5).map((s) => <Badge key={s} variant="blue">{s}</Badge>)}
                {job.skills.length > 5 && <Badge variant="gray">+{job.skills.length - 5} more</Badge>}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5 shrink-0">
            {!shared && onEdit && <Button size="sm" variant="ghost" onClick={onEdit}><Pencil size={13} />Edit</Button>}
            <Button size="sm" variant="ghost" onClick={onViewApplicants}>
              <Users size={13} />
              {expandedApplicants ? 'Hide' : 'Applicants'}
              {expandedApplicants ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </Button>
            {!shared && onShare && <Button size="sm" variant="ghost" onClick={onShare}><Share2 size={13} />Share</Button>}
            {!shared && job.is_active && onArchive && <Button size="sm" variant="ghost" onClick={onArchive}><Archive size={13} />Archive</Button>}
            {!shared && !job.is_active && onUnarchive && <Button size="sm" variant="ghost" onClick={onUnarchive}><RefreshCw size={13} />Unarchive</Button>}
            {!shared && onDelete && <Button size="sm" variant="danger" onClick={onDelete}><Trash2 size={13} /></Button>}
          </div>
        </div>
      </div>

      {expandedApplicants && (
        <div className="border-t border-gray-100 bg-gray-50 px-5 py-4">
          <p className="text-sm font-semibold text-gray-700 mb-3">Applicants</p>
          {appsLoading && <PageSpinner />}
          {!appsLoading && applicants.length === 0 && <p className="text-sm text-gray-500">No applicants yet.</p>}
          {!appsLoading && applicants.map((app) => (
            <div key={app.application_id} className="flex items-center justify-between gap-4 py-3 border-b border-gray-200 last:border-0">
              <div>
                <p className="font-medium text-gray-900 text-sm">{app.candidate_name}</p>
                <p className="text-xs text-gray-500">{app.candidate_email}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={app.status} />
                <select
                  className="text-xs border border-gray-300 rounded-lg px-2 py-1 bg-white"
                  value={app.status}
                  onChange={(e) => onStatusUpdate(app.application_id, e.target.value as ApplicationStatus)}
                >
                  {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

// ── Interview Round Card ───────────────────────────────────────────────────────
function InterviewRoundCard({
  round, interviewers, onUpdated, showAlert,
}: {
  round: InterviewRound;
  interviewers: Interviewer[];
  onUpdated: () => void;
  showAlert: (type: 'success' | 'error', msg: string) => void;
}) {
  const [collapsed, setCollapsed] = useState(true);
  const [editing, setEditing] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [newTime, setNewTime] = useState(round.scheduled_at ? round.scheduled_at.slice(0, 16) : '');
  const [newType, setNewType] = useState(round.interview_type);
  const [newLink, setNewLink] = useState(round.meeting_link ?? '');
  const [newLocation, setNewLocation] = useState(round.location ?? '');
  const [selectedIvs, setSelectedIvs] = useState<string[]>(round.interviewers.map((i) => i.id));
  const [feedback, setFeedback] = useState(round.feedback ?? '');
  const [notes, setNotes] = useState(round.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [completing, setCompleting] = useState(false);

  const statusColor: Record<string, string> = {
    scheduled: 'bg-blue-100 text-blue-700',
    rescheduled: 'bg-yellow-100 text-yellow-700',
    completed: 'bg-green-100 text-green-700',
    cancelled: 'bg-red-100 text-red-700',
  };

  async function handleSaveEdit() {
    setSaving(true);
    try {
      await updateInterview(round.interview_id, {
        scheduled_at: newTime || undefined,
        interview_type: newType,
        meeting_link: newType === 'online' ? newLink : undefined,
        location: newType === 'offline' ? newLocation : undefined,
        interviewer_ids: selectedIvs,
      });
      showAlert('success', 'Interview updated');
      setEditing(false);
      onUpdated();
    } catch { showAlert('error', 'Failed to update interview'); }
    finally { setSaving(false); }
  }

  async function handleSaveFeedback() {
    setSaving(true);
    try {
      await saveInterviewFeedback(round.interview_id, feedback, notes);
      showAlert('success', 'Feedback saved');
      setShowFeedback(false);
      onUpdated();
    } catch { showAlert('error', 'Failed to save feedback'); }
    finally { setSaving(false); }
  }

  async function handleComplete() {
    setCompleting(true);
    try {
      await completeInterview(round.interview_id);
      showAlert('success', 'Interview marked as completed');
      onUpdated();
    } catch { showAlert('error', 'Failed to mark complete'); }
    finally { setCompleting(false); }
  }

  async function handleCancel() {
    if (!window.confirm(`Cancel Round ${round.round_number} interview?`)) return;
    setCancelling(true);
    try {
      await cancelInterviewRound(round.interview_id);
      showAlert('success', 'Interview round cancelled');
      onUpdated();
    } catch { showAlert('error', 'Failed to cancel interview round'); }
    finally { setCancelling(false); }
  }

  return (
    <div className={`border rounded-xl ${round.status === 'cancelled' ? 'opacity-60 bg-gray-50 border-gray-200' : 'bg-white border-gray-200'}`}>
      {/* ── Always-visible header row ── */}
      <div
        className="flex items-center justify-between flex-wrap gap-2 px-4 py-3 cursor-pointer select-none"
        onClick={() => setCollapsed((v) => !v)}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-sm text-gray-800">Round {round.round_number}</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${statusColor[round.status] ?? 'bg-gray-100 text-gray-600'}`}>
            {round.status}
          </span>
          <span className="text-xs text-gray-500 capitalize">{round.interview_type}</span>
          {round.scheduled_at && (
            <span className="text-xs text-gray-500">
              <Calendar size={11} className="inline mr-1" />
              {new Date(round.scheduled_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
            </span>
          )}
          {round.interviewers.length > 0 && (
            <span className="text-xs text-gray-400">· {round.interviewers.map((i) => i.name).join(', ')}</span>
          )}
        </div>
        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          {round.status !== 'cancelled' && round.status !== 'completed' && (
            <>
              <Button size="sm" variant="ghost" onClick={() => { setEditing((v) => !v); setCollapsed(false); }}><Pencil size={12} />Edit</Button>
              <Button size="sm" variant="ghost" loading={completing} onClick={handleComplete}><CheckCircle size={12} />Complete</Button>
              <Button size="sm" variant="danger" loading={cancelling} onClick={handleCancel}><X size={12} />Cancel</Button>
            </>
          )}
          <button className="text-gray-400 hover:text-gray-600 p-1 rounded ml-1">
            {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
        </div>
      </div>

      {/* ── Expandable detail body ── */}
      {!collapsed && (
        <div className="border-t border-gray-100 px-4 pb-4 pt-3 space-y-3">
          {round.meeting_link && (
            <p className="text-xs text-blue-600 truncate">{round.meeting_link}</p>
          )}
          {round.location && <p className="text-xs text-gray-600">{round.location}</p>}

          {/* Edit panel */}
          {editing && (
            <div className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <Input label="Date & Time" type="datetime-local" value={newTime} onChange={(e) => setNewTime(e.target.value)} />
                <select className="text-sm border border-gray-300 rounded-lg px-3 py-2 bg-white self-end" value={newType} onChange={(e) => setNewType(e.target.value as typeof newType)}>
                  <option value="online">Online</option>
                  <option value="offline">Offline</option>
                  <option value="telephone">Telephone</option>
                </select>
                {newType === 'online' && <Input label="Meeting Link" value={newLink} onChange={(e) => setNewLink(e.target.value)} />}
                {newType === 'offline' && <Input label="Location" value={newLocation} onChange={(e) => setNewLocation(e.target.value)} />}
              </div>
              <div>
                <p className="text-xs font-medium text-gray-600 mb-2">Interviewers</p>
                <div className="flex flex-wrap gap-2">
                  {interviewers.map((iv) => (
                    <label key={iv.id} className="flex items-center gap-1.5 text-xs text-gray-700 bg-gray-50 border border-gray-200 px-2 py-1.5 rounded-lg cursor-pointer">
                      <input type="checkbox" checked={selectedIvs.includes(iv.id)} onChange={(e) => setSelectedIvs(e.target.checked ? [...selectedIvs, iv.id] : selectedIvs.filter((id) => id !== iv.id))} />
                      {iv.name}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" loading={saving} onClick={handleSaveEdit}>Save Changes</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
              </div>
            </div>
          )}

          {/* Feedback */}
          <div className="border-t border-gray-100 pt-2">
            <button
              className="text-xs text-brand-600 font-medium flex items-center gap-1 hover:underline"
              onClick={() => setShowFeedback((v) => !v)}
            >
              <MessageSquare size={11} />{round.feedback ? 'Edit Feedback' : 'Add Feedback'}
            </button>
            {round.feedback && !showFeedback && (
              <p className="text-xs text-gray-600 mt-1 italic">"{round.feedback}"</p>
            )}
            {showFeedback && (
              <div className="mt-2 space-y-2">
                <TextArea label="Feedback" value={feedback} onChange={(e) => setFeedback(e.target.value)} rows={3} placeholder="How did the candidate perform?" />
                <TextArea label="Private Notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Internal notes (not shared with candidate)" />
                <div className="flex gap-2">
                  <Button size="sm" loading={saving} onClick={handleSaveFeedback}>Save</Button>
                  <Button size="sm" variant="ghost" onClick={() => setShowFeedback(false)}>Cancel</Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}


// ── Candidate Management Card ─────────────────────────────────────────────────
function CandidateManagementCard({
  app, recruiters, interviewers, jobId, job, onStatusUpdate, showAlert, onAssigned, externalScore, onScoreResult,
}: {
  app: Application; recruiters: Recruiter[]; interviewers: Interviewer[];
  jobId: string; job?: Job;
  onStatusUpdate: (id: string, s: ApplicationStatus) => void;
  showAlert: (type: 'success' | 'error', msg: string) => void;
  onAssigned: (appId: string) => void;
  externalScore?: AiScoreResult;
  onScoreResult?: (appId: string, result: AiScoreResult) => void;
}) {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [selectedRecruiter, setSelectedRecruiter] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [loadingResume, setLoadingResume] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<'direct' | 'slots'>('direct');
  const [ivType, setIvType] = useState<'online' | 'offline' | 'telephone'>('online');
  const [meetingLink, setMeetingLink] = useState('');
  const [ivLocation, setIvLocation] = useState('');
  const [selectedIvs, setSelectedIvs] = useState<string[]>([]);
  const [scheduledAt, setScheduledAt] = useState('');
  const [ivDate, setIvDate] = useState('');
  const [slots, setSlots] = useState([{ start_time: '09:00', end_time: '10:00' }]);
  const [scheduling, setScheduling] = useState(false);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [generatingEmail, setGeneratingEmail] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [candidateProfile, setCandidateProfile] = useState<any>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  // Interview rounds (live state)
  const [rounds, setRounds] = useState<InterviewRound[]>(app.interview_rounds ?? []);
  const roundsRef = useRef(rounds);
  roundsRef.current = rounds;
  // Scratch pad
  const [scratchPad, setScratchPad] = useState(app.recruiter_notes ?? '');
  const [savingNotes, setSavingNotes] = useState(false);
  const notesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // AI scoring — ai_strengths/ai_gaps arrive as JSON strings from the backend
  function parseJsonArray(v: string[] | string | undefined): string[] {
    if (Array.isArray(v)) return v;
    if (typeof v === 'string') { try { return JSON.parse(v); } catch { return []; } }
    return [];
  }
  const [aiScore, setAiScore] = useState<AiScoreResult | null>(
    app.ai_score != null ? {
      match_score: app.ai_score,
      strengths: parseJsonArray(app.ai_strengths),
      gaps: parseJsonArray(app.ai_gaps),
      overall_assessment: app.ai_overall_assessment ?? app.ai_score_reason ?? '',
    } : null
  );
  const [scoringLoading, setScoringLoading] = useState(false);
  // Interview questions panel
  const [showQuestions, setShowQuestions] = useState(false);
  const [generatingQuestions, setGeneratingQuestions] = useState(false);
  const [questions, setQuestions] = useState<{ question: string; ideal_answer: string }[]>([]);
  const [qPage, setQPage] = useState(1);
  const [panelPos, setPanelPos] = useState({ x: Math.max(0, window.innerWidth / 2 - 320), y: 80 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false, startX: 0, startY: 0, origX: 0, origY: 0,
  });

  const QUESTIONS_PER_PAGE = 5;
  const totalQPages = Math.max(1, Math.ceil(questions.length / QUESTIONS_PER_PAGE));
  const pagedQuestions = questions.slice((qPage - 1) * QUESTIONS_PER_PAGE, qPage * QUESTIONS_PER_PAGE);

  function handlePanelDragStart(e: React.MouseEvent<HTMLDivElement>) {
    e.preventDefault();
    dragRef.current = { active: true, startX: e.clientX, startY: e.clientY, origX: panelPos.x, origY: panelPos.y };
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current.active) return;
      setPanelPos({
        x: Math.max(0, dragRef.current.origX + (ev.clientX - dragRef.current.startX)),
        y: Math.max(0, dragRef.current.origY + (ev.clientY - dragRef.current.startY)),
      });
    };
    const onUp = () => {
      dragRef.current.active = false;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }

  async function handleGenerateQuestions() {
    setShowQuestions(true);
    setGeneratingQuestions(true);
    setQuestions([]);
    setQPage(1);

    // Load profile if not already loaded
    let profile = candidateProfile;
    if (!profile && app.candidate_id) {
      try {
        profile = await getCandidateForRecruiter(app.candidate_id, app.application_id);
        setCandidateProfile(profile);
      } catch { /* proceed with available data */ }
    }

    // Build CANDIDATE_PROFILE section
    const profileLines: string[] = [];
    if (profile) {
      if (profile.full_name) profileLines.push(`Name: ${profile.full_name}`);
      if (profile.resume_headline) profileLines.push(`Headline: ${profile.resume_headline}`);
      if (profile.profile_summary) profileLines.push(`Summary: ${profile.profile_summary}`);
      if (profile.total_experience != null) profileLines.push(`Total Experience: ${profile.total_experience} years`);
      if (profile.current_location) profileLines.push(`Location: ${profile.current_location}`);
      if (profile.skills?.length) profileLines.push(`Skills: ${profile.skills.map((s: { name: string }) => s.name).join(', ')}`);
      if (profile.educations?.length) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        profileLines.push(`Education: ${profile.educations.map((e: any) => `${e.degree || ''}${e.field_of_study ? ' in ' + e.field_of_study : ''} from ${e.institution} (${e.start_year}–${e.end_year ?? 'Present'})`).join('; ')}`);
      }
      if (profile.certifications_data?.length) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        profileLines.push(`Certifications: ${profile.certifications_data.map((c: any) => `${c.name}${c.issuer ? ' – ' + c.issuer : ''}`).join(', ')}`);
      }
    } else {
      profileLines.push(`Name: ${app.candidate_name ?? '—'}`, `Email: ${app.candidate_email ?? '—'}`);
    }

    // Build RESUME section from structured profile data
    const resumeLines: string[] = [];
    if (profile) {
      if (profile.resume_headline) resumeLines.push(`Headline: ${profile.resume_headline}`);
      if (profile.profile_summary) resumeLines.push(`Summary: ${profile.profile_summary}`);
      if (profile.skills?.length) resumeLines.push(`Skills: ${profile.skills.map((s: { name: string }) => s.name).join(', ')}`);
      if (profile.experiences?.length) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        resumeLines.push(`Work Experience:\n${profile.experiences.map((e: any) => `  - ${e.role} at ${e.company_name} (${e.start_date}–${e.end_date ?? 'Present'})${e.description ? ': ' + e.description : ''}`).join('\n')}`);
      }
      if (profile.projects?.length) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        resumeLines.push(`Projects:\n${profile.projects.map((p: any) => `  - ${p.title}${p.description ? ': ' + p.description : ''}${p.tech_stack ? ' [Tech: ' + p.tech_stack + ']' : ''}`).join('\n')}`);
      }
    }

    // Build JOB_DESCRIPTION section
    const jobLines: string[] = [];
    if (job) {
      jobLines.push(`Title: ${job.title}`);
      jobLines.push(`Company: ${job.company_name}`);
      jobLines.push(`Employment Type: ${job.employment_type}`);
      jobLines.push(`Experience Required: ${job.min_experience}–${job.max_experience} years`);
      if (job.skills?.length) jobLines.push(`Required Skills: ${job.skills.join(', ')}`);
      if (job.description) jobLines.push(`Description:\n${job.description}`);
    } else {
      jobLines.push(`Title: ${app.job_title}`, `Company: ${app.company_name}`);
    }

    const prompt = `You are an expert technical interviewer and hiring evaluator.

Your task:
Given three inputs:
1. Candidate Profile Details
2. Candidate Resume Content
3. Job Description

Generate exactly 20 conceptual interview questions that:
- Are based ONLY on the intersection of the job description and the candidate's actual experience.
- Help determine whether the candidate is truly fit for the role.
- Are NOT multiple-choice.
- Are open-ended, conceptual, and require explanation or reasoning.
- Avoid topics that are not supported by the candidate's resume or profile.
- Do NOT hallucinate skills or experience not present in the inputs.

For each question, also generate:
- A strong, ideal answer that a well-qualified candidate with this resume should give.
- The answer must be grounded in the candidate's actual experience and not fabricated.

Output Format (MUST be valid JSON, no markdown, no code fences):
{
  "questions": [
    {
      "question": "<conceptual interview question>",
      "ideal_answer": "<ideal answer based on candidate's real experience>"
    }
  ]
}

CANDIDATE_PROFILE:
${profileLines.join('\n')}

RESUME:
${resumeLines.length ? resumeLines.join('\n') : 'See candidate profile above'}

JOB_DESCRIPTION:
${jobLines.join('\n')}`;

    try {
      const data = await generateInterviewQuestions(prompt);
      setQuestions(Array.isArray(data.questions) ? data.questions : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      showAlert('error', msg.includes('504') ? 'LLM timed out — try again' : 'Failed to generate interview questions');
      setShowQuestions(false);
    } finally {
      setGeneratingQuestions(false);
    }
  }

  // Sync full result (with debug fields) when parent runs Score All / Rescore All
  useEffect(() => {
    if (externalScore) {
      setAiScore(externalScore);
    }
  }, [externalScore]);

  // On mount: if a score exists in DB but debug fields are missing (no externalScore yet),
  // fetch the cached result from the endpoint — returns instantly without re-calling LLM.
  useEffect(() => {
    if (app.ai_score != null && !externalScore) {
      scoreCandidate(app.application_id, false)
        .then((result) => {
          setAiScore(result);
          onScoreResult?.(app.application_id, result);
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const status = app.status?.toLowerCase().replace('applicationstatus.', '') as ApplicationStatus;

  async function handleAssign() {
    if (!selectedRecruiter) return;
    setAssigning(true);
    try {
      await assignRecruiter({ job_id: jobId, assignments: [{ application_id: app.application_id, recruiter_id: selectedRecruiter }] });
      showAlert('success', 'Recruiter assigned');
      onAssigned(app.application_id);
    } catch { showAlert('error', 'Failed to assign recruiter'); }
    finally { setAssigning(false); }
  }

  async function handleSchedule() {
    if (!emailSubject.trim() || !emailBody.trim()) {
      showAlert('error', 'Email subject and body are required before scheduling');
      return;
    }
    setScheduling(true);
    try {
      if (scheduleMode === 'direct') {
        const res = await scheduleInterview({
          application_id: app.application_id,
          schedule_mode: 'direct',
          interview_type: ivType,
          scheduled_at: scheduledAt,
          interviewer_ids: selectedIvs,
          meeting_link: ivType === 'online' ? meetingLink : undefined,
          location: ivType === 'offline' ? ivLocation : undefined,
          email_subject: emailSubject,
          email_body: emailBody,
        });
        // Refresh rounds
        const newRound: InterviewRound = {
          interview_id: res.interview_id,
          round_number: res.round_number,
          interview_type: ivType,
          scheduled_at: scheduledAt,
          status: 'scheduled',
          meeting_link: ivType === 'online' ? meetingLink : undefined,
          location: ivType === 'offline' ? ivLocation : undefined,
          interviewers: interviewers.filter((iv) => selectedIvs.includes(iv.id)),
        };
        setRounds((prev) => [...prev, newRound]);
        showAlert('success', `Round ${res.round_number} interview scheduled`);
      } else {
        const res = await scheduleInterview({
          application_id: app.application_id,
          schedule_mode: 'slots',
          interview_type: ivType,
          interviewer_ids: selectedIvs,
          meeting_link: ivType === 'online' ? meetingLink : undefined,
          location: ivType === 'offline' ? ivLocation : undefined,
          email_subject: emailSubject,
          email_body: emailBody,
        });
        await addInterviewSlots(res.interview_id, ivDate, slots);
        showAlert('success', 'Interview slots sent to candidate');
      }
      setShowSchedule(false);
      setScheduledAt('');
      setMeetingLink('');
      setIvLocation('');
      setSelectedIvs([]);
      setEmailSubject('');
      setEmailBody('');
    } catch { showAlert('error', 'Failed to schedule interview'); }
    finally { setScheduling(false); }
  }

  function handleScratchPadChange(value: string) {
    setScratchPad(value);
    if (notesTimer.current) clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(async () => {
      setSavingNotes(true);
      try {
        await saveRecruiterNotes(app.application_id, value);
      } catch { /* silent */ }
      finally { setSavingNotes(false); }
    }, 800);
  }

  async function handleAiScore(refresh = false) {
    setScoringLoading(true);
    try {
      const result = await scoreCandidate(app.application_id, refresh);
      setAiScore(result);
      onScoreResult?.(app.application_id, result);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ?? 'AI scoring unavailable';
      showAlert('error', msg);
    } finally { setScoringLoading(false); }
  }

  function refreshRounds() {
    // Re-fetch interview rounds from the API
    import('../../api/recruiter').then(({ getInterviewRounds }) =>
      getInterviewRounds(app.application_id).then(setRounds).catch(() => {})
    );
  }

  return (
    <Card>
      {/* ── Header (always visible) ── */}
      <div
        className="flex items-start justify-between gap-4 flex-wrap cursor-pointer select-none"
        onClick={() => setExpanded((v) => !v)}
      >
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-gray-900">{app.candidate_name}</p>
            {aiScore && (
              <span className={[
                'text-xs font-bold px-2 py-0.5 rounded-full',
                aiScore.match_score >= 70 ? 'bg-green-100 text-green-700' :
                aiScore.match_score >= 50 ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
              ].join(' ')}>
                {Math.round(aiScore.match_score)}
              </span>
            )}
          </div>
          <p className="text-sm text-gray-500">{app.candidate_email} · {app.candidate_phone || 'No phone'}</p>
          <p className="text-xs text-gray-400 mt-1">Applied {new Date(app.applied_at).toLocaleDateString()}</p>
          {app.assigned_recruiter_name && <p className="text-xs text-brand-600 mt-0.5">Assigned to: {app.assigned_recruiter_name}</p>}
        </div>
        <div className="flex items-center gap-3 flex-wrap" onClick={(e) => e.stopPropagation()}>
          <StatusBadge status={app.status} />
          <select
            className="text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white"
            value={status}
            onChange={(e) => onStatusUpdate(app.application_id, e.target.value as ApplicationStatus)}
          >
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <Button size="sm" variant="ghost" loading={loadingResume} onClick={async () => {
            setLoadingResume(true);
            try { const { url } = await getApplicationResume(app.application_id); window.open(url, '_blank'); }
            catch { showAlert('error', 'Failed to load resume'); }
            finally { setLoadingResume(false); }
          }}><FileText size={13} />Resume</Button>
          <Button size="sm" variant="ghost" loading={loadingProfile} onClick={async () => {
            if (!app.candidate_id) { showAlert('error', 'Candidate ID not available'); return; }
            setLoadingProfile(true);
            try { const p = await getCandidateForRecruiter(app.candidate_id, app.application_id); setCandidateProfile(p); setShowProfile(true); }
            catch { showAlert('error', 'Failed to load profile'); }
            finally { setLoadingProfile(false); }
          }}><Users size={13} />Profile</Button>
          <Button size="sm" variant="ghost" loading={generatingQuestions && showQuestions} onClick={handleGenerateQuestions} title="Generate AI interview questions tailored to this candidate">
            <Brain size={13} />Interview Qs
          </Button>
          <button className="text-gray-400 hover:text-gray-600 p-1" title={expanded ? 'Collapse' : 'Expand'}>
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </div>

      {/* ── Collapsible body ── */}
      {expanded && (<>

      {/* ── AI Score ── */}
      <div className="mt-4 pt-4 border-t border-gray-100">
        <div className="flex items-center justify-between gap-3 mb-2">
          <p className="text-xs font-medium text-gray-600 flex items-center gap-1"><Star size={12} className="text-yellow-500" />AI Fit Score</p>
          {aiScore
            ? <Button size="sm" variant="ghost" loading={scoringLoading} onClick={() => handleAiScore(true)}><RotateCcw size={11} />Re-score</Button>
            : <Button size="sm" variant="secondary" loading={scoringLoading} onClick={() => handleAiScore()}>Score Candidate</Button>
          }
        </div>
        {aiScore && (
          <div className="space-y-3">
            {/* Score bar */}
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-1.5 shrink-0">
                <span className="text-xl font-bold text-yellow-700">{Math.round(aiScore.match_score)}</span>
                <span className="text-xs text-yellow-600">/100</span>
              </div>
              <div className="flex-1">
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className={['h-full rounded-full transition-all', aiScore.match_score >= 70 ? 'bg-green-500' : aiScore.match_score >= 50 ? 'bg-yellow-400' : 'bg-red-400'].join(' ')}
                    style={{ width: `${aiScore.match_score}%` }}
                  />
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  {aiScore.match_score >= 90 ? 'Excellent match' : aiScore.match_score >= 70 ? 'Good match' : aiScore.match_score >= 50 ? 'Partial match' : 'Weak match'}
                </p>
              </div>
            </div>
            {/* Scored for — debug confirmation */}
            <div className="flex flex-wrap gap-3 text-xs">
              <span className={['px-2 py-0.5 rounded font-medium', aiScore.scored_candidate_name === app.candidate_name ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'].join(' ')}>
                Profile used: {aiScore.scored_candidate_name ?? '—'}
                {aiScore.scored_candidate_name && aiScore.scored_candidate_name !== app.candidate_name && ' ⚠ mismatch!'}
              </span>
              {aiScore.resume_source && (
                <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-500 font-medium">
                  Resume: {aiScore.resume_source === 'none'
                    ? 'None found'
                    : aiScore.resume_filename
                      ? `${aiScore.resume_filename}${aiScore.resume_source === 'profile_primary_resume' ? ' (fallback)' : aiScore.resume_source === 'cached' ? ' (cached)' : ''}`
                      : aiScore.resume_source === 'cached' ? 'Cached (previous run)' : 'Unknown'}
                </span>
              )}
            </div>
            {/* Overall assessment */}
            {aiScore.overall_assessment && (
              <p className="text-xs text-gray-600 bg-gray-50 rounded-lg p-3">{aiScore.overall_assessment}</p>
            )}
            {/* Strengths & Gaps */}
            <div className="grid sm:grid-cols-2 gap-3">
              {aiScore.strengths.length > 0 && (
                <div className="bg-green-50 border border-green-100 rounded-lg p-3">
                  <p className="text-xs font-semibold text-green-700 mb-1.5">Strengths</p>
                  <ul className="space-y-1">
                    {aiScore.strengths.map((s, i) => (
                      <li key={i} className="text-xs text-green-800 flex gap-1.5"><span className="shrink-0">✓</span>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
              {aiScore.gaps.length > 0 && (
                <div className="bg-red-50 border border-red-100 rounded-lg p-3">
                  <p className="text-xs font-semibold text-red-700 mb-1.5">Gaps</p>
                  <ul className="space-y-1">
                    {aiScore.gaps.map((g, i) => (
                      <li key={i} className="text-xs text-red-800 flex gap-1.5"><span className="shrink-0">✗</span>{g}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Assign recruiter ── */}
      <div className="flex gap-2 mt-4 pt-4 border-t border-gray-100 flex-wrap">
        <select
          className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 bg-white flex-1"
          value={selectedRecruiter}
          onChange={(e) => setSelectedRecruiter(e.target.value)}
        >
          <option value="">{recruiters.length === 0 ? 'No recruiters in your company' : 'Assign to recruiter...'}</option>
          {recruiters.map((r) => <option key={r.id} value={r.id}>{r.full_name} ({r.email})</option>)}
        </select>
        <Button size="sm" onClick={handleAssign} loading={assigning} disabled={!selectedRecruiter}>Assign</Button>
        {(['shortlisted', 'interview'] as ApplicationStatus[]).includes(status) && (
          <Button size="sm" variant="secondary" onClick={() => setShowSchedule((v) => !v)}>
            <Calendar size={13} />{status === 'interview' ? 'Schedule New Round' : 'Schedule Interview'}
          </Button>
        )}
      </div>

      {/* ── Schedule panel ── */}
      {showSchedule && (
        <div className="mt-4 p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-4">
          <p className="text-sm font-semibold text-gray-700">
            Schedule Interview {rounds.length > 0 ? `(Round ${rounds.length + 1})` : ''}
          </p>
          <div className="flex gap-3">
            {(['direct', 'slots'] as const).map((m) => (
              <label key={m} className="flex items-center gap-1.5 text-sm text-gray-700">
                <input type="radio" checked={scheduleMode === m} onChange={() => setScheduleMode(m)} />
                {m === 'direct' ? 'Fixed Time' : 'Time Slots'}
              </label>
            ))}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Interview Type <span className="text-red-500">*</span></label>
              <select className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 bg-white" value={ivType} onChange={(e) => setIvType(e.target.value as typeof ivType)}>
                <option value="online">Online</option>
                <option value="offline">Offline</option>
                <option value="telephone">Telephone</option>
              </select>
            </div>
            {ivType === 'online' && <Input label={<>Meeting Link <span className="text-red-500">*</span></>} placeholder="Meeting link" value={meetingLink} onChange={(e) => setMeetingLink(e.target.value)} />}
            {ivType === 'offline' && <Input label={<>Location <span className="text-red-500">*</span></>} placeholder="Interview location" value={ivLocation} onChange={(e) => setIvLocation(e.target.value)} />}
          </div>
          <div>
            <p className="text-xs font-medium text-gray-600 mb-2">Interviewers <span className="text-red-500">*</span></p>
            <div className="flex flex-wrap gap-2">
              {interviewers.map((iv) => (
                <label key={iv.id} className="flex items-center gap-1.5 text-xs text-gray-700 bg-white border border-gray-200 px-2.5 py-1.5 rounded-lg cursor-pointer">
                  <input type="checkbox" checked={selectedIvs.includes(iv.id)} onChange={(e) => setSelectedIvs(e.target.checked ? [...selectedIvs, iv.id] : selectedIvs.filter((id) => id !== iv.id))} />
                  {iv.name}
                </label>
              ))}
            </div>
          </div>
          {scheduleMode === 'direct' && (
            <Input label={<>Interview Date & Time <span className="text-red-500">*</span></>} type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
          )}
          {scheduleMode === 'slots' && (
            <div className="space-y-3">
              <Input label={<>Interview Date <span className="text-red-500">*</span></>} type="date" value={ivDate} onChange={(e) => setIvDate(e.target.value)} />
              {slots.map((s, i) => (
                <div key={i} className="grid grid-cols-2 gap-3">
                  <Input label={`Slot ${i + 1} Start`} type="time" value={s.start_time} onChange={(e) => { const a = [...slots]; a[i] = { ...a[i], start_time: e.target.value }; setSlots(a); }} />
                  <Input label={`Slot ${i + 1} End`} type="time" value={s.end_time} onChange={(e) => { const a = [...slots]; a[i] = { ...a[i], end_time: e.target.value }; setSlots(a); }} />
                </div>
              ))}
              {slots.length < 5 && <Button size="sm" variant="ghost" onClick={() => setSlots([...slots, { start_time: '09:00', end_time: '10:00' }])}><Plus size={12} />Add Slot</Button>}
            </div>
          )}
          <div className="border-t border-gray-200 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-gray-600">Interview Email <span className="text-red-500">*</span></p>
              <Button size="sm" variant="secondary" loading={generatingEmail} onClick={async () => {
                if (!emailBody.trim()) { showAlert('error', 'Enter context in the email body first'); return; }
                setGeneratingEmail(true);
                try {
                  const candidateName = app.candidate_name ?? 'the candidate';
                  const recruiterName = user?.full_name ?? 'The Recruitment Team';
                  const prompt = `You are an expert HR assistant helping a recruiter write professional interview invitation emails.

Output ONLY valid JSON in this exact format (no markdown, no code fences, no extra text):
{"email_subject": "...", "email_body": "..."}

The email should:
- Be professional and friendly
- Address the candidate by name: ${candidateName}
- Be signed by the recruiter: ${recruiterName}
- Include all the following topics and context in the email body

TOPICS: ${emailBody}`;

                  const data = await generateEmailProxy(prompt);
                  if (data.email_subject) setEmailSubject(data.email_subject);
                  if (data.email_body) setEmailBody(data.email_body);
                } catch { showAlert('error', 'Failed to generate email'); }
                finally { setGeneratingEmail(false); }
              }}>Generate Interview Email</Button>
            </div>
            <Input label={<>Email Subject <span className="text-red-500">*</span></>} placeholder="e.g. Interview Scheduled – Java Developer" value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} />
            <TextArea label={<>Email Body <span className="text-red-500">*</span></>} placeholder="Describe the interview context or paste job description to auto-generate…" value={emailBody} onChange={(e) => setEmailBody(e.target.value)} rows={4} />
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={handleSchedule} loading={scheduling} disabled={!selectedIvs.length}>Schedule</Button>
            <Button size="sm" variant="ghost" onClick={() => setShowSchedule(false)}>Cancel</Button>
          </div>
        </div>
      )}

      {/* ── Interview History ── */}
      {rounds.length > 0 && (
        <div className="mt-4 pt-4 border-t border-gray-100 space-y-3">
          <p className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
            <ClipboardList size={13} />Interview History ({rounds.length} round{rounds.length !== 1 ? 's' : ''})
          </p>
          {rounds.map((round) => (
            <InterviewRoundCard
              key={round.interview_id}
              round={round}
              interviewers={interviewers}
              onUpdated={refreshRounds}
              showAlert={showAlert}
            />
          ))}
        </div>
      )}

      {/* ── Scratch Pad ── */}
      <div className="mt-4 pt-4 border-t border-gray-100">
        <p className="text-xs font-medium text-gray-600 mb-2 flex items-center gap-1.5">
          <MessageSquare size={12} />Recruiter Notes {savingNotes && <span className="text-gray-400 italic">(saving…)</span>}
        </p>
        <TextArea
          placeholder="Add private notes about this candidate (visible to all assigned recruiters)…"
          value={scratchPad}
          onChange={(e) => handleScratchPadChange(e.target.value)}
          rows={3}
        />
      </div>

      </>)}

      {/* ── Interview Questions floating draggable panel ── */}
      {showQuestions && (
        <div
          style={{ position: 'fixed', left: panelPos.x, top: panelPos.y, zIndex: 9999, width: 620 }}
          className="bg-white border border-gray-200 rounded-xl shadow-2xl flex flex-col max-h-[80vh]"
        >
          {/* Draggable header */}
          <div
            className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-200 rounded-t-xl cursor-grab select-none"
            onMouseDown={handlePanelDragStart}
          >
            <div className="flex items-center gap-2">
              <Brain size={15} className="text-brand-600" />
              <p className="text-sm font-semibold text-gray-800">Interview Questions — {app.candidate_name}</p>
              {questions.length > 0 && (
                <span className="text-xs bg-brand-100 text-brand-700 px-2 py-0.5 rounded-full font-medium">
                  {questions.length} questions
                </span>
              )}
            </div>
            <button onClick={() => setShowQuestions(false)} className="text-gray-400 hover:text-gray-600 p-1 rounded">
              <X size={15} />
            </button>
          </div>

          {/* Body */}
          <div className="overflow-y-auto flex-1 p-4">
            {generatingQuestions ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3 text-gray-500">
                <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm">Generating 30 tailored interview questions…</p>
              </div>
            ) : questions.length === 0 ? (
              <p className="text-sm text-gray-500 py-6 text-center">No questions generated.</p>
            ) : (
              <div className="space-y-4">
                {pagedQuestions.map((q, i) => (
                  <div key={i} className="border border-gray-100 rounded-lg p-4 space-y-2 bg-gray-50">
                    <p className="text-sm font-semibold text-gray-800">
                      Q{(qPage - 1) * QUESTIONS_PER_PAGE + i + 1}. {q.question}
                    </p>
                    <div className="border-l-2 border-brand-300 pl-3">
                      <p className="text-xs font-medium text-brand-700 mb-0.5">Ideal Answer</p>
                      <p className="text-xs text-gray-600 leading-relaxed">{q.ideal_answer}</p>
                    </div>
                  </div>
                ))}

                {/* Pagination */}
                <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                  <Button size="sm" variant="ghost" disabled={qPage === 1} onClick={() => setQPage((p) => p - 1)}>
                    <ChevronLeft size={14} />Prev
                  </Button>
                  <span className="text-xs text-gray-500">
                    Page {qPage} of {totalQPages} &nbsp;·&nbsp; Showing {(qPage - 1) * QUESTIONS_PER_PAGE + 1}–{Math.min(qPage * QUESTIONS_PER_PAGE, questions.length)} of {questions.length}
                  </span>
                  <Button size="sm" variant="ghost" disabled={qPage === totalQPages} onClick={() => setQPage((p) => p + 1)}>
                    Next<ChevronRight size={14} />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Candidate Profile Modal (always mounted so it opens when collapsed too) ── */}
      <Modal open={showProfile} onClose={() => setShowProfile(false)} title={`${app.candidate_name ?? 'Candidate'}'s Profile`} size="lg">
        {candidateProfile ? (
          <div className="space-y-4 text-sm text-gray-700">
            {candidateProfile.profile_picture_url && (
              <img src={candidateProfile.profile_picture_url} alt="DP" className="h-20 w-20 rounded-full object-cover" />
            )}
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-gray-400 text-xs">Name</span><p className="font-medium">{candidateProfile.full_name}</p></div>
              <div><span className="text-gray-400 text-xs">Email</span><p>{candidateProfile.email}</p></div>
              <div><span className="text-gray-400 text-xs">Location</span><p>{candidateProfile.current_location ?? '—'}</p></div>
              <div><span className="text-gray-400 text-xs">Experience</span><p>{candidateProfile.total_experience != null ? `${candidateProfile.total_experience} yrs` : '—'}</p></div>
            </div>
            {candidateProfile.resume_headline && (
              <div>
                <p className="text-xs text-gray-400 mb-1">Headline</p>
                <p className="italic text-gray-600">{candidateProfile.resume_headline}</p>
              </div>
            )}
            {candidateProfile.profile_summary && (
              <div>
                <p className="text-xs text-gray-400 mb-1">Summary</p>
                <p>{candidateProfile.profile_summary}</p>
              </div>
            )}
            {candidateProfile.skills?.length > 0 && (
              <div>
                <p className="text-xs text-gray-400 mb-1">Skills</p>
                <div className="flex flex-wrap gap-1.5">
                  {candidateProfile.skills.map((s: { name: string }) => <Badge key={s.name} variant="blue">{s.name}</Badge>)}
                </div>
              </div>
            )}
            {candidateProfile.educations?.length > 0 && (
              <div>
                <p className="text-xs text-gray-400 mb-1">Education</p>
                {candidateProfile.educations.map((e: { institution: string; degree?: string; field_of_study?: string; start_year?: number; end_year?: number }, i: number) => (
                  <p key={i}>{e.degree} {e.field_of_study && `in ${e.field_of_study}`} – {e.institution} ({e.start_year}–{e.end_year ?? 'Present'})</p>
                ))}
              </div>
            )}
            {candidateProfile.certifications_data?.length > 0 && (
              <div>
                <p className="text-xs text-gray-400 mb-1">Certifications</p>
                {candidateProfile.certifications_data.map((c: { name: string; issuer?: string }, i: number) => (
                  <p key={i}>{c.name}{c.issuer && ` – ${c.issuer}`}</p>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-gray-500">No profile data available.</p>
        )}
      </Modal>
    </Card>
  );
}
