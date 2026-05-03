import client from './client';
import { Resume } from '../types';

export async function uploadResume(file: File) {
  const form = new FormData();
  form.append('file', file);
  return client.post('/resume/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export async function getMyResumes(): Promise<{ resumes: Resume[] }> {
  const res = await client.get('/resume/my-resumes');
  return res.data;
}

export async function getResumeAccessUrl(resumeId: string): Promise<string> {
  const res = await client.get<{ url: string }>(`/resume/access/${resumeId}`);
  return res.data.url;
}

export async function setResumeAsPrimary(resumeId: string) {
  return client.post(`/resume/set-primary/${resumeId}`);
}

export async function renameResume(resumeId: string, name: string) {
  return client.patch(`/resume/rename/${resumeId}`, null, {
    params: { name },
  });
}

export async function deleteResume(resumeId: string) {
  return client.delete(`/resume/delete/${resumeId}`);
}
