# NMK Recruitment Portal — Complete Project Documentation

> **Audience:** Someone with zero prior knowledge of this codebase. Every concept is explained from first principles.
> **Covers:** Frontend (React/TypeScript), Backend (FastAPI/Python), Database (PostgreSQL), Deployment (AWS).

---

## Table of Contents

1. [High-Level Overview](#1-high-level-overview)
2. [Architecture Explanation (Beginner Mode)](#2-architecture-explanation-beginner-mode)
3. [Backend Documentation](#3-backend-documentation)
4. [Database Documentation](#4-database-documentation)
5. [Frontend Documentation](#5-frontend-documentation)
6. [File-by-File Explanation](#6-file-by-file-explanation)
7. [Execution Flow](#7-execution-flow)
8. [Tech Stack Deep Dive](#8-tech-stack-deep-dive)
9. [Setup & Run Instructions](#9-setup--run-instructions)
10. [Defect Fixing Guide](#10-defect-fixing-guide)
11. [Feature Development Guide](#11-feature-development-guide)
12. [Diagrams](#12-diagrams)
13. [Glossary](#13-glossary)

---

## 1. High-Level Overview

### What Is This Project?

The NMK Recruitment Portal is a web application that connects **job candidates** with **recruiters**. Think of it like a private LinkedIn/Indeed that NMK Global runs internally.

**Three types of users:**

| Role | What They Do |
|------|-------------|
| **Candidate (user)** | Create a profile, upload resumes, search jobs, apply, track applications, schedule interviews |
| **Recruiter** | Post jobs, review applications, score candidates with AI, schedule interviews, assign work to teammates |
| **Admin** | View company-wide analytics, assign applications across the team |

### What Did It Replace?

The old system was built with **Streamlit** (a Python library for quick data-science dashboards). It was functional but slow and hard to extend. The new system is a proper web application with:

- A **React** frontend (the visual interface in the browser)
- A **FastAPI** backend (the server that handles data and business logic)
- A **PostgreSQL** database (where all data is permanently stored)
- **AWS services** (for file storage, authentication, email, and hosting)

---

## 2. Architecture Explanation (Beginner Mode)

### The Three-Tier Model

Imagine a restaurant:

```
CUSTOMER (Browser)  -->  WAITER (Backend API)  -->  KITCHEN (Database)
```

In this project:

- **Customer = Browser** running the React app. The user clicks buttons, fills forms. The browser shows them information.
- **Waiter = FastAPI Backend** running on a server. It receives requests from the browser, checks that the user is logged in and allowed to do what they want, fetches or saves data, and sends a response back.
- **Kitchen = PostgreSQL Database** stores all persistent data: users, jobs, applications, resumes metadata, interview records, notifications.

### Where AWS Fits In

AWS provides several services that the backend talks to:

| AWS Service | Purpose |
|-------------|---------|
| **Cognito** | User accounts and passwords. Like a secure "login system in the cloud". The backend never stores passwords itself. |
| **S3** | File storage. Resumes and profile pictures are uploaded here. Think of it as a secure cloud drive. |
| **SES** | Email sending. When an interview is scheduled, SES sends the email. |
| **SNS** | Event broadcasting. When something important happens (application submitted), a message is published. |
| **SQS** | Email queue. SES emails can be queued here so they don't slow down the main response. |
| **CloudFront** | Content Delivery Network. Serves the React app to users around the world, fast. |
| **ECS Fargate** | Runs the backend server as a Docker container. No server to manage manually. |
| **ECR** | Stores the backend Docker image (like a container warehouse). |
| **CodeBuild / GitHub Actions** | Automatically deploys code when you push to GitHub. |

### How a Login Works (Simple Version)

1. User types email + password on the login page.
2. The **React app** sends these to **AWS Cognito** directly (not through our backend).
3. Cognito returns a **JWT token** (a long string that proves who you are).
4. The React app sends this token to **our FastAPI backend** at `/auth/complete-login`.
5. The backend verifies the token with Cognito's public keys, then looks up or creates the user in our database.
6. The backend returns the user's role and ID to the React app.
7. Every future API call includes the token in the request header. The backend checks it every time.

---

## 3. Backend Documentation

### Folder Structure

```
backend-main/
├── app/
│   ├── main.py                  # FastAPI app entry point; registers all routers
│   ├── config.py                # All configuration from environment variables
│   ├── db.py                    # Database connection setup (write + read replica)
│   ├── models.py                # SQLAlchemy ORM models (database tables in Python)
│   ├── schemas.py               # Pydantic schemas (request/response validation)
│   ├── auth_api.py              # Authentication: JWT validation, user sync, login endpoint
│   ├── jops_api.py              # Jobs: CRUD, search, save/unsave
│   ├── application_api.py       # Applications: apply, view, update status, AI scoring
│   ├── candidate_api.py         # Candidate profile: CRUD for all profile sections
│   ├── resume_api.py            # Resumes: upload, list, rename, set primary, delete
│   ├── recruiter_api.py         # Recruiter profile: read/update, photo upload
│   ├── interview_api.py         # Interviews: schedule, reschedule, cancel, feedback, slots
│   ├── admin_api.py             # Admin/analytics: statistics, auto-assign
│   ├── job_application_forms_api.py  # Custom job application form questions
│   ├── job_description_api.py   # AI-generated job descriptions
│   ├── job_share_api.py         # Share jobs between recruiters
│   ├── interviewer_api.py       # Manage interviewer contacts
│   ├── notification_api.py      # Notifications: list and mark read
│   ├── notification_utils.py    # Helper to create notifications in DB
│   ├── notification_publisher.py # Publish events to AWS SNS
│   ├── skills_api.py            # Skills autocomplete search
│   ├── email_utils.py           # Email sending via SES (or SQS queue)
│   ├── email_templates.py       # Email subject/body templates
│   ├── pdf_text.py              # Extract text from PDF resume files
│   ├── calendar_utils.py        # Generate .ics calendar invite files
│   └── utils/
│       ├── aws.py               # Lazy-loaded boto3 clients (S3, SES, SNS, SQS)
│       ├── s3.py                # S3 upload/delete/presigned URL helpers
│       ├── cache.py             # TTLCache for in-process caching
│       └── queue.py             # SQS email queue helpers
├── requirements.txt             # Python package dependencies
├── requirements-dev.txt         # Dev-only packages (testing, linting)
├── docker-compose.yml           # Local dev environment (DB, Redis, PgBouncer, API)
├── Dockerfile                   # How to build the backend container image
├── alembic/                     # Database migration files
├── .github/workflows/deploy.yml # GitHub Actions CI/CD pipeline
└── .env.example                 # Template for environment variables
```

### How the App Starts

**File:** `app/main.py`

When the server starts:

1. Creates a FastAPI application.
2. Configures rate limiting (max 200 requests per minute per IP, using Redis).
3. Sets up CORS (allows the React app to talk to this server).
4. Registers 13 API routers (each router handles one area like jobs, applications, etc.).
5. Runs idempotent database migrations (adds any missing columns safely).
6. Merges companies that have the same email domain to avoid duplicates.
7. Starts listening for requests on port 8000.

### Authentication System

**File:** `app/auth_api.py`

**How JWT verification works:**

AWS Cognito signs tokens using RSA keys. The backend downloads the public keys from Cognito's JWKS endpoint and uses them to verify that a token was really issued by Cognito and wasn't tampered with.

To avoid downloading the keys on every request (slow), they are cached:
- **Redis cache**: Shared across all server instances (ECS tasks). Good for production.
- **In-process TTLCache**: Fallback when Redis is unavailable. Valid for 1 hour.

**Key endpoints:**

| Method | Path | Description |
|--------|------|-------------|
| POST | `/auth/complete-login` | Call after Cognito login. Creates/syncs user in our DB. Returns role. |
| POST | `/auth/forgot-password` | Trigger Cognito forgot-password flow. |
| POST | `/auth/confirm-reset-password` | Confirm new password with the code from email. |

**Dependency helpers used in route functions:**

```python
get_current_user(db, token)       # Returns User; raises 401 if invalid token
get_current_candidate(db, token)  # Returns User; raises 403 if not a candidate
get_current_recruiter(db, token)  # Returns User; raises 403 if not a recruiter
```

### API Endpoints — Complete Reference

#### Jobs (`/jobs`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/jobs/` | Recruiter | Create a new job posting |
| GET | `/jobs/` | Public | List all active jobs |
| GET | `/jobs/search` | Public | Search jobs by keyword, location, experience |
| GET | `/jobs/my` | Recruiter | Get recruiter's own jobs |
| GET | `/jobs/dashboard` | Recruiter | Dashboard stats: owned/shared jobs, counts |
| GET | `/jobs/saved` | Candidate | Get IDs of jobs the candidate saved |
| GET | `/jobs/{job_id}` | Public | Get a single job by ID |
| PUT | `/jobs/{job_id}` | Recruiter | Update a job |
| DELETE | `/jobs/{job_id}` | Recruiter | Soft-delete (archive) a job |
| DELETE | `/jobs/{job_id}/permanent` | Recruiter | Hard-delete a job and all its data |
| PUT | `/jobs/{job_id}/unarchive` | Recruiter | Restore an archived job |
| POST | `/jobs/{job_id}/save` | Candidate | Save/bookmark a job |
| DELETE | `/jobs/{job_id}/save` | Candidate | Unsave a job |

**Example: Create a Job**

Request body:
```json
{
  "title": "Senior Python Developer",
  "description": "We need an expert...",
  "location": "Bangalore",
  "min_experience": 3,
  "max_experience": 7,
  "salary_min": 1200000,
  "salary_max": 2000000,
  "employment_type": "full-time"
}
```

#### Applications (`/applications`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/applications/apply` | Candidate | Apply for a job (with resume + form answers) |
| GET | `/applications/my` | Candidate | List my applications |
| GET | `/applications/job/{job_id}` | Recruiter | View all applicants for a job |
| GET | `/applications/assigned` | Recruiter | Get applications assigned to me |
| PUT | `/applications/{id}/status` | Recruiter | Update application status |
| PUT | `/applications/{id}/reassign` | Recruiter | Assign to a different recruiter |
| PUT | `/applications/{id}/candidate-notes` | Candidate | Save personal notes |
| PUT | `/applications/{id}/recruiter-notes` | Recruiter | Save recruiter scratch-pad notes |
| POST | `/applications/{id}/ai-score` | Recruiter | Request AI scoring of candidate vs. job |
| DELETE | `/applications/{id}/withdraw` | Candidate | Withdraw an application |
| DELETE | `/applications/{job_id}/permanent` | Recruiter | Permanently delete a job (cascades) |

**Application Status Values:**
`applied` → `shortlisted` → `interview` → `offered` → `hired` or `rejected` or `withdrawn`

**AI Scoring:** The system builds a prompt containing the candidate's profile text, resume content (extracted from PDF), and job description. It sends this to an AWS Lambda (which calls an LLM). The result includes a score 0-100, strengths, gaps, and an overall assessment. Results are cached in the database.

#### Candidate Profile (`/candidate`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/candidate/profile` | Candidate | Create/update basic profile |
| GET | `/candidate/profile` | Candidate | Get own profile |
| GET | `/candidate/profile/{username}` | Public | Get public profile by username |
| PUT | `/candidate/profile/picture` | Candidate | Upload profile picture |
| GET | `/candidate/education` | Candidate | List education entries |
| POST | `/candidate/education` | Candidate | Add education entry |
| PUT | `/candidate/education/{id}` | Candidate | Update education entry |
| DELETE | `/candidate/education/{id}` | Candidate | Delete education entry |
| GET | `/candidate/experience` | Candidate | List work experience |
| POST | `/candidate/experience` | Candidate | Add experience |
| PUT | `/candidate/experience/{id}` | Candidate | Update experience |
| DELETE | `/candidate/experience/{id}` | Candidate | Delete experience |
| GET/POST/PUT/DELETE | `/candidate/skills` | Candidate | Manage skills |
| GET/POST/PUT/DELETE | `/candidate/projects` | Candidate | Manage projects |
| GET | `/candidate/analytics` | Candidate | Profile view stats, application pipeline |
| GET | `/candidate/profile-completion` | Candidate | % completion of profile |
| GET | `/candidate/saved-jobs` | Candidate | List saved jobs with full details |

#### Resumes (`/resume`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/resume/upload` | Candidate | Upload PDF/Word resume (max 5MB, max 5 files) |
| GET | `/resume/my-resumes` | Candidate | List all resumes with metadata |
| GET | `/resume/access/{id}` | Candidate | Get pre-signed S3 URL to view/download |
| PATCH | `/resume/rename/{id}` | Candidate | Rename display name |
| PATCH | `/resume/tags/{id}` | Candidate | Update tags |
| POST | `/resume/set-primary/{id}` | Candidate | Mark a resume as primary |
| DELETE | `/resume/delete/{id}` | Candidate | Delete from S3 and database |

#### Interviews (`/interviews`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/interviews/rounds/{application_id}` | Recruiter | List all interview rounds |
| POST | `/interviews/schedule` | Recruiter | Schedule a new interview round |
| PUT | `/interviews/update/{interview_id}` | Recruiter | Edit interview details |
| PUT | `/interviews/reschedule/{application_id}` | Recruiter | Reschedule latest interview (legacy) |
| PUT | `/interviews/feedback/{interview_id}` | Recruiter | Save interview feedback |
| PUT | `/interviews/complete/{interview_id}` | Recruiter | Mark interview complete |
| PUT | `/interviews/cancel/{application_id}` | Recruiter | Cancel latest interview |
| PUT | `/interviews/cancel-round/{interview_id}` | Recruiter | Cancel a specific round |
| PUT | `/interviews/cancel-by-candidate/{application_id}` | Candidate | Cancel own interview |
| POST | `/interviews/generate-email` | Recruiter | AI-generated interview email (proxy to Lambda) |
| POST | `/interviews/slots/{interview_id}` | Recruiter | Add time slot options for candidate to pick |
| GET | `/interviews/slots/{application_id}` | Candidate | View available slots |
| PUT | `/interviews/slots/select/{slot_id}` | Candidate | Select a time slot |

**Scheduling Modes:**
- **Direct**: Recruiter picks the exact datetime. Confirmation email sent immediately.
- **Slots**: Recruiter offers multiple time windows. Candidate picks one from the portal.

When an interview is scheduled, the system:
1. Creates an Interview record in the DB
2. Sends in-app notifications
3. Generates a `.ics` calendar file (works in Google Calendar, Outlook, Apple Calendar)
4. Emails the calendar invite to the candidate and all interviewers (via AWS SES)

#### Admin / Analytics (`/admin`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/admin/applications-per-job` | Recruiter | Count of applications per job (all company jobs) |
| GET | `/admin/recruiter/applications-per-job` | Recruiter | Same, filtered to recruiter's own + shared jobs |
| GET | `/admin/application-status-summary` | Recruiter | Count by status for recruiter's jobs |
| GET | `/admin/upcoming-interviews` | Recruiter | Upcoming interviews sorted by date |
| GET | `/admin/recent-resumes` | Recruiter | Most recently uploaded resumes |
| GET | `/admin/candidates-needing-action` | Recruiter | Applications stuck in applied/shortlisted |
| GET | `/admin/job-performance` | Recruiter | Per-job application counts |
| GET | `/admin/recruiters` | Recruiter | List all recruiters in same company |
| POST | `/admin/assign-applications` | Recruiter | Bulk assign applications to recruiters |
| POST | `/admin/auto-assign/{job_id}` | Recruiter | Round-robin auto-assignment |
| PUT | `/admin/assign-application/{id}` | Recruiter | Assign a single application |

#### Other Endpoints

| Router | Path Prefix | Key Endpoints |
|--------|-------------|---------------|
| Recruiter Profile | `/recruiter` | `GET/PUT /recruiter/profile`, `POST /recruiter/profile-picture` |
| Notifications | `/notifications` | `GET /notifications/`, `PUT /notifications/{id}/read` |
| Skills | `/skills` | `GET /skills?search=python` (autocomplete) |
| Job Forms | `/jobs/{id}/application-form` | `POST/GET` custom form questions |
| Job Sharing | `/job-shares` | Share a job with another recruiter; view shared jobs |
| Interviewers | `/interviewers` | Manage list of interview panel members |
| Job Descriptions | `/job-descriptions` | AI-generated job description content |
| Health | `/health` | Always returns `{"status": "ok"}` — used by load balancer |

### Error Handling

The backend uses standardised HTTP status codes:

| Code | Meaning | When It Happens |
|------|---------|-----------------|
| 200 | OK | Successful GET/PUT |
| 201 | Created | Successful POST (new resource created) |
| 204 | No Content | Successful DELETE |
| 400 | Bad Request | Invalid input (e.g., duplicate application, wrong file type) |
| 401 | Unauthorized | Missing or expired JWT token |
| 403 | Forbidden | Authenticated but wrong role or doesn't own the resource |
| 404 | Not Found | Resource ID doesn't exist |
| 429 | Too Many Requests | Rate limit exceeded (200 req/min) |
| 500 | Server Error | Unexpected exception — check server logs |
| 502 | Bad Gateway | External service (AI Lambda, SES) failed |
| 504 | Gateway Timeout | External service took too long |

**Global error handler** in `main.py` catches unhandled exceptions and returns `{"detail": "Internal server error"}` with status 500, and logs the full traceback.

### Rate Limiting

Configured in `main.py` using SlowAPI with Redis as the backend store:

```python
@limiter.limit("200/minute")
```

All routes share this global limit per IP address. Redis stores the counters so all ECS task replicas share a single rate-limit counter.

### Background Tasks

Many operations that would be slow (email sending, SNS publishing) are handled with FastAPI's `BackgroundTasks`. This means:

1. The HTTP request returns immediately with a success response.
2. The slow task runs after the response is sent, in the same process.

Example: When an interview is scheduled, the email with the `.ics` attachment is sent in the background. The recruiter doesn't wait for the email to send before getting a "success" response.

---

## 4. Database Documentation

### Database Engine

**PostgreSQL 16** — a powerful, open-source relational database. Run locally via Docker. In production, run as AWS RDS or in the ECS network.

**PgBouncer** sits between the app and PostgreSQL. It acts as a connection pool manager, allowing many application workers to share a smaller number of actual database connections efficiently. Configured in transaction mode with 25 connections.

**Read Replica**: The backend has two database connections:
- `get_db()` — connects to the **primary** (write + read)
- `get_read_db()` — connects to a **read replica** (read-only, reduces load on primary)

### All Database Tables

#### `users`

Stores all user accounts regardless of role.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | Primary key |
| `cognito_sub` | VARCHAR | Unique ID from AWS Cognito. Links DB record to Cognito account. |
| `email` | VARCHAR | Unique. Used for login. |
| `full_name` | VARCHAR | Display name |
| `phone_number` | VARCHAR | Optional |
| `role` | ENUM | `user`, `recruiter`, `admin` |
| `is_active` | BOOLEAN | Default true. Can disable accounts. |
| `created_at` | TIMESTAMP | Auto-set on insert |
| `updated_at` | TIMESTAMP | Auto-set on update |

**Relationships:** One user → one `candidate_profile` OR one `recruiter` (depending on role).

**Example record:**
```
id: "550e8400-e29b-41d4-a716-446655440000"
email: "jane@example.com"
full_name: "Jane Smith"
role: "user"
cognito_sub: "ap-south-1_abc123|xyz789"
```

#### `candidate_profiles`

One row per candidate. Linked to `users`.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | Primary key |
| `user_id` | UUID FK | Links to `users.id` |
| `username` | VARCHAR | Unique public handle for public profile URL |
| `resume_headline` | TEXT | Short tagline (e.g., "Full Stack Developer") |
| `profile_summary` | TEXT | Longer bio |
| `current_location` | VARCHAR | City/country |
| `total_experience` | INTEGER | Years of experience |
| `profile_picture` | VARCHAR | S3 key for profile photo |
| `is_public` | BOOLEAN | Controls public profile visibility |
| `profile_views` | INTEGER | View counter |
| `created_at` | TIMESTAMP | |
| `updated_at` | TIMESTAMP | |

#### `candidate_educations`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | PK |
| `candidate_id` | UUID FK | → `candidate_profiles.id` |
| `institution` | VARCHAR | School/university name |
| `degree` | VARCHAR | e.g., "Bachelor of Engineering" |
| `field_of_study` | VARCHAR | e.g., "Computer Science" |
| `start_year` | INTEGER | |
| `end_year` | INTEGER | NULL if currently studying |
| `grade` | VARCHAR | Optional GPA or percentage |

#### `candidate_experiences`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | PK |
| `candidate_id` | UUID FK | → `candidate_profiles.id` |
| `company_name` | VARCHAR | Employer name |
| `role` | VARCHAR | Job title held |
| `start_date` | DATE | |
| `end_date` | DATE | NULL if current job |
| `is_current` | BOOLEAN | |
| `description` | TEXT | Responsibilities and achievements |

#### `candidate_projects`

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | PK |
| `candidate_id` | UUID FK | |
| `title` | VARCHAR | Project name |
| `description` | TEXT | What the project does |
| `tech_stack` | VARCHAR | Technologies used |
| `link` | VARCHAR | Optional GitHub/live URL |
| `start_date` | DATE | |
| `end_date` | DATE | |

#### `skills`

Master list of skills.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | PK |
| `name` | VARCHAR | Unique. e.g., "Python", "React", "PostgreSQL" |

#### `candidate_skills`

Junction table: which candidates have which skills.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | PK |
| `candidate_id` | UUID FK | |
| `skill_id` | UUID FK | |
| `proficiency_level` | VARCHAR | e.g., "beginner", "intermediate", "expert" |
| `years_of_experience` | INTEGER | |

#### `companies`

One row per employer. Recruiters from the same company share one Company record.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | PK |
| `name` | VARCHAR | Company name |
| `industry` | VARCHAR | |
| `website` | VARCHAR | |
| `location` | VARCHAR | |
| `email_domain` | VARCHAR | Used to auto-merge companies with same email domain |

#### `recruiters`

One row per recruiter user.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | PK |
| `user_id` | UUID FK | → `users.id` |
| `company_id` | UUID FK | → `companies.id` |
| `designation` | VARCHAR | Job title (e.g., "HR Manager") |
| `bio` | TEXT | Optional recruiter bio |
| `linkedin_url` | VARCHAR | |
| `profile_picture` | VARCHAR | S3 key |

#### `jobs`

One row per job posting.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | PK |
| `recruiter_id` | UUID FK | Who created it |
| `company_id` | UUID FK | Which company |
| `title` | VARCHAR | Job title |
| `description` | TEXT | Full job description |
| `location` | VARCHAR | |
| `min_experience` | INTEGER | Years |
| `max_experience` | INTEGER | Years |
| `salary_min` | INTEGER | Annual, in local currency |
| `salary_max` | INTEGER | |
| `employment_type` | VARCHAR | "full-time", "part-time", "contract", "freelance" |
| `status` | ENUM | `open`, `closed`, `draft` |
| `is_active` | BOOLEAN | False = archived (soft delete) |
| `created_at` | TIMESTAMP | |

#### `job_skills`

Junction table: required skills per job.

| Column | Type |
|--------|------|
| `id` | UUID |
| `job_id` | UUID FK |
| `skill_id` | UUID FK |

#### `applications`

The central table connecting candidates to jobs.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | PK |
| `job_id` | UUID FK | |
| `candidate_id` | UUID FK | → `candidate_profiles.id` |
| `resume_id` | UUID FK | Which resume was submitted |
| `status` | ENUM | See status values below |
| `applied_at` | TIMESTAMP | Auto-set |
| `viewed_at` | TIMESTAMP | When recruiter first opened it |
| `recruiter_notes` | TEXT | Recruiter's private notes |
| `candidate_notes` | TEXT | Candidate's personal notes |
| `assigned_recruiter_id` | UUID FK | Which recruiter is handling this |
| `assigned_by` | UUID FK | Which user made the assignment |
| `assigned_at` | TIMESTAMP | |
| `ai_score` | FLOAT | 0-100 match score from AI |
| `ai_score_reason` | TEXT | AI overall assessment text |
| `ai_strengths` | TEXT | JSON array of strength strings |
| `ai_gaps` | TEXT | JSON array of gap strings |
| `ai_overall_assessment` | TEXT | Summary paragraph |

**Status ENUM values:**
`applied`, `shortlisted`, `interview`, `offered`, `hired`, `rejected`, `withdrawn`

#### `resumes`

Metadata for uploaded resume files. The actual file is in S3.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | PK |
| `candidate_id` | UUID FK | |
| `resume_s3_key` | VARCHAR | S3 object key (path in bucket) |
| `original_filename` | VARCHAR | What the user named the file |
| `display_name` | VARCHAR | User can rename; shown in UI |
| `content_type` | VARCHAR | "application/pdf" or Word MIME type |
| `file_size` | INTEGER | Bytes |
| `is_primary` | BOOLEAN | Which resume to use when not specified |
| `tags` | VARCHAR | Comma-separated user tags |
| `parsed_text` | TEXT | Extracted text from PDF (for AI scoring) |
| `share_count` | INTEGER | How many times the presigned URL was generated |
| `last_accessed_at` | TIMESTAMP | |
| `uploaded_at` | TIMESTAMP | |

#### `interviews`

One row per interview round.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | PK |
| `application_id` | UUID FK | |
| `round_number` | INTEGER | 1, 2, 3... |
| `interview_type` | VARCHAR | "video", "phone", "in-person", "technical" |
| `scheduled_at` | TIMESTAMP | Null if slots mode (candidate hasn't picked yet) |
| `status` | VARCHAR | "scheduled", "rescheduled", "completed", "cancelled" |
| `meeting_link` | VARCHAR | Zoom/Teams URL |
| `location` | VARCHAR | Physical location for in-person |
| `notes` | TEXT | Recruiter's internal notes |
| `feedback` | TEXT | Post-interview feedback |
| `completed_at` | TIMESTAMP | |
| `created_at` | TIMESTAMP | |

#### `interviewers`

List of people who conduct interviews (not necessarily system users).

| Column | Type |
|--------|------|
| `id` | UUID |
| `name` | VARCHAR |
| `email` | VARCHAR |
| `phone` | VARCHAR |
| `designation` | VARCHAR |

#### `interview_interviewers`

Junction: which interviewers are assigned to which interview.

| Column | Type |
|--------|------|
| `interview_id` | UUID FK |
| `interviewer_id` | UUID FK |

#### `interview_slots`

Time slot options offered to candidate (when not using direct scheduling).

| Column | Type |
|--------|------|
| `id` | UUID |
| `interview_id` | UUID FK |
| `start_time` | TIMESTAMP |
| `end_time` | TIMESTAMP |
| `is_selected` | BOOLEAN |

#### `notifications`

In-app notification messages.

| Column | Type |
|--------|------|
| `id` | UUID |
| `user_id` | UUID FK |
| `title` | VARCHAR |
| `message` | TEXT |
| `is_read` | BOOLEAN |
| `created_at` | TIMESTAMP |

#### `saved_jobs`

Jobs bookmarked by candidates.

| Column | Type |
|--------|------|
| `id` | UUID |
| `candidate_id` | UUID FK |
| `job_id` | UUID FK |
| `saved_at` | TIMESTAMP |

#### `profile_views`

Tracks who viewed which candidate profiles and when.

| Column | Type |
|--------|------|
| `id` | UUID |
| `profile_id` | UUID FK |
| `viewed_by_ip` | VARCHAR |
| `viewed_at` | TIMESTAMP |

#### `job_application_questions`

Custom questions added by recruiter for a specific job.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID | |
| `job_id` | UUID FK | |
| `question_text` | TEXT | |
| `field_type` | VARCHAR | "text", "textarea", "select", "boolean" |
| `options` | TEXT | JSON array for select field options |
| `is_required` | BOOLEAN | |
| `order` | INTEGER | Display order |

#### `job_application_answers`

Answers submitted by candidates.

| Column | Type |
|--------|------|
| `id` | UUID |
| `application_id` | UUID FK |
| `question_id` | UUID FK |
| `answer` | TEXT |

#### `job_shares`

Records of job sharing between recruiters.

| Column | Type |
|--------|------|
| `id` | UUID |
| `job_id` | UUID FK |
| `shared_by_recruiter_id` | UUID FK |
| `shared_with_recruiter_id` | UUID FK |
| `shared_at` | TIMESTAMP |

#### `application_assignment_history`

Audit log of assignment changes.

| Column | Type |
|--------|------|
| `id` | UUID |
| `application_id` | UUID FK |
| `assigned_by` | UUID FK |
| `assigned_to` | UUID FK |
| `assigned_at` | TIMESTAMP |

### Table Relationships (Summary)

```
users (1) ──── (1) candidate_profiles
users (1) ──── (1) recruiters
recruiters (N) ── (1) companies
jobs (N) ──── (1) recruiters
jobs (N) ──── (1) companies
applications (N) ── (1) jobs
applications (N) ── (1) candidate_profiles
applications (N) ── (1) resumes
applications (1) ── (N) interviews
interviews (N) ── (N) interviewers  [via interview_interviewers]
interviews (1) ── (N) interview_slots
candidate_profiles (N) ── (N) skills  [via candidate_skills]
jobs (N) ── (N) skills  [via job_skills]
```

### Database Migrations

Alembic manages schema changes. The `main.py` also runs a set of idempotent `ADD COLUMN IF NOT EXISTS` SQL statements on startup so the app can add columns without a formal migration when needed in development.

For production, always use Alembic migrations:

```bash
# Generate a new migration after changing models.py
alembic revision --autogenerate -m "add column X to table Y"

# Apply pending migrations
alembic upgrade head

# Roll back one migration
alembic downgrade -1
```

---

## 5. Frontend Documentation

### Technology Overview

The frontend is a **Single Page Application (SPA)** built with React. This means:

- The browser downloads one HTML page and one JavaScript bundle.
- All navigation between pages happens in JavaScript (no full page reload).
- Data comes from API calls to the backend.

### Folder Structure

```
frontend-main/
├── src/
│   ├── main.tsx              # React app entry point (mounts into index.html)
│   ├── App.tsx               # Route definitions and role-based access control
│   ├── types/
│   │   └── index.ts          # TypeScript interfaces for all data shapes
│   ├── context/
│   │   └── AuthContext.tsx   # Global authentication state (user, login, logout)
│   ├── utils/
│   │   ├── cognito.ts        # AWS Cognito SDK wrappers
│   │   └── tokenStore.ts     # In-memory JWT token storage
│   ├── api/
│   │   ├── client.ts         # Axios HTTP client with auth interceptors
│   │   ├── auth.ts           # Auth API calls
│   │   ├── jobs.ts           # Job API calls
│   │   ├── applications.ts   # Application API calls
│   │   ├── resume.ts         # Resume API calls
│   │   ├── candidate.ts      # Candidate profile API calls
│   │   ├── recruiter.ts      # Recruiter API calls
│   │   ├── admin.ts          # Admin analytics API calls
│   │   └── notifications.ts  # Notification API calls
│   ├── components/
│   │   ├── layout/
│   │   │   ├── Layout.tsx    # Wraps pages: Navbar + Sidebar + content
│   │   │   ├── Navbar.tsx    # Top navigation bar
│   │   │   └── Sidebar.tsx   # Left-side navigation menu
│   │   ├── ui/
│   │   │   ├── Button.tsx    # Reusable button (5 styles, loading state)
│   │   │   ├── Input.tsx     # Text input, textarea, and select dropdown
│   │   │   ├── Card.tsx      # White card container
│   │   │   ├── Badge.tsx     # Colored status pill
│   │   │   ├── Modal.tsx     # Overlay popup dialog
│   │   │   ├── Spinner.tsx   # Loading spinner
│   │   │   └── Alert.tsx     # Info/success/warning/error messages
│   │   └── shared/
│   │       ├── ProtectedRoute.tsx  # Route guard for auth + role
│   │       └── StatusBadge.tsx     # Application status colored badge
│   └── pages/
│       ├── LandingPage.tsx         # Public homepage /
│       ├── LoginPage.tsx           # Login + forgot password /login
│       ├── SignupPage.tsx          # Register + verify email /signup
│       ├── PublicProfile.tsx       # Public candidate profile /profile/:username
│       ├── Notifications.tsx       # Notification inbox /notifications
│       └── candidate/
│           ├── CandidateProfile.tsx    # Edit own profile /profile
│           ├── JobListings.tsx         # Browse and search jobs /jobs
│           ├── JobApplicationForm.tsx  # Apply for a job /jobs/apply
│           ├── MyApplications.tsx      # Track applications /applications
│           ├── ResumeUpload.tsx        # Manage resumes /resumes
│           └── ProfileAnalytics.tsx    # View profile stats /profile-analytics
│       └── recruiter/
│           ├── RecruiterDashboard.tsx  # Main recruiter workspace /recruiter/dashboard
│           ├── ApplicationFormBuilder.tsx  # Build custom job forms /recruiter/form-builder
│           ├── RecruiterAnalytics.tsx  # Analytics charts /recruiter/analytics
│           └── RecruiterProfile.tsx    # Edit recruiter profile
│       └── admin/
│           └── AdminDashboard.tsx      # Company-wide analytics /admin/dashboard
├── index.html                # Single HTML file (React mounts here)
├── package.json              # Dependencies and scripts
├── vite.config.ts            # Build tool configuration
├── tailwind.config.js        # CSS framework configuration
├── tsconfig.json             # TypeScript configuration
├── .env.example              # Environment variable template
└── buildspec.yml             # AWS CodeBuild CI/CD pipeline steps
```

### Routing and Access Control

**File:** `src/App.tsx`

Every route is either public (anyone can visit) or protected (requires login and specific role).

```
Public routes:
  /              → LandingPage
  /login         → LoginPage
  /signup        → SignupPage
  /profile/:u    → PublicProfile

Protected (any logged-in user):
  /notifications → Notifications

Protected (candidate/user role only):
  /profile            → CandidateProfile
  /profile-analytics  → ProfileAnalytics
  /jobs               → JobListings
  /jobs/apply         → JobApplicationForm
  /resumes            → ResumeUpload
  /applications       → MyApplications

Protected (recruiter role only):
  /recruiter/dashboard      → RecruiterDashboard
  /recruiter/form-builder   → ApplicationFormBuilder
  /recruiter/analytics      → RecruiterAnalytics

Protected (admin role only):
  /admin/dashboard          → AdminDashboard
```

`ProtectedRoute` in `src/components/shared/ProtectedRoute.tsx`:
- If user is not logged in → redirects to `/login`.
- If user is logged in but wrong role → shows `/unauthorized` page (403).
- If user is logged in and right role → renders the page (via `<Outlet />`).

### Authentication State

**File:** `src/context/AuthContext.tsx`

This is the "global state" for authentication. Any component can use `useAuth()` to access:

```typescript
const { user, login, logout, isRole } = useAuth();

// user contains: id, email, full_name, role, recruiter_id
// login(userData) stores user to context + sessionStorage
// logout() clears tokens and redirects to /login
// isRole('recruiter') returns true if current user is a recruiter
```

On app startup, the AuthContext runs `cognitoRefreshSession()` to silently renew the user's token if they previously logged in. This means users stay logged in across browser refreshes (until the refresh token expires, typically 30 days).

### Token Storage

**File:** `src/utils/tokenStore.ts`

Tokens (JWT) are stored in **memory** (JavaScript variables), not localStorage or cookies. This is safer against XSS attacks because JavaScript from other sources (injected scripts) cannot read memory variables.

The trade-off: if the user refreshes the page, the in-memory token is lost. The AuthContext handles this by running silent refresh on page load.

### HTTP Client

**File:** `src/api/client.ts`

All backend API calls go through a single Axios instance. It has two interceptors:

**Request interceptor**: Before every request, reads the JWT token from `tokenStore` and adds it as a header:
```
Authorization: Bearer <token>
```

**Response interceptor**: If any request gets a 401 (Unauthorized) response:
1. Pauses all in-flight requests.
2. Silently refreshes the Cognito token.
3. Retries all paused requests with the new token.
4. If refresh fails (e.g., user has been away 30+ days), logs out.

This gives the user a seamless experience even when tokens expire during a session.

### Page Documentation

#### LandingPage (`/`)

The marketing/home page shown to non-logged-in visitors. Contains:
- Hero section with "Get Started" and "Login" buttons
- Features section (for candidates and recruiters)
- How-it-works steps
- Call-to-action footer

#### LoginPage (`/login`)

Three views managed by local state:

1. **login** — Email and password fields, forgot-password link
2. **reset-request** — Enter email to receive reset code
3. **reset-confirm** — Enter code + new password + confirm password

On successful login, redirects based on role:
- `recruiter` → `/recruiter/dashboard`
- `admin` → `/admin/dashboard`
- `user` (candidate) → `/profile`

#### SignupPage (`/signup`)

Three views:

1. **signup** — Role selection (Candidate or Recruiter) + personal details. Recruiters must have `@nmkglobalinc.com` email and fill company details.
2. **verify** — Enter the 6-digit code sent to email.
3. **done** — Success message with link to login.

#### CandidateProfile (`/profile`)

The most feature-rich candidate page. Has 6 editable sections:

1. **Basic Info** — Name, headline, summary, location, experience years. Profile picture upload. Public/private toggle.
2. **Skills** — Add skills by searching (autocomplete from `/skills` API). Proficiency level and years for each. Skills auto-save with 600ms debounce (saves while you type, not on every keystroke).
3. **Education** — Add/edit/delete education entries.
4. **Experience** — Work history with company, role, dates, description.
5. **Projects** — Portfolio projects with tech stack and links.
6. **Certifications** — Professional certifications.

#### JobListings (`/jobs`)

Displays active jobs in card format. Filtering:

- **Server-side**: Location and minimum experience sent as query params to the backend.
- **Client-side**: Keyword search and job type pills filter the results already loaded.

Candidates can save/unsave jobs (bookmark icon). Clicking a job shows a details panel with an "Apply" button.

#### JobApplicationForm (`/jobs/apply`)

Reads which job to apply for from `localStorage` (`apply_job_id`). Shows:

- Resume picker (candidate's uploaded resumes)
- Custom form questions defined by the recruiter (text, textarea, dropdown, yes/no)
- Submit button

On success, redirects to `/applications`.

#### MyApplications (`/applications`)

Shows all of the candidate's applications with:
- Current status badge
- Applied date
- Company and job title
- Scheduled interview date (if any)
- Withdraw button (with confirmation dialog)
- Status summary grid at the top (counts per status)

#### ResumeUpload (`/resumes`)

- Drag-and-drop or click-to-upload area
- Supports PDF and Word documents, max 5MB
- Each resume card shows: filename, upload date, primary badge
- Actions: View (opens presigned S3 URL in new tab), Copy Share URL, Rename (inline edit), Set Primary, Delete (with confirmation)

#### ProfileAnalytics (`/profile-analytics`)

Metrics dashboard with:
- 4 stat cards: total views, applications, shortlisted, interviews
- Pie chart of application statuses (Recharts)
- Recent applications table with status

#### RecruiterDashboard (`/recruiter/dashboard`)

The most complex page. Two tabs:

**Tab 1: Job Postings**
- Create job form
- Cards for each job (owned, shared, company-wide)
- Edit/archive/delete job actions
- Click a job to see its applicants

**Applicant panel (shown when a job is selected):**
- List of applicants with status badges
- Status update dropdown
- AI score button (calls `/applications/{id}/ai-score`)
- Recruiter notes text area
- Schedule interview button → opens interview scheduling modal

**Interview scheduling modal:**
- Select interview type, date/time, meeting link
- Pick interviewers from list
- Toggle between direct schedule and slot mode
- AI email generator (calls `/interviews/generate-email`)
- Preview and edit the email before sending

**Tab 2: Candidate Management**
- Assigned applications
- Application assignment to teammates

#### ApplicationFormBuilder (`/recruiter/form-builder`)

- Select which job to build a form for
- Add questions: question text, field type (text/textarea/select/yes-no), required toggle, select options
- Reorder/delete existing questions
- Save form (replaces all existing questions for that job)

#### RecruiterAnalytics (`/recruiter/analytics`)

- Pipeline bar chart (applications by status, using Recharts)
- Applications-per-job table
- Recent candidates table
- Upcoming interviews list

#### AdminDashboard (`/admin/dashboard`)

- Bar chart of applications per job
- Multiple tables: per-job stats, upcoming interviews, recent resumes
- Application auto-assignment controls

### UI Component Reference

#### Button

```tsx
<Button variant="primary" size="lg" loading={isLoading}>Click Me</Button>
```

| Prop | Values |
|------|--------|
| `variant` | `primary`, `secondary`, `danger`, `ghost`, `success` |
| `size` | `sm`, `md` (default), `lg` |
| `loading` | `true` — shows spinner, disables button |
| `fullWidth` | `true` — takes full container width |

#### Input / TextArea / Select

```tsx
<Input label="Email *" type="email" value={email} onChange={...} error="Required" />
<TextArea label="Cover Letter" value={text} onChange={...} />
<Select label="Role" value={role} onChange={...} options={[{value:"user", label:"Candidate"}]} />
```

Labels have a small ID automatically generated from the label text for accessibility.

#### Badge

```tsx
<Badge variant="green">Hired</Badge>
```

Variants: `gray`, `blue`, `yellow`, `green`, `red`, `purple`

#### Modal

```tsx
<Modal isOpen={open} onClose={() => setOpen(false)} title="Confirm" size="sm">
  Content here
</Modal>
```

Sizes: `sm`, `md` (default), `lg`, `xl`

#### Alert

```tsx
<Alert type="error">Something went wrong.</Alert>
```

Types: `info` (blue), `success` (green), `warning` (yellow), `error` (red)

---

## 6. File-by-File Explanation

### Backend Files

| File | Purpose | How to Modify |
|------|---------|---------------|
| `app/main.py` | App startup, router registration, middleware | Add new router with `app.include_router()` |
| `app/config.py` | Environment variables via Pydantic Settings | Add new env var as a class field with default |
| `app/db.py` | DB session management | Change pool size here; add new engines if needed |
| `app/models.py` | All database table definitions | Add new column to a class, then run `alembic revision --autogenerate` |
| `app/schemas.py` | Request/response validation | Add new Pydantic model for new endpoint data shapes |
| `app/auth_api.py` | JWT verification and user sync | Update `complete-login` if new user fields needed |
| `app/jops_api.py` | Job CRUD and dashboard | Add new job filter parameters to `search_jobs` |
| `app/application_api.py` | Application lifecycle + AI scoring | Status transition logic is here |
| `app/candidate_api.py` | Candidate profile management | Each section (education, experience) has its own CRUD functions |
| `app/resume_api.py` | Resume upload/management | Change max file size in `config.py` (MAX_FILE_SIZE_BYTES) |
| `app/recruiter_api.py` | Recruiter profile | Add new recruiter fields to the `RecruiterProfileUpdate` schema |
| `app/interview_api.py` | Full interview workflow | AI email generation proxy and `.ics` generation are here |
| `app/admin_api.py` | Analytics queries | N+1 queries are already optimised with aggregation |
| `app/email_utils.py` | Email sending | Uses SQS queue when configured, direct SES otherwise |
| `app/email_templates.py` | Email content | Edit subject/body strings here |
| `app/notification_utils.py` | Create in-app notifications | Call `create_notification(db, user_id, title, message)` |
| `app/pdf_text.py` | Extract text from PDFs | Uses pypdf library |
| `app/calendar_utils.py` | Generate .ics calendar files | Standard iCal format |
| `app/utils/aws.py` | boto3 clients | Lazy-loaded (created on first use) |
| `app/utils/s3.py` | S3 helpers | Upload/delete/presigned URL wrappers |
| `app/utils/queue.py` | SQS email queue | Enqueues email jobs to SQS |
| `app/utils/cache.py` | TTLCache | In-process key-value store with expiry |

### Frontend Files

| File | Purpose | How to Modify |
|------|---------|---------------|
| `src/main.tsx` | App mount point | Almost never needs changing |
| `src/App.tsx` | All route definitions | Add new route with `<Route>` element |
| `src/types/index.ts` | TypeScript interfaces | Add new interface when adding new data shape |
| `src/context/AuthContext.tsx` | Auth state | Add user fields to `AuthUser` type here |
| `src/utils/cognito.ts` | Cognito SDK | Only change if switching auth providers |
| `src/utils/tokenStore.ts` | Token memory store | Only change if storage strategy changes |
| `src/api/client.ts` | Axios base config | Update base URL or interceptor logic here |
| `src/api/*.ts` | API call functions | Add new function for each new backend endpoint |
| `src/components/ui/*` | Reusable UI building blocks | Extend props interface; add new variants |
| `src/components/layout/*` | Page shell | Add new nav links in `Sidebar.tsx` |
| `src/components/shared/ProtectedRoute.tsx` | Route guarding | Update if role system changes |
| `src/pages/**/*.tsx` | Individual page views | Main development work happens here |
| `src/index.css` | Global styles + Tailwind | Custom CSS classes for special effects |
| `.env.example` | Env variable template | Document new VITE_ variables here |
| `buildspec.yml` | AWS CodeBuild pipeline | Change build steps or deployment region here |

---

## 7. Execution Flow

### App Startup (Frontend)

1. Browser loads `index.html` from CloudFront.
2. Browser downloads and runs the JavaScript bundle (`main.tsx` compiled by Vite).
3. React mounts inside `<div id="root">`.
4. `AuthContext` initializes: checks if a Cognito session exists → silent token refresh.
5. React Router reads the URL and renders the matching page component.
6. If the route is protected and no user is logged in → redirect to `/login`.

### Login Flow (Full Detail)

```
User fills email + password on LoginPage
↓
handleLogin() called
↓
cognitoSignIn(email, password) in cognito.ts
  → Calls CognitoUser.authenticateUser() from amazon-cognito-identity-js SDK
  → This talks directly to AWS Cognito endpoint
  → Returns { idToken, accessToken, refreshToken }
↓
tokenStore.set(idToken, accessToken) — stores in memory
↓
completeLogin(idToken) in api/auth.ts
  → POST /auth/complete-login with Authorization: Bearer <idToken>
↓
Backend: auth_api.py receives request
  → decode_cognito_token(token): fetches Cognito JWKS, verifies signature
  → Looks up user by cognito_sub in users table
  → If first login: creates User record, then creates CandidateProfile or Recruiter+Company
  → Returns { user_id, role, recruiter_id, email, full_name }
↓
Frontend: AuthContext.login(userData) called
  → Stores userData to sessionStorage
  → Sets user state → all components re-render
↓
Navigate to role-appropriate dashboard
```

### Apply for a Job (Full Detail)

```
Candidate clicks "Apply" on a job
↓
job_id saved to localStorage as apply_job_id
↓
Navigate to /jobs/apply
↓
JobApplicationForm loads:
  → GET /resume/my-resumes → show resume picker
  → GET /jobs/{job_id}/application-form → load custom questions (if any)
↓
Candidate picks resume, answers questions, clicks Submit
↓
applyToJob() in api/applications.ts
  → POST /applications/apply
  → Body: { job_id, resume_id, answers: [{question_id, answer}] }
↓
Backend application_api.py:
  → Verify candidate role
  → Check job exists and is active
  → Check not already applied (duplicate check)
  → Resolve resume (specified or primary or any)
  → INSERT into applications
  → INSERT answers into job_application_answers
  → INSERT notification to candidate: "Application Submitted"
  → BackgroundTask: publish SNS event APPLICATION_SUBMITTED
↓
Frontend receives { application_id }
↓
Navigate to /applications (My Applications page)
```

### Interview Scheduling (Full Detail)

```
Recruiter clicks "Schedule Interview" for an applicant
↓
Interview scheduling modal opens
↓
Recruiter selects: type (video/phone/in-person), date+time, meeting link, interviewers
↓
Optional: click "Generate Email" to use AI
  → POST /interviews/generate-email
  → Backend proxies to AWS Lambda → LLM generates interview email
  → Returns { questions: [...] } or email subject/body
↓
Recruiter clicks "Schedule"
↓
scheduleInterview() in api/recruiter.ts
  → POST /interviews/schedule
↓
Backend interview_api.py:
  → Validate recruiter auth
  → Count existing rounds for this application (determines round_number)
  → INSERT Interview (status: "scheduled")
  → UPDATE application.status = "interview"
  → INSERT InterviewInterviewer records
  → create_notification() → candidate gets in-app notification
  → BackgroundTask: generate .ics file, send email to candidate + all interviewers via SES
↓
Frontend closes modal, refreshes applicant list
```

### Resume Upload Flow

```
Candidate selects file on /resumes page
↓
uploadResume() in api/resume.ts
  → POST /resume/upload (multipart form)
↓
Backend resume_api.py:
  → Check user is candidate
  → Check file count < MAX_RESUMES_PER_USER (default 5)
  → Check file type is PDF or Word
  → Check file size 1 byte to MAX_FILE_SIZE_BYTES (5MB)
  → Read file bytes into memory
  → Upload to S3 at key: resumes/{candidate_id}/{uuid}.{ext}
  → If PDF: extract text with pypdf → store in parsed_text for AI scoring
  → INSERT into resumes table
  → BackgroundTask: send confirmation email via SES
↓
Frontend refreshes resume list
```

---

## 8. Tech Stack Deep Dive

### Frontend

#### React 18
**What it is:** A JavaScript library for building user interfaces using components.

**In simple terms:** Instead of writing "update this specific HTML element", you write "given this data, this is what the UI should look like". React figures out the minimum DOM changes needed.

**Why chosen:** Industry standard, huge ecosystem, excellent TypeScript support, React 18 adds concurrent rendering for smooth UIs.

**How it works here:** Every page and UI component is a React function that returns JSX (HTML-like syntax). When state changes, React re-renders only the affected components.

#### TypeScript
**What it is:** JavaScript with type annotations.

**Why chosen:** Catches bugs at compile time (e.g., passing a string where a number is expected). Makes refactoring safe. IDE autocompletion works much better.

**How it works here:** Every variable, function parameter, and API response has a defined type in `src/types/index.ts`. The TypeScript compiler checks types when you run `npm run build`.

#### Vite
**What it is:** A build tool that compiles TypeScript + JSX into JavaScript the browser can run.

**Why chosen:** Extremely fast development server (starts in milliseconds, updates in milliseconds). Replaced older, slower tools like Webpack.

**How it works:** `npm run dev` starts a dev server. `npm run build` creates an optimized production bundle in the `dist/` folder.

#### Tailwind CSS
**What it is:** A CSS library where you apply styles directly as class names in HTML.

**Why chosen:** Eliminates the need to write separate CSS files. Everything is readable inline. Consistent design system via utility classes.

**Example:**
```html
<!-- Without Tailwind: -->
<div class="hero">  ←  needs CSS file with .hero { ... }

<!-- With Tailwind: -->
<div class="flex items-center justify-center min-h-screen bg-gray-50 p-4">
```

#### React Router v6
**What it is:** Handles navigation between pages without full page reloads.

**Why chosen:** The standard routing library for React. v6 has cleaner nested route syntax.

**How it works:** `<BrowserRouter>` in `main.tsx` enables routing. `<Route>` elements in `App.tsx` define URL → component mappings. `useNavigate()` and `<Link>` enable programmatic navigation.

#### Axios
**What it is:** HTTP client library for making API calls.

**Why chosen:** Supports interceptors (run code before/after every request), which is critical for automatic token attachment and 401 refresh handling.

#### amazon-cognito-identity-js
**What it is:** The official AWS SDK for Cognito, for browser use.

**Why chosen:** Handles the Cognito SRP (Secure Remote Password) authentication protocol without needing a backend intermediary. Tokens are obtained directly from Cognito.

#### Recharts
**What it is:** A charting library for React.

**Why chosen:** Simple API, built for React, good defaults for bar charts and pie charts.

### Backend

#### FastAPI
**What it is:** A modern Python web framework for building APIs.

**Why chosen:** Automatic documentation (Swagger UI at `/docs`), native async support, built-in Pydantic validation, excellent performance.

**How it works:** You define functions with type annotations. FastAPI automatically validates input, generates documentation, and handles HTTP methods/status codes.

```python
@router.get("/jobs/{job_id}", response_model=JobRead)
def get_job(job_id: UUID, db: Session = Depends(get_db)):
    # FastAPI validates job_id is a valid UUID
    # FastAPI injects a DB session via Depends(get_db)
    # FastAPI serializes the return value using JobRead schema
```

#### Uvicorn
**What it is:** ASGI (async) web server that runs FastAPI.

**Why chosen:** Required for FastAPI's async features. High performance Python server.

**How to run:** `uvicorn app.main:app --host 0.0.0.0 --port 8000`

#### SQLAlchemy
**What it is:** ORM (Object-Relational Mapper) for Python.

**Why chosen:** Write Python classes instead of SQL. Relationships are defined once and usable anywhere. Prevents SQL injection by using parameterized queries.

**How it works:** Each Python class in `models.py` maps to a database table. Instances of the class map to rows. SQLAlchemy generates the SQL.

```python
# Instead of: SELECT * FROM jobs WHERE recruiter_id = ? AND is_active = true
jobs = db.query(Job).filter(Job.recruiter_id == recruiter.id, Job.is_active == True).all()
```

#### Alembic
**What it is:** Database migration tool for SQLAlchemy.

**Why chosen:** Tracks schema changes over time. Like Git for your database schema.

**How it works:** You change a model class, run `alembic revision --autogenerate`, and it creates a Python migration file. Running `alembic upgrade head` applies all pending migrations.

#### Pydantic v2
**What it is:** Data validation library using Python type annotations.

**Why chosen:** FastAPI uses it natively. Validates that incoming JSON matches expected shapes. Provides clear error messages for invalid data.

#### python-jose
**What it is:** Library for JWT token decoding and verification.

**Why chosen:** Supports RS256 algorithm (RSA-based signing) used by AWS Cognito.

#### boto3
**What it is:** AWS SDK for Python.

**Why chosen:** Official AWS library. Supports all AWS services used: S3, SES, SNS, SQS.

#### Redis
**What it is:** In-memory key-value store.

**Used for:**
1. **JWKS cache**: Caches Cognito public keys so every request doesn't hit the JWKS endpoint.
2. **Rate limiting**: SlowAPI stores request counters in Redis so all server instances share one rate limit.

#### SlowAPI
**What it is:** Rate limiting middleware for FastAPI.

**Why chosen:** Simple decorator-based API, Redis backend support.

#### pypdf
**What it is:** Python library to read PDF files and extract text.

**Used for:** Extracting text from uploaded PDF resumes so the AI scoring system can read them.

#### Docker
**What it is:** Containerization platform.

**Why chosen:** "Works on my machine" problem solved. The same Docker image runs locally, in CI, and in production (ECS).

**How it works locally:**
```bash
docker-compose up
# Starts: PostgreSQL, PgBouncer, Redis, and the FastAPI server
```

### Database

#### PostgreSQL 16
**What it is:** Enterprise-grade open-source relational database.

**Why chosen:** ACID compliance (data is safe even on crashes), excellent JSON support, UUID support, advanced indexing, free and battle-tested.

#### PgBouncer
**What it is:** Connection pooler for PostgreSQL.

**Why chosen:** PostgreSQL has a limit on simultaneous connections. PgBouncer allows many application threads/workers to share fewer actual DB connections, saving memory and preventing connection exhaustion.

### Infrastructure

#### AWS ECS Fargate
**What it is:** Serverless container hosting. You give it a Docker image, it runs it. No server management.

**Why chosen:** No need to manage EC2 instances. Auto-scaling. Pay per use.

#### AWS CloudFront
**What it is:** Content Delivery Network (CDN).

**Why chosen:** Serves the React `dist/` bundle from edge servers close to users worldwide. Fast load times. SSL termination.

#### AWS CodeBuild
**What it is:** Managed CI/CD build service.

**How it works:** When code is pushed to the connected repository, CodeBuild:
1. Runs `npm ci` and `npm run build`
2. Uploads the `dist/` folder to S3
3. Invalidates CloudFront cache so users get the new version

#### GitHub Actions
**What it is:** CI/CD platform built into GitHub.

**How it works for the backend:**
1. On push: lint with ruff, format check with black, run pytest
2. On push to main: build Docker image, push to ECR, update ECS task definition, deploy

---

## 9. Setup & Run Instructions

### Prerequisites

- **Node.js 18+** and **npm** (for frontend)
- **Python 3.11+** (for backend)
- **Docker Desktop** (for local database and services)
- **AWS CLI** configured with credentials (for AWS services)
- **Git**

### Environment Variables

**Backend (`.env` in `backend-main/`):**

```env
# Database
DATABASE_URL=postgresql://postgres:password@localhost:5432/recruitment_db
DATABASE_URL_READ=postgresql://postgres:password@localhost:5432/recruitment_db

# Redis
REDIS_URL=redis://localhost:6379

# AWS
AWS_REGION=ap-south-1
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key

# Cognito
COGNITO_USER_POOL_ID=ap-south-1_XXXXXXX
COGNITO_CLIENT_ID=your_cognito_app_client_id

# S3
S3_BUCKET_NAME=your-bucket-name
AWS_S3_BUCKET=your-bucket-name
AWS_S3_PROFILE_PICTURES_PREFIX=profile-pictures
AWS_S3_RESUMES_PREFIX=resumes

# Email
SES_SENDER_EMAIL=noreply@yourdomain.com

# Optional
SNS_TOPIC_ARN=arn:aws:sns:...
SQS_EMAIL_QUEUE_URL=https://sqs...
AI_SCORE_URL=https://...

# Limits
MAX_RESUMES_PER_USER=5
MAX_FILE_SIZE_BYTES=5242880

# Portal
PORTAL_URL=http://localhost:3000
```

**Frontend (`.env` in `frontend-main/`):**

```env
VITE_API_BASE_URL=http://localhost:8000
VITE_AWS_REGION=ap-south-1
VITE_COGNITO_CLIENT_ID=your_cognito_app_client_id
VITE_COGNITO_USER_POOL_ID=ap-south-1_XXXXXXX
VITE_S3_BUCKET_NAME=your-bucket-name
```

### Running Locally

#### Step 1: Start Infrastructure (Database, Redis, PgBouncer)

```bash
cd backend-main
docker-compose up -d db pgbouncer redis
```

Wait ~10 seconds for PostgreSQL to be ready.

#### Step 2: Start the Backend

```bash
cd backend-main
python -m venv venv
source venv/bin/activate   # On Windows: venv\Scripts\activate
pip install -r requirements.txt

# Copy environment template
cp .env.example .env
# Edit .env with your values

# Run database migrations
alembic upgrade head

# Start the server
uvicorn app.main:app --reload --port 8000
```

Backend is running at: http://localhost:8000

View auto-generated API docs at: http://localhost:8000/docs

#### Step 3: Start the Frontend

```bash
cd frontend-main
npm install

# Copy environment template
cp .env.example .env
# Edit .env with your values

npm run dev
```

Frontend is running at: http://localhost:3000

### Running Tests

```bash
# Backend
cd backend-main
pip install -r requirements-dev.txt
pytest                          # Run all tests
pytest tests/test_auth.py -v   # Run specific test file
ruff check app/                 # Lint
black --check app/              # Format check

# Frontend
cd frontend-main
npm run build   # TypeScript type check + build (reveals type errors)
```

### Building for Production

**Frontend:**
```bash
cd frontend-main
npm run build
# dist/ folder is ready to deploy to S3/CloudFront
```

**Backend:**
```bash
cd backend-main
docker build -t nmk-backend .
docker run -p 8000:8000 --env-file .env nmk-backend
```

### AWS Cognito Setup

1. Create a Cognito User Pool in the AWS console.
2. In "App Clients", create a public client (no secret) for the frontend.
3. Set authentication flows: `USER_PASSWORD_AUTH`.
4. Add custom attributes: `custom:full_name`, `custom:role`, `custom:company_name`, `custom:industry`, `custom:website`, `custom:location`, `custom:designation`.
5. Copy the User Pool ID and App Client ID to both `.env` files.

### AWS S3 Setup

1. Create an S3 bucket.
2. Disable "Block all public access" (required for presigned URL generation).
3. Add a CORS configuration:
```json
[{
  "AllowedHeaders": ["*"],
  "AllowedMethods": ["GET", "PUT", "POST", "DELETE"],
  "AllowedOrigins": ["http://localhost:3000", "https://yourdomain.com"],
  "ExposeHeaders": []
}]
```

### AWS SES Setup

1. Verify your sender email address or domain in SES.
2. If account is in sandbox mode, also verify recipient email addresses for testing.
3. Request production access to send to any email.

### Deployment Pipeline

**Frontend (AWS CodeBuild):**

The `buildspec.yml` in the frontend repo defines:
```yaml
phases:
  install:
    commands: ["npm ci"]
  build:
    commands: ["npm run build"]
  post_build:
    commands:
      - aws s3 sync dist/ s3://$S3_BUCKET_NAME/ --delete
      - aws cloudfront create-invalidation --distribution-id $CF_DISTRIBUTION_ID --paths "/*"
```

Connect this to a CodeBuild project pointed at your frontend repository.

**Backend (GitHub Actions):**

The `.github/workflows/deploy.yml` defines:
1. **Test job**: lint, format check, pytest.
2. **Deploy job** (on push to main):
   - Build Docker image.
   - Push to AWS ECR.
   - Update ECS task definition with new image.
   - Deploy to ECS cluster `recruitment-cluster`.

Required GitHub Secrets:
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `ECR_REPOSITORY_URI`
- `ECS_CLUSTER_NAME`
- `ECS_SERVICE_NAME`
- `TASK_DEFINITION_ARN`

---

## 10. Defect Fixing Guide

### How to Read Error Messages

**Backend error (from browser network tab or server logs):**
```json
{"detail": "Application not found"}
```
This is a `404` from the backend. Check if the ID exists in the database.

**Frontend error (browser console):**
```
AxiosError: Request failed with status code 401
```
Token expired or missing. Check if `tokenStore` has a token and if Cognito session is valid.

**Database error (backend logs):**
```
sqlalchemy.exc.IntegrityError: UNIQUE constraint failed: users.email
```
Duplicate email — the user already exists. Handle this in the code with a duplicate check before inserting.

### Common Bug Types and Fixes

#### Bug: User gets logged out unexpectedly

**Cause**: The refresh token expired (typically after 30 days of inactivity) or the silent refresh in `AuthContext` failed.

**Debug**:
1. Open browser DevTools → Application → Session Storage.
2. Check `auth_user` key. Is it present?
3. Open Network tab, look for a failed request to Cognito.

**Fix**: Ensure `cognitoRefreshSession()` handles the case where refresh token has expired gracefully and calls `logout()`.

#### Bug: "Recruiter access only" — 403 error

**Cause**: The JWT token's `custom:role` claim doesn't match what the backend expects, OR the user is using a candidate account to access a recruiter endpoint.

**Debug**:
1. Decode the JWT at jwt.io (paste the token from localStorage or network request headers).
2. Check the `custom:role` claim value.
3. Compare with what the backend checks in `_require_recruiter()`.

**Fix**: Ensure the role is set correctly during Cognito signup. Check that `cognitoSignUp()` passes `'custom:role': role` in the attributes.

#### Bug: AI scoring returns 502 or 504

**Cause**: The AWS Lambda (`getLLMResponse`) is timing out or returning an error.

**Debug**:
1. Check backend logs for the AI scoring request: `AI scoring: HTTP 200 — first 500 chars: ...`
2. If HTTP 504: Lambda is taking too long. Try again or increase timeout.
3. If HTTP 502: Lambda returned an error. Check Lambda CloudWatch logs.

**Fix**: Retry button in the UI (pass `"refresh": true` in the request body). Check Lambda memory/timeout settings.

#### Bug: Resume upload fails with "Failed to delete file from storage"

**Cause**: The S3 bucket policy or IAM role doesn't allow `s3:DeleteObject`.

**Debug**:
1. Check backend logs: `S3 delete failed for key ...`
2. Test with AWS CLI: `aws s3 rm s3://your-bucket/resumes/test.pdf`

**Fix**: Update the IAM policy for the ECS task role to allow `s3:DeleteObject` on the bucket.

#### Bug: Email not being sent

**Cause**: SES is in sandbox mode (can only send to verified emails), or SES_SENDER_EMAIL is not verified.

**Debug**:
1. Check backend logs for SES errors.
2. Go to AWS SES console → check if sender is verified.
3. If sandbox mode: verify the recipient email address too.

**Fix**: Verify the email in SES console, or request production access.

#### Bug: Interview calendar invite doesn't work

**Cause**: The `.ics` file format is malformed.

**Debug**:
1. Save the raw ICS bytes from the email attachment.
2. Check that it starts with `BEGIN:VCALENDAR` and ends with `END:VCALENDAR`.
3. Validate at icalendar.org/validator.

**Fix**: Check `calendar_utils.py` `generate_interview_ics()` function for correct datetime formatting.

### Debugging Workflow

1. **Reproduce** the bug in the browser.
2. **Open DevTools** (F12) → Network tab → find the failing request.
3. Check **request URL, method, headers, body** — is the frontend sending what you expect?
4. Check **response status code and body** — what is the backend saying?
5. If 500: check **backend logs** (docker-compose logs api, or CloudWatch on ECS).
6. If the data looks wrong: check the **database** directly:
   ```bash
   docker exec -it nmk-db psql -U postgres -d recruitment_db
   SELECT * FROM applications WHERE id = 'xxx';
   ```
7. Fix the code, restart the server, test again.

---

## 11. Feature Development Guide

### Adding a New Backend API Endpoint

**Example: Add `GET /candidate/certifications`**

**Step 1: Add the database table** (if needed)

In `app/models.py`:
```python
class CandidateCertification(Base):
    __tablename__ = "candidate_certifications"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    candidate_id = Column(UUID(as_uuid=True), ForeignKey("candidate_profiles.id"))
    name = Column(String)
    issuer = Column(String)
    issue_date = Column(Date)
    expiry_date = Column(Date, nullable=True)
```

**Step 2: Create database migration**
```bash
alembic revision --autogenerate -m "add candidate_certifications table"
alembic upgrade head
```

**Step 3: Add Pydantic schemas** in `app/schemas.py`:
```python
class CertificationCreate(BaseModel):
    name: str
    issuer: str
    issue_date: date
    expiry_date: Optional[date] = None

class CertificationRead(CertificationCreate):
    id: UUID
    model_config = ConfigDict(from_attributes=True)
```

**Step 4: Add the endpoint** in `app/candidate_api.py`:
```python
@router.get("/certifications", response_model=list[CertificationRead])
def get_certifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_candidate),
):
    profile = get_candidate_profile(db=db, current_user=current_user)
    return db.query(CandidateCertification).filter(
        CandidateCertification.candidate_id == profile.id
    ).all()
```

**Step 5: No router registration needed** — it's already in `candidate_api.py` which is already registered.

### Adding a New Frontend Page

**Example: Add `/certifications` page for candidates**

**Step 1: Create the page file** `src/pages/candidate/Certifications.tsx`:
```tsx
import { useState, useEffect } from 'react';
import { getCertifications } from '../../api/candidate';

export default function Certifications() {
  const [certs, setCerts] = useState([]);

  useEffect(() => {
    getCertifications().then(setCerts);
  }, []);

  return <div>...</div>;
}
```

**Step 2: Add the API function** in `src/api/candidate.ts`:
```typescript
export async function getCertifications() {
  const { data } = await client.get('/candidate/certifications');
  return data;
}
```

**Step 3: Register the route** in `src/App.tsx`:
```tsx
<Route element={<ProtectedRoute allowedRoles={['user']} />}>
  <Route path="/certifications" element={<Certifications />} />
</Route>
```

**Step 4: Add the nav link** in `src/components/layout/Sidebar.tsx`:
```tsx
const candidateNav = [
  // ... existing links
  { to: '/certifications', label: 'Certifications', icon: Award },
];
```

### Adding a New Database Column

**Example: Add `notice_period` to `candidate_profiles`**

**Step 1: Add to model** in `app/models.py`:
```python
class CandidateProfile(Base):
    # ... existing columns
    notice_period = Column(Integer, nullable=True)  # days
```

**Step 2: Generate migration**:
```bash
alembic revision --autogenerate -m "add notice_period to candidate_profiles"
alembic upgrade head
```

**Step 3: Add to schema** in `app/schemas.py`:
```python
class CandidateProfileUpdate(BaseModel):
    # ... existing fields
    notice_period: Optional[int] = None
```

**Step 4: Add to TypeScript interface** in `src/types/index.ts`:
```typescript
interface CandidateProfile {
  // ... existing fields
  notice_period?: number;
}
```

**Step 5: Add to the UI** in `src/pages/candidate/CandidateProfile.tsx` — add an `<Input type="number" label="Notice Period (days)" ...>` field.

### Testing a New Feature End-to-End

1. Start all services: `docker-compose up -d` + `uvicorn` + `npm run dev`
2. Open http://localhost:8000/docs — test the API endpoint directly in Swagger UI.
3. Check the database: `SELECT * FROM your_table;`
4. Open http://localhost:3000 — test the UI flow manually.
5. Check browser Network tab — verify the request/response.
6. Check backend terminal — verify no errors in logs.

---

## 12. Diagrams

### System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         INTERNET                                │
└──────────────┬──────────────────────────────────────────────────┘
               │
    ┌──────────▼──────────┐
    │    AWS CloudFront   │  (CDN — serves React app)
    └──────────┬──────────┘
               │ HTTPS
    ┌──────────▼──────────┐
    │      Amazon S3      │  (Hosts frontend dist/ bundle)
    └─────────────────────┘

    ┌─────────────────────┐
    │  Browser (React)    │
    │  - Auth via Cognito │
    │  - API calls to     │
    │    ECS backend      │
    └──────────┬──────────┘
               │ HTTPS + Bearer Token
    ┌──────────▼──────────┐
    │  AWS ECS Fargate    │  (Runs FastAPI Docker container)
    │  FastAPI + Uvicorn  │
    └──┬──────┬─────┬─────┘
       │      │     │
  ┌────▼─┐ ┌──▼─┐ ┌─▼──────┐
  │  RDS │ │S3  │ │Cognito │
  │  PG  │ │    │ │JWKS    │
  └──────┘ └────┘ └────────┘
       │
  ┌────▼─────┐   ┌───────┐
  │PgBouncer │   │Redis  │
  └──────────┘   └───────┘

  ┌──────┐  ┌──────┐  ┌──────┐
  │  SES │  │  SNS │  │  SQS │
  └──────┘  └──────┘  └──────┘

  ┌────────────────────────┐
  │  External AI Lambda    │  (getLLMResponse — scoring + emails)
  └────────────────────────┘
```

### API Request Lifecycle

```
Browser                  FastAPI                  PostgreSQL
  │                         │                         │
  │─── GET /jobs/search ───►│                         │
  │   (Authorization: Bearer)                         │
  │                         │                         │
  │                    ┌────┴────┐                    │
  │                    │ Request  │                    │
  │                    │Intercept │                    │
  │                    │(SlowAPI) │                    │
  │                    └────┬────┘                    │
  │                         │                         │
  │                    ┌────┴────┐                    │
  │                    │  Auth   │                    │
  │                    │ Check   │──► Cognito JWKS    │
  │                    └────┬────┘                    │
  │                         │                         │
  │                    ┌────┴────┐                    │
  │                    │ Route   │                    │
  │                    │Handler  │                    │
  │                    └────┬────┘                    │
  │                         │──── db.query(Job) ─────►│
  │                         │◄─── [row1, row2, ...] ──│
  │                         │                         │
  │◄──── JSON response ─────│                         │
  │                         │                         │
```

### Database Entity Relationship (ER) Diagram

```
users (1) ───────────────────── (1) candidate_profiles
  │                                         │
  │                              ┌──────────┼──────────────────────┐
  │                              │          │                      │
  │                    educations(N)   experiences(N)          projects(N)
  │
  │ (1) ────────────────── (1) recruiters
                                   │
                           (N) ── (1) companies
                                   │
                           jobs (N)┘
                             │
              ┌──────────────┼──────────────────┐
              │              │                  │
         job_skills(N)  applications(N)    job_shares(N)
                              │
              ┌───────────────┼───────────────┐
              │               │               │
         interviews(1-N)  answers(N)    notifications(N)
              │
         interview_slots(N)
              │
      interview_interviewers(N) ── interviewers
```

### Frontend Component Tree

```
App.tsx (Router)
│
├── LandingPage
├── LoginPage
├── SignupPage
│
└── Layout (Navbar + Sidebar)
    │
    ├── CandidateProfile
    │   ├── Input, TextArea, Select
    │   ├── Button, Card, Modal
    │   └── Alert, Spinner
    │
    ├── JobListings
    │   ├── Badge (job type)
    │   └── StatusBadge
    │
    ├── RecruiterDashboard
    │   ├── Job cards (Card, Badge, Button)
    │   ├── Applicant list (Modal)
    │   └── Interview scheduler (Modal)
    │
    └── AdminDashboard
        └── Recharts (BarChart, PieChart)
```

### Deployment Pipeline

```
Developer pushes code
       │
       ▼
  GitHub Repository
       │
   ┌───┴───────────────┐
   │  Frontend         │  Backend
   │  (CodeBuild)      │  (GitHub Actions)
   │                   │
   │  npm ci           │  ruff + black + pytest
   │  npm run build    │  docker build
   │  aws s3 sync      │  docker push → ECR
   │  cf invalidation  │  ecs update-service
   └──────────┬────────┘
              │
         Users see new version
```

---

## 13. Glossary

**API (Application Programming Interface)**: A defined way for two programs to talk to each other. Here, the frontend and backend communicate via a REST API (HTTP requests and JSON responses).

**ASGI**: Asynchronous Server Gateway Interface. A standard for Python async web servers. FastAPI uses ASGI (served by Uvicorn).

**Axios**: A JavaScript library for making HTTP requests from the browser.

**Bearer Token**: An authorization mechanism. The client includes the token in the request header: `Authorization: Bearer <token>`. Whoever "bears" the token is considered authenticated.

**boto3**: The official AWS SDK for Python. Used to call AWS services (S3, SES, etc.) from Python code.

**CORS (Cross-Origin Resource Sharing)**: A browser security feature. By default, JavaScript on domain A cannot talk to a server on domain B. The server must explicitly allow it by setting CORS headers. FastAPI's `CORSMiddleware` handles this.

**CDN (Content Delivery Network)**: A network of servers around the world that serve cached copies of your static files. Users download from the nearest server, making it faster.

**Cognito**: AWS service for user authentication. Manages usernames, passwords, and multi-factor authentication. Issues JWT tokens.

**Docker**: Software that packages an application and all its dependencies into a portable "container" that runs identically anywhere.

**ECR (Elastic Container Registry)**: AWS service for storing Docker images.

**ECS Fargate**: AWS service for running Docker containers without managing servers.

**Environment Variable**: A value set outside the code (in a `.env` file or server configuration) that configures behavior. Used for secrets, API keys, URLs that differ between development and production.

**FastAPI**: A modern Python web framework for building REST APIs quickly with automatic documentation and validation.

**Foreign Key**: In a database, a column that references the primary key of another table. Enforces referential integrity (you can't have an application for a non-existent job).

**Git**: Version control system. Tracks changes to code over time.

**GitHub Actions**: CI/CD service built into GitHub. Automatically runs tests and deploys code when you push.

**HTTP Status Codes**: Numbers that indicate the result of an HTTP request. 200=OK, 201=Created, 204=No Content, 400=Bad Request, 401=Unauthorized, 403=Forbidden, 404=Not Found, 500=Server Error.

**ICS (iCalendar)**: A file format for calendar events (.ics files). Can be opened by Google Calendar, Outlook, and Apple Calendar.

**JWT (JSON Web Token)**: A signed token that contains claims (e.g., user ID, role). The signature proves it wasn't tampered with. Used for authentication without storing sessions on the server.

**JWKS (JSON Web Key Set)**: A set of public keys used to verify JWT signatures. Cognito publishes its JWKS at a public URL.

**Lazy Loading**: Creating a resource only when it's first needed. The AWS boto3 clients in `utils/aws.py` use lazy loading — created on first call, reused after.

**Migration (Database)**: A version-controlled script that modifies the database schema (adds/removes tables or columns) in a repeatable, trackable way.

**N+1 Problem**: A database performance bug where you run 1 query to get a list, then N queries (one per item) to get related data. Fixed by using JOINs or SQLAlchemy's `joinedload`.

**ORM (Object-Relational Mapper)**: Lets you work with database tables as Python objects instead of writing raw SQL. SQLAlchemy is the ORM used here.

**PgBouncer**: A connection pool manager for PostgreSQL. Sits between the app and the database, managing a shared pool of database connections.

**Pydantic**: Python library for data validation using type annotations. FastAPI uses it to validate request/response data.

**Presigned URL**: A time-limited URL for an S3 object that grants temporary access without needing AWS credentials. Used to let users download their own resumes.

**PostgreSQL**: A powerful, open-source relational database system.

**Rate Limiting**: Restricting how many requests a client can make in a given time window to prevent abuse.

**React**: A JavaScript library for building user interfaces using reusable components.

**React Router**: Library for handling navigation between pages in a React application without full page reloads.

**Read Replica**: A copy of the database that accepts only read queries. Reduces load on the primary database.

**Redis**: An in-memory key-value store. Used here for JWKS caching and rate limit counters.

**REST (Representational State Transfer)**: An architectural style for APIs using standard HTTP methods (GET, POST, PUT, DELETE) and JSON.

**S3 (Simple Storage Service)**: AWS cloud file storage. Used to store resumes and profile pictures.

**SES (Simple Email Service)**: AWS email sending service.

**SNS (Simple Notification Service)**: AWS messaging service for publishing events to multiple subscribers.

**SPA (Single Page Application)**: A web app that loads one HTML page and updates content dynamically using JavaScript, rather than loading new HTML pages for each navigation.

**SQS (Simple Queue Service)**: AWS message queue. Emails are put in the queue so a separate worker processes them, decoupling email sending from the API response.

**SQLAlchemy**: The Python ORM used to interact with PostgreSQL.

**Tailwind CSS**: A utility-first CSS framework where you compose styles using pre-defined class names.

**TypeScript**: A superset of JavaScript that adds static type checking.

**UUID (Universally Unique Identifier)**: A 128-bit identifier that's practically guaranteed to be unique across all systems. Used as primary keys in this project (`550e8400-e29b-41d4-a716-446655440000`).

**Uvicorn**: An ASGI web server that runs the FastAPI application.

**Vite**: A fast build tool and development server for frontend JavaScript/TypeScript projects.

**XSS (Cross-Site Scripting)**: A security attack where malicious scripts are injected into a webpage. Storing JWTs in memory (not localStorage) helps mitigate this.
