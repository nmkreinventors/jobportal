import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload } from 'lucide-react';
import { getJobApplicationForm } from '../../api/jobs';
import { applyToJob } from '../../api/applications';
import { getMyResumes, uploadResume } from '../../api/resume';
import { ApplicationQuestion, Resume } from '../../types';
import Layout from '../../components/layout/Layout';
import Card, { CardHeader } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input, { TextArea, Select } from '../../components/ui/Input';
import { PageSpinner } from '../../components/ui/Spinner';
import Alert from '../../components/ui/Alert';

export default function JobApplicationForm() {
  const navigate = useNavigate();
  const jobId = localStorage.getItem('apply_job_id');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [questions, setQuestions] = useState<ApplicationQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Resume state
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState<string>('');
  const [uploadingResume, setUploadingResume] = useState(false);

  useEffect(() => {
    if (!jobId) { setError('No job selected'); setLoading(false); return; }

    Promise.all([
      getJobApplicationForm(jobId),
      getMyResumes().catch(() => ({ resumes: [] })),
    ]).then(([qs, resumeData]) => {
      setQuestions(qs);
      const initAnswers: Record<string, string> = {};
      qs.forEach((q: ApplicationQuestion) => { initAnswers[q.id] = ''; });
      setAnswers(initAnswers);

      const list = resumeData.resumes ?? [];
      setResumes(list);
      // Pre-select primary resume
      const primary = list.find((r: Resume) => r.is_primary) ?? list[0];
      if (primary) setSelectedResumeId(primary.resume_id);
    }).catch(() => setError('Failed to load application form'))
      .finally(() => setLoading(false));
  }, [jobId]);

  async function handleResumeUpload(file: File) {
    setUploadingResume(true);
    try {
      await uploadResume(file);
      const refreshed = await getMyResumes();
      const list = refreshed.resumes ?? [];
      setResumes(list);
      // Select the newly uploaded resume (last in list by upload time)
      const newest = list[list.length - 1];
      if (newest) setSelectedResumeId(newest.resume_id);
    } catch {
      setError('Failed to upload resume. Please try again.');
    } finally {
      setUploadingResume(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    for (const q of questions) {
      if (q.is_required && !answers[q.id]?.trim()) {
        setError(`"${q.question_text}" is required`);
        return;
      }
    }

    setSubmitting(true);
    try {
      await applyToJob({
        job_id: jobId!,
        resume_id: selectedResumeId || undefined,
        answers: Object.entries(answers).map(([question_id, answer]) => ({
          question_id,
          answer: String(answer),
        })),
      });

      localStorage.removeItem('apply_job_id');
      navigate('/jobs', { state: { applicationSuccess: true } });
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      if (detail === 'Please upload a resume before applying') {
        setError('Please upload a resume below before submitting.');
      } else if (detail === 'You have already applied for this job') {
        setError('You have already applied for this job.');
      } else {
        setError(detail ?? 'Failed to submit application. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <Layout><PageSpinner /></Layout>;

  return (
    <Layout>
      <div className="max-w-2xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Job Application</h1>
          <p className="text-gray-500 mt-1">Answer the recruiter's questions to complete your application</p>
        </div>

        {error && <Alert type="error" className="mb-4">{error}</Alert>}

        {!error && questions.length === 0 && (
          <Alert type="info">This job does not have a custom application form. Submitting a standard application.</Alert>
        )}

        <form onSubmit={handleSubmit}>
          {/* ── Resume picker ── */}
          <Card className="mb-5">
            <CardHeader title="Resume" />
            {resumes.length > 0 ? (
              <div className="space-y-3">
                <p className="text-sm text-gray-500">Select which resume to submit with your application:</p>
                <div className="space-y-2">
                  {resumes.map((r) => (
                    <label key={r.resume_id} className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50">
                      <input
                        type="radio"
                        name="resume"
                        value={r.resume_id}
                        checked={selectedResumeId === r.resume_id}
                        onChange={() => setSelectedResumeId(r.resume_id)}
                        className="accent-brand-600"
                      />
                      <span className="flex-1 text-sm text-gray-800">{r.display_name || r.filename}</span>
                      {r.is_primary && <span className="text-xs text-brand-600 font-medium bg-brand-50 px-2 py-0.5 rounded-full">Primary</span>}
                    </label>
                  ))}
                </div>
              </div>
            ) : (
              <Alert type="warning">No resume uploaded yet. Please upload one below to proceed.</Alert>
            )}

            <div className="mt-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handleResumeUpload(e.target.files[0])}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={uploadingResume}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                {resumes.length > 0 ? 'Upload Another Resume' : 'Upload Resume'}
              </Button>
              <p className="text-xs text-gray-400 mt-1">PDF or Word · max 5 MB · not set as primary</p>
            </div>
          </Card>

          <Card className="space-y-5">
            <CardHeader title="Application Questions" />
            {questions.map((q) => {
              const label = q.question_text + (q.is_required ? ' *' : '');
              return (
                <div key={q.id}>
                  {q.field_type === 'text' && (
                    <Input
                      label={label}
                      value={answers[q.id] ?? ''}
                      onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                    />
                  )}
                  {q.field_type === 'textarea' && (
                    <TextArea
                      label={label}
                      value={answers[q.id] ?? ''}
                      onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                    />
                  )}
                  {q.field_type === 'select' && q.options && (
                    <Select
                      label={label}
                      value={answers[q.id] ?? ''}
                      onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                      options={[
                        { value: '', label: '-- Select --' },
                        ...q.options.map((o) => ({ value: o, label: o })),
                      ]}
                    />
                  )}
                  {q.field_type === 'boolean' && (
                    <label className="flex items-center gap-2 text-sm text-gray-700">
                      <input
                        type="checkbox"
                        checked={answers[q.id] === 'true'}
                        onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.checked ? 'true' : 'false' }))}
                        className="rounded border-gray-300"
                      />
                      {label}
                    </label>
                  )}
                </div>
              );
            })}
          </Card>

          <div className="flex gap-3 mt-5">
            <Button type="submit" loading={submitting} size="lg">
              Submit Application
            </Button>
            <Button type="button" variant="secondary" size="lg" onClick={() => navigate('/jobs')}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </Layout>
  );
}
