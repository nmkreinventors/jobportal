import client from './client';
import { Application, ApplicationStatus } from '../types';

export async function getMyApplications(): Promise<Application[]> {
  const res = await client.get<Application[]>('/applications/my');
  return res.data;
}

export async function getJobApplicants(
  jobId: string,
): Promise<{ applicants: Application[] }> {
  const res = await client.get(`/applications/job/${jobId}`);
  return res.data;
}

export async function applyToJob(payload: {
  job_id: string;
  resume_id?: string;
  answers: { question_id: string; answer: string }[];
}) {
  const res = await client.post('/applications/apply', payload);
  return res.data;
}

export async function updateApplicationStatus(
  applicationId: string,
  status: ApplicationStatus,
) {
  return client.put(`/applications/${applicationId}/status`, null, {
    params: { status },
  });
}

export async function withdrawApplication(applicationId: string) {
  return client.delete(`/applications/${applicationId}/withdraw`);
}

export async function assignRecruiter(payload: {
  job_id: string;
  assignments: { application_id: string; recruiter_id: string }[];
}) {
  return client.post('/admin/assign-applications', payload);
}

export async function saveRecruiterNotes(applicationId: string, notes: string) {
  return client.put(`/applications/${applicationId}/recruiter-notes`, { notes });
}

export interface AiScoreResult {
  match_score: number;
  strengths: string[];
  gaps: string[];
  overall_assessment: string;
  scored_candidate_name?: string;
  resume_source?: string;
  resume_filename?: string;
}

export async function scoreCandidate(applicationId: string, refresh = false): Promise<AiScoreResult> {
  const res = await client.post(`/applications/${applicationId}/ai-score`, { refresh });
  return res.data;
}
