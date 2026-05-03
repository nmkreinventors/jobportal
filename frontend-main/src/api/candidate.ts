import client from './client';
import { CandidateProfile, CandidateAnalytics } from '../types';

// ── field-name normaliser ─────────────────────────────────────────────────────
// The backend uses different field names than the frontend CandidateProfile type.
// Backend → Frontend mapping:
//   current_location  → location
//   profile_summary   → summary
//   resume_headline   → headline
//   total_experience  → experience_years
//   visibility        → is_public (boolean)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normaliseProfile(raw: any): CandidateProfile {
  return {
    full_name:        raw.full_name ?? '',
    email:            raw.email ?? '',
    phone_number:     raw.phone_number,
    location:         raw.current_location,
    headline:         raw.resume_headline,
    summary:          raw.profile_summary,
    experience_years: raw.total_experience,
    profile_picture:  raw.profile_picture,
    profile_picture_url: raw.profile_picture_url,
    is_public:        raw.visibility === 'public',
    linkedin_url:     raw.linkedin_url,
    github_url:       raw.github_url,
    portfolio_url:    raw.portfolio_url,
    youtube_url:      raw.youtube_url,
    blog_url:         raw.blog_url,
    skills:           [],
    education:        [],
    experience:       [],
    projects:         [],
    certifications:   raw.certifications_data ?? [],
  };
}

export async function getCandidateProfile(): Promise<CandidateProfile> {
  // Fetch base profile + nested data in parallel.
  const [profileRes, skillsRes, eduRes, expRes, projRes] = await Promise.allSettled([
    client.get('/candidate/profile'),
    client.get('/candidate/skills'),
    client.get('/candidate/education'),
    client.get('/candidate/experience'),
    client.get('/candidate/projects'),
  ]);

  const raw = profileRes.status === 'fulfilled' ? profileRes.value.data : {};
  const profile = normaliseProfile(raw);

  if (skillsRes.status === 'fulfilled') {
    const skillData = Array.isArray(skillsRes.value.data) ? skillsRes.value.data : [];
    // Backend returns [{skill: {name, id}, proficiency, years_of_experience}]
    profile.skills = skillData.map((s: { skill?: { name: string; id: string }; name?: string; proficiency?: string }) => ({
      id:         s.skill?.id,
      name:       s.skill?.name ?? s.name ?? '',
      proficiency: s.proficiency,
    }));
  }

  if (eduRes.status === 'fulfilled') {
    profile.education = Array.isArray(eduRes.value.data) ? eduRes.value.data : [];
  }

  if (expRes.status === 'fulfilled') {
    profile.experience = Array.isArray(expRes.value.data) ? expRes.value.data : [];
  }

  if (projRes.status === 'fulfilled') {
    profile.projects = Array.isArray(projRes.value.data) ? projRes.value.data : [];
  }

  return profile;
}

export async function updateBasicInfo(payload: Partial<CandidateProfile>) {
  // Map frontend field names → backend field names.
  const backendPayload: Record<string, unknown> = {};
  if (payload.location         !== undefined) backendPayload.current_location  = payload.location;
  if (payload.headline         !== undefined) backendPayload.resume_headline    = payload.headline;
  if (payload.summary          !== undefined) backendPayload.profile_summary    = payload.summary;
  if (payload.experience_years !== undefined) backendPayload.total_experience   = payload.experience_years;
  if (payload.phone_number     !== undefined) backendPayload.phone_number       = payload.phone_number;
  if (payload.linkedin_url     !== undefined) backendPayload.linkedin_url       = payload.linkedin_url;
  if (payload.github_url       !== undefined) backendPayload.github_url         = payload.github_url;
  if (payload.portfolio_url    !== undefined) backendPayload.portfolio_url      = payload.portfolio_url;
  if (payload.youtube_url      !== undefined) backendPayload.youtube_url        = payload.youtube_url;
  if (payload.blog_url         !== undefined) backendPayload.blog_url           = payload.blog_url;
  return client.put('/candidate/profile', backendPayload);
}

export async function updateSkills(skills: { name: string; proficiency?: string }[]) {
  return client.put('/candidate/skills', skills);
}

export async function updateEducation(education: unknown[]) {
  return client.put('/candidate/education', education);
}

export async function updateExperience(experience: unknown[]) {
  return client.put('/candidate/experience', experience);
}

export async function updateProjects(projects: unknown[]) {
  return client.put('/candidate/projects', projects);
}

export async function updateCertifications(certs: unknown[]) {
  return client.put('/candidate/certifications', certs);
}

export async function updateResumeHeadline(headline: string) {
  return client.put('/candidate/headline', null, { params: { headline } });
}

export async function uploadProfilePicture(file: File) {
  const form = new FormData();
  form.append('file', file);
  return client.post('/candidate/profile-picture', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export async function setProfileVisibility(isPublic: boolean) {
  // Backend uses visibility:'public'/'private' on the profile update endpoint.
  return client.put('/candidate/profile', { visibility: isPublic ? 'public' : 'private' });
}

export async function getProfileAnalytics(): Promise<CandidateAnalytics> {
  const res = await client.get<CandidateAnalytics>('/candidate/profile-analytics');
  return res.data;
}

export async function getPublicProfile(username: string) {
  const res = await client.get(`/candidate/public/${username}`);
  return res.data;
}
