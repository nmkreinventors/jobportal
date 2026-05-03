import client from './client';
import { AppPerJob, StatusSummary, UpcomingInterview } from '../types';

export async function getAppsPerJob(): Promise<AppPerJob[]> {
  const res = await client.get<AppPerJob[]>('/admin/applications-per-job');
  return res.data;
}

export async function getRecruiterAppsPerJob(): Promise<AppPerJob[]> {
  const res = await client.get<AppPerJob[]>(
    '/admin/recruiter/applications-per-job',
  );
  return res.data;
}

export async function getStatusSummary(): Promise<StatusSummary> {
  const res = await client.get<StatusSummary>(
    '/admin/application-status-summary',
  );
  return res.data;
}

export async function getUpcomingInterviews(): Promise<UpcomingInterview[]> {
  const res = await client.get<UpcomingInterview[]>(
    '/admin/upcoming-interviews',
  );
  return res.data;
}

export async function getJobPerformance() {
  const res = await client.get('/admin/job-performance');
  return res.data;
}

export async function getCandidatesNeedingAction() {
  const res = await client.get('/admin/candidates-needing-action');
  return res.data;
}

export async function getRecentResumes() {
  const res = await client.get('/admin/recent-resumes');
  return res.data;
}
