import client from './client';
import { Job, JobPayload } from '../types';

export async function searchJobs(params: {
  keyword?: string;
  location?: string;
  min_experience?: number;
}) {
  const res = await client.get('/jobs/search', { params });
  const data = Array.isArray(res.data) ? res.data : [];
  return data.map(normaliseDashboardJob);
}

// The backend dashboard endpoint returns jobs with "job_id" instead of "id"
// and omits several fields. We normalise here so the rest of the app can
// rely on Job.id being present and valid.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normaliseDashboardJob(j: any): Job {
  return {
    id:               j.id ?? j.job_id ?? '',
    title:            j.title ?? '',
    company_name:     j.company_name ?? '',
    location:         j.location ?? '',
    employment_type:  j.employment_type ?? 'Full-time',
    min_experience:   j.min_experience ?? 0,
    max_experience:   j.max_experience ?? 0,
    salary_min:       j.salary_min ?? 0,
    salary_max:       j.salary_max ?? 0,
    skills:           Array.isArray(j.skills) ? j.skills : [],
    description:      j.description,
    description_file_key: j.description_file_key,
    is_active:        j.is_active ?? true,
    recruiter_id:     j.recruiter_id,
  };
}

export async function getJobDashboard(): Promise<{
  owned_jobs: Job[];
  shared_jobs: Job[];
  other_company_jobs: Job[];
  [key: string]: unknown;
}> {
  const res = await client.get('/jobs/dashboard');
  const data = res.data ?? {};
  return {
    ...data,
    owned_jobs:         Array.isArray(data.owned_jobs)         ? data.owned_jobs.map(normaliseDashboardJob)         : [],
    shared_jobs:        Array.isArray(data.shared_jobs)        ? data.shared_jobs.map(normaliseDashboardJob)        : [],
    other_company_jobs: Array.isArray(data.other_company_jobs) ? data.other_company_jobs.map(normaliseDashboardJob) : [],
  };
}

export async function getJobById(jobId: string): Promise<Job> {
  const res = await client.get<Job>(`/jobs/${jobId}`);
  return res.data;
}

export async function getMyJobs(): Promise<Job[]> {
  const res = await client.get('/jobs/my');
  const data = Array.isArray(res.data) ? res.data : [];
  return data.map(normaliseDashboardJob);
}

export async function createJob(payload: JobPayload) {
  const res = await client.post<{ id: string }>('/jobs/', payload);
  return res.data;
}

export async function updateJob(jobId: string, payload: Partial<JobPayload>) {
  const res = await client.put<Job>(`/jobs/${jobId}`, payload);
  return res.data;
}

export async function archiveJob(jobId: string) {
  return client.delete(`/jobs/${jobId}`);
}

export async function unarchiveJob(jobId: string) {
  return client.put(`/jobs/${jobId}/unarchive`);
}

export async function permanentDeleteJob(jobId: string) {
  return client.delete(`/jobs/${jobId}/permanent`);
}

export async function uploadJobDescriptionFile(jobId: string, file: File) {
  const form = new FormData();
  form.append('file', file);
  return client.post('/job-descriptions/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    params: { job_id: jobId },
  });
}

export async function getJobDescriptionUrl(fileKey: string) {
  const res = await client.get<{ url: string }>(
    `/job-descriptions/file/${fileKey}`,
  );
  return res.data.url;
}

export async function shareJob(jobId: string, recruiterIds: string[]) {
  return client.post(`/job-shares/${jobId}/share`, recruiterIds);
}

export async function getJobApplicationForm(jobId: string) {
  const res = await client.get(`/jobs/${jobId}/application-form`);
  return res.data;
}

export async function saveJobApplicationForm(jobId: string, questions: unknown[]) {
  return client.post(`/jobs/${jobId}/application-form`, questions);
}

export async function getSavedJobs(): Promise<string[]> {
  const res = await client.get<string[]>('/jobs/saved');
  return res.data;
}

export async function saveJob(jobId: string) {
  return client.post(`/jobs/${jobId}/save`);
}

export async function unsaveJob(jobId: string) {
  return client.delete(`/jobs/${jobId}/save`);
}
