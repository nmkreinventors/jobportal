import client from './client';
import { Interviewer, Recruiter, InterviewRound } from '../types';

export async function getInterviewers(): Promise<Interviewer[]> {
  const res = await client.get<Interviewer[]>('/interviewers');
  return res.data;
}

export async function addInterviewer(payload: { name: string; email: string }) {
  const res = await client.post<Interviewer>('/interviewers', payload);
  return res.data;
}

export async function getAllRecruiters(): Promise<Recruiter[]> {
  const res = await client.get<Recruiter[]>('/admin/recruiters');
  return res.data;
}

export async function scheduleInterview(payload: {
  application_id: string;
  schedule_mode: 'direct' | 'slots';
  interview_type: 'online' | 'offline' | 'telephone';
  scheduled_at?: string;
  interviewer_ids: string[];
  meeting_link?: string;
  location?: string;
  email_subject?: string;
  email_body?: string;
}) {
  const res = await client.post('/interviews/schedule', payload);
  return res.data;
}

export async function addInterviewSlots(
  interviewId: string,
  interviewDate: string,
  slots: { start_time: string; end_time: string }[],
) {
  return client.post(`/interviews/slots/${interviewId}`, slots, {
    params: { interview_date: interviewDate },
  });
}

export async function rescheduleInterview(applicationId: string, newScheduledAt: string) {
  return client.put(`/interviews/reschedule/${applicationId}`, null, {
    params: { new_scheduled_at: newScheduledAt },
  });
}

export async function cancelInterview(applicationId: string) {
  return client.put(`/interviews/cancel/${applicationId}`);
}

export async function cancelInterviewRound(interviewId: string) {
  return client.put(`/interviews/cancel-round/${interviewId}`);
}

export async function updateInterview(interviewId: string, payload: {
  scheduled_at?: string;
  interview_type?: string;
  meeting_link?: string;
  location?: string;
  notes?: string;
  interviewer_ids?: string[];
}) {
  const res = await client.put(`/interviews/update/${interviewId}`, payload);
  return res.data;
}

export async function saveInterviewFeedback(interviewId: string, feedback: string, notes?: string) {
  return client.put(`/interviews/feedback/${interviewId}`, { feedback, notes });
}

export async function completeInterview(interviewId: string) {
  return client.put(`/interviews/complete/${interviewId}`);
}

export async function getInterviewRounds(applicationId: string): Promise<InterviewRound[]> {
  const res = await client.get(`/interviews/rounds/${applicationId}`);
  return res.data;
}

export async function generateEmailProxy(prompt: string): Promise<{ email_subject?: string; email_body?: string }> {
  const res = await client.post('/interviews/generate-email', { prompt });
  const data = res.data;
  // Lambda may return JSON string in a "body" field or directly as an object
  return typeof data === 'string' ? JSON.parse(data) : (data?.body ? JSON.parse(data.body) : data);
}

export async function generateInterviewQuestions(
  prompt: string,
): Promise<{ questions: { question: string; ideal_answer: string }[] }> {
  const res = await client.post('/interviews/generate-email', { prompt });
  const data = res.data;
  const parsed = typeof data === 'string' ? JSON.parse(data) : (data?.body ? JSON.parse(data.body) : data);
  return parsed;
}

export async function getApplicationResume(applicationId: string): Promise<{ url: string; filename: string }> {
  const res = await client.get(`/candidate/resume/access/application/${applicationId}`);
  return res.data;
}

export async function getCandidateForRecruiter(candidateId: string, applicationId: string) {
  const res = await client.get(`/candidate/candidate/${candidateId}`, {
    params: { application_id: applicationId },
  });
  return res.data;
}
