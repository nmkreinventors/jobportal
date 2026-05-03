// ─── Auth ────────────────────────────────────────────────────────────────────
export type Role = 'user' | 'recruiter' | 'admin';

export interface AuthUser {
  user_id: string;
  role: Role;
  recruiter_id?: string;
  full_name?: string;
  email?: string;
  id_token: string;
  access_token: string;
}

// ─── Jobs ────────────────────────────────────────────────────────────────────
export type EmploymentType = 'Full-time' | 'Part-time' | 'Contract' | 'Internship';

export interface Job {
  id: string;
  job_id?: string;
  title: string;
  company_name: string;
  location: string;
  employment_type: EmploymentType;
  min_experience: number;
  max_experience: number;
  salary_min: number;
  salary_max: number;
  skills: string[];
  description?: string;
  description_file_key?: string;
  is_active: boolean;
  recruiter_id?: string;
}

export interface JobPayload {
  title: string;
  location: string;
  employment_type: EmploymentType;
  min_experience: number;
  max_experience: number;
  salary_min: number;
  salary_max: number;
  skills: string[];
  description?: string | null;
  description_file_key?: string | null;
}

// ─── Applications ────────────────────────────────────────────────────────────
export type ApplicationStatus =
  | 'applied'
  | 'shortlisted'
  | 'interview'
  | 'offered'
  | 'rejected';

export interface InterviewRound {
  interview_id: string;
  round_number: number;
  interview_type: 'online' | 'offline' | 'telephone';
  scheduled_at?: string;
  status: 'scheduled' | 'rescheduled' | 'completed' | 'cancelled';
  meeting_link?: string;
  location?: string;
  notes?: string;
  feedback?: string;
  completed_at?: string;
  created_at?: string;
  interviewers: { id: string; name: string; email?: string }[];
}

export interface Application {
  application_id: string;
  job_id: string;
  job_title: string;
  company_name: string;
  applied_at: string;
  status: ApplicationStatus;
  candidate_id?: string;
  candidate_name?: string;
  candidate_email?: string;
  candidate_phone?: string;
  assigned_recruiter_name?: string;
  scheduled_at?: string;
  recruiter_notes?: string;
  ai_score?: number;
  ai_score_reason?: string;
  ai_strengths?: string[] | string;
  ai_gaps?: string[] | string;
  ai_overall_assessment?: string;
  interview_rounds?: InterviewRound[];
}

// ─── Questions ───────────────────────────────────────────────────────────────
export type FieldType = 'text' | 'textarea' | 'select' | 'boolean';

export interface ApplicationQuestion {
  id: string;
  question_text: string;
  field_type: FieldType;
  options?: string[];
  is_required: boolean;
  order_index: number;
}

export interface QuestionPayload {
  question_text: string;
  field_type: FieldType;
  options?: string[] | null;
  is_required: boolean;
  order_index: number;
}

// ─── Resume ──────────────────────────────────────────────────────────────────
export interface Resume {
  resume_id: string;
  filename: string;
  display_name?: string;
  uploaded_at: string;
  tags?: string;
  share_count: number;
  is_primary: boolean;
}

// ─── Candidate Profile ───────────────────────────────────────────────────────
export interface Skill {
  id?: string;
  name: string;
  proficiency?: string;
}

export interface Education {
  id?: string;
  institution: string;
  degree: string;
  field_of_study?: string;
  start_year: number;
  end_year?: number;
  grade?: string;
}

export interface Experience {
  id?: string;
  company_name: string;
  role: string;
  start_date: string;
  end_date?: string;
  is_current: boolean;
  description?: string;
}

export interface Project {
  id?: string;
  title: string;
  description?: string;
  project_url?: string;
  tech_stack?: string;
}

export interface Certification {
  id?: string;
  name: string;
  issuer?: string;
  issued_date?: string;
  cert_url?: string;
}

export interface CandidateProfile {
  full_name: string;
  email: string;
  phone_number?: string;
  location?: string;
  headline?: string;
  summary?: string;
  experience_years?: number;
  profile_picture?: string;
  profile_picture_url?: string;
  is_public?: boolean;
  linkedin_url?: string;
  github_url?: string;
  portfolio_url?: string;
  youtube_url?: string;
  blog_url?: string;
  skills: Skill[];
  education: Education[];
  experience: Experience[];
  projects: Project[];
  certifications: Certification[];
}

// ─── Analytics ───────────────────────────────────────────────────────────────
export interface CandidateAnalytics {
  profile_views: number;
  total_applications: number;
  profile_score: number;
  saved_jobs: number;
  application_breakdown: {
    applied: number;
    shortlisted: number;
    interview: number;
    offered: number;
    rejected: number;
  };
}

// ─── Notifications ───────────────────────────────────────────────────────────
export interface Notification {
  id: string;
  title: string;
  message: string;
  created_at: string;
  is_read: boolean;
}

// ─── Recruiter ───────────────────────────────────────────────────────────────
export interface Recruiter {
  id: string;
  full_name: string;
  email: string;
}

export interface Interviewer {
  id: string;
  name: string;
  email: string;
}

// ─── Recruiter Analytics ─────────────────────────────────────────────────────
export interface AppPerJob {
  job_id: string;
  job_title: string;
  applications: number;
}

export interface StatusSummary {
  [key: string]: number;
}

export interface UpcomingInterview {
  candidate_name: string;
  job_title: string;
  scheduled_at: string;
  interview_type: string;
}
