import client from './client';
import { AuthUser } from '../types';

export async function completeLogin(idToken: string): Promise<AuthUser> {
  const res = await client.post<AuthUser>(
    '/auth/complete-login',
    {},
    { headers: { Authorization: `Bearer ${idToken}` } },
  );
  return res.data;
}

export async function registerCandidate(payload: {
  full_name: string;
  email: string;
  phone_number?: string;
  password: string;
  role?: string;
}) {
  return client.post('/auth/register', payload);
}

export async function registerRecruiter(payload: {
  full_name: string;
  email: string;
  phone_number?: string;
  password: string;
  company_name: string;
  company_website?: string;
  company_location: string;
  industry: string;
  designation: string;
}) {
  return client.post('/auth/register/recruiter', payload);
}
