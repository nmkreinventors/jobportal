import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, MapPin, Briefcase, DollarSign, ChevronDown, ChevronUp, Bookmark } from 'lucide-react';
import { searchJobs, getJobDescriptionUrl, getSavedJobs, saveJob, unsaveJob } from '../../api/jobs';
import { getMyApplications } from '../../api/applications';
import { Job } from '../../types';
import Layout from '../../components/layout/Layout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { PageSpinner } from '../../components/ui/Spinner';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';

function jobShortId(id: string) {
  return 'NMK-' + (id ?? '').replace(/-/g, '').toUpperCase().slice(0, 6);
}

// Match keyword against Job ID, title, description, or skills
function jobMatchesKeyword(job: Job, keyword: string): boolean {
  if (!keyword.trim()) return true;
  const q = keyword.trim().toLowerCase();
  const id = jobShortId(job.id ?? job.job_id ?? '').toLowerCase();
  return (
    id.includes(q) ||
    (job.title ?? '').toLowerCase().includes(q) ||
    (job.description ?? '').toLowerCase().includes(q) ||
    (job.skills ?? []).some((s) => s.toLowerCase().includes(q))
  );
}

export default function JobListings() {
  const navigate = useNavigate();
  const [allJobs, setAllJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedJob, setExpandedJob] = useState<string | null>(null);
  const [appliedJobs, setAppliedJobs] = useState<Set<string>>(new Set());
  const [savedJobs, setSavedJobs] = useState<Set<string>>(new Set());
  const [savingJob, setSavingJob] = useState<string | null>(null);

  const [keyword, setKeyword] = useState('');
  const [location, setLocation] = useState('');
  const [minExp, setMinExp] = useState('');
  const [jobTypeFilter, setJobTypeFilter] = useState<'All' | 'New' | 'Applied' | 'Saved'>('All');

  const fetchJobs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // Fetch with location + minExp from server; keyword is applied client-side
      // so Job ID search (NMK-XXXXX) also works
      const params: { location?: string; min_experience?: number } = {};
      if (location) params.location = location;
      if (minExp) params.min_experience = +minExp;
      const data = await searchJobs(params);
      setAllJobs(data);
    } catch {
      setError('Failed to load jobs. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [location, minExp]);

  // Client-side keyword + Job ID + Applied/New/Saved filter
  const jobs = allJobs.filter((j) => {
    const jobId = j.id ?? j.job_id ?? '';
    if (jobTypeFilter === 'Applied' && !appliedJobs.has(jobId)) return false;
    if (jobTypeFilter === 'New' && appliedJobs.has(jobId)) return false;
    if (jobTypeFilter === 'Saved' && !savedJobs.has(jobId)) return false;
    return jobMatchesKeyword(j, keyword);
  });

  async function handleToggleSave(jobId: string) {
    setSavingJob(jobId);
    try {
      if (savedJobs.has(jobId)) {
        await unsaveJob(jobId);
        setSavedJobs((prev) => { const s = new Set(prev); s.delete(jobId); return s; });
      } else {
        await saveJob(jobId);
        setSavedJobs((prev) => new Set(prev).add(jobId));
      }
    } catch { /* silent */ }
    finally { setSavingJob(null); }
  }

  useEffect(() => {
    fetchJobs();
    getMyApplications()
      .then((apps) => setAppliedJobs(new Set(apps.map((a) => a.job_id))))
      .catch(() => { /* ignore */ });
    getSavedJobs()
      .then((ids) => setSavedJobs(new Set(ids)))
      .catch(() => { /* ignore */ });
  }, []);

  function handleApply(jobId: string) {
    localStorage.setItem('apply_job_id', jobId);
    navigate('/jobs/apply');
  }

  return (
    <Layout>
      <div className="max-w-3xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Job Opportunities</h1>
          <p className="text-gray-500 mt-1">Discover and apply for roles that match your skills</p>
        </div>

        {/* Filters */}
        <Card className="mb-6">
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-3 text-gray-400" />
              <input
                className="block w-full rounded-lg border border-gray-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-gray-50"
                placeholder="Job title, ID (NMK-...) or skill"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fetchJobs()}
              />
            </div>
            <Input
              placeholder="Location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchJobs()}
            />
            <Input
              type="number"
              placeholder="Min experience (yrs)"
              value={minExp}
              onChange={(e) => setMinExp(e.target.value)}
              min={0}
            />
          </div>
          <div className="mt-4 flex justify-end">
            <Button onClick={fetchJobs} loading={loading}>
              <Search size={14} />
              Search Jobs
            </Button>
          </div>
        </Card>

        {/* Filter pills */}
        <div className="flex gap-2 mb-4">
          {(['All', 'New', 'Applied', 'Saved'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setJobTypeFilter(f)}
              className={['px-3 py-1 rounded-full text-xs font-medium transition', jobTypeFilter === f ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'].join(' ')}
            >
              {f}
            </button>
          ))}
        </div>

        {error && <Alert type="error" className="mb-4">{error}</Alert>}
        {loading && <PageSpinner />}

        {!loading && jobs.length === 0 && (
          <Alert type="info">No jobs found matching your criteria. Try adjusting your filters.</Alert>
        )}

        {/* Job Cards */}
        <div className="space-y-4">
          {jobs.map((job) => {
            const jobId = job.id ?? job.job_id ?? '';
            const shortId = jobShortId(jobId);
            const isExpanded = expandedJob === jobId;
            const isApplied = appliedJobs.has(jobId);
            const isSaved = savedJobs.has(jobId);
            const isSaving = savingJob === jobId;

            return (
              <Card key={jobId} padding="none" className="overflow-hidden">
                <div className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-lg font-semibold text-gray-900">{job.title}</h3>
                        <span className="text-xs font-mono text-gray-400 bg-gray-100 px-2 py-0.5 rounded">{shortId}</span>
                      </div>
                      <p className="text-sm font-medium text-gray-600 mt-0.5">{job.company_name}</p>
                      <div className="flex flex-wrap gap-3 mt-2 text-xs text-gray-500">
                        <span className="flex items-center gap-1"><MapPin size={12} />{job.location || 'N/A'}</span>
                        <span className="flex items-center gap-1"><Briefcase size={12} />{job.min_experience}–{job.max_experience} yrs</span>
                        <span className="flex items-center gap-1"><DollarSign size={12} />₹{job.salary_min}–{job.salary_max} LPA</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {job.skills?.slice(0, 5).map((s) => (
                          <Badge key={s} variant="blue">{s}</Badge>
                        ))}
                        {job.skills?.length > 5 && <Badge variant="gray">+{job.skills.length - 5} more</Badge>}
                      </div>
                    </div>
                    <div className="flex flex-col gap-2 shrink-0">
                      <Badge variant={job.is_active ? 'green' : 'gray'}>
                        {job.is_active ? 'Active' : 'Archived'}
                      </Badge>
                      {job.employment_type && <Badge variant="blue">{job.employment_type}</Badge>}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 mt-4 pt-4 border-t border-gray-100">
                    {job.description && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setExpandedJob(isExpanded ? null : jobId)}
                      >
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        Description
                      </Button>
                    )}
                    {job.description_file_key && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const url = await getJobDescriptionUrl(job.description_file_key!);
                          window.open(url, '_blank');
                        }}
                      >
                        View JD (PDF)
                      </Button>
                    )}
                    <div className="flex-1" />
                    <button
                      onClick={() => handleToggleSave(jobId)}
                      disabled={isSaving}
                      title={isSaved ? 'Unsave job' : 'Save job'}
                      className={['p-1.5 rounded-lg transition', isSaved ? 'text-brand-600' : 'text-gray-400 hover:text-brand-600'].join(' ')}
                    >
                      <Bookmark size={16} fill={isSaved ? 'currentColor' : 'none'} />
                    </button>
                    {isApplied ? (
                      <Button size="sm" variant="success" disabled>Applied</Button>
                    ) : (
                      <Button size="sm" onClick={() => handleApply(jobId)}>
                        Apply Now
                      </Button>
                    )}
                  </div>
                </div>

                {isExpanded && job.description && (
                  <div className="px-5 pb-5 border-t border-gray-100 bg-gray-50">
                    <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap pt-4">
                      {job.description}
                    </p>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </div>
    </Layout>
  );
}
