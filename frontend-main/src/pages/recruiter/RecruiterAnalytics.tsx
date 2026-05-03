import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import {
  getRecruiterAppsPerJob,
  getStatusSummary,
  getUpcomingInterviews,
  getCandidatesNeedingAction,
} from '../../api/admin';
import { AppPerJob, StatusSummary, UpcomingInterview } from '../../types';
import Layout from '../../components/layout/Layout';
import Card, { CardHeader } from '../../components/ui/Card';
import { PageSpinner } from '../../components/ui/Spinner';
import Alert from '../../components/ui/Alert';

const STATUS_COLORS: Record<string, string> = {
  applied:     '#94a3b8',
  shortlisted: '#fbbf24',
  interview:   '#3b82f6',
  offered:     '#10b981',
  rejected:    '#ef4444',
};

const PIPELINE_ORDER = ['applied', 'shortlisted', 'interview', 'offered', 'rejected'];

interface MetricCardProps { label: string; value: string | number; }
function MetricCard({ label, value }: MetricCardProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 text-center">
      <p className="text-3xl font-bold text-gray-900">{value}</p>
      <p className="text-sm text-gray-500 mt-1">{label}</p>
    </div>
  );
}

export default function RecruiterAnalytics() {
  const [appsPerJob, setAppsPerJob] = useState<AppPerJob[]>([]);
  const [statusSummary, setStatusSummary] = useState<StatusSummary>({});
  const [upcomingInterviews, setUpcomingInterviews] = useState<UpcomingInterview[]>([]);
  const [pendingAction, setPendingAction] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.allSettled([
      getRecruiterAppsPerJob(),
      getStatusSummary(),
      getUpcomingInterviews(),
      getCandidatesNeedingAction(),
    ]).then(([apj, ss, ui, pa]) => {
      if (apj.status === 'fulfilled') setAppsPerJob(apj.value);
      if (ss.status === 'fulfilled') setStatusSummary(ss.value);
      if (ui.status === 'fulfilled') setUpcomingInterviews(ui.value);
      if (pa.status === 'fulfilled') setPendingAction(pa.value as unknown[]);
    }).catch(() => setError('Failed to load analytics')).finally(() => setLoading(false));
  }, []);

  const totalApps = appsPerJob.reduce((s, j) => s + j.applications, 0);

  const pipelineData = PIPELINE_ORDER.map((status) => ({
    status: status.charAt(0).toUpperCase() + status.slice(1),
    count: (statusSummary[status] ?? 0) as number,
    color: STATUS_COLORS[status],
  }));

  if (loading) return <Layout><PageSpinner /></Layout>;

  return (
    <Layout>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Recruiter Analytics</h1>
          <p className="text-gray-500 mt-1">Hiring pipeline overview and monitoring</p>
        </div>

        {error && <Alert type="error">{error}</Alert>}

        {/* Metrics */}
        <div className="grid grid-cols-3 gap-4">
          <MetricCard label="Total Jobs" value={appsPerJob.length} />
          <MetricCard label="Total Applications" value={totalApps} />
          <MetricCard label="Active Status Types" value={Object.keys(statusSummary).length} />
        </div>

        {/* Pipeline bar chart */}
        <Card>
          <CardHeader title="Hiring Pipeline Overview" />
          {pipelineData.some((d) => d.count > 0) ? (
            <>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={pipelineData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <XAxis dataKey="status" tick={{ fontSize: 13 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                    {pipelineData.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>

              <div className="grid grid-cols-3 gap-4 mt-5 pt-5 border-t border-gray-100">
                <div className="text-center">
                  <p className="text-xl font-bold text-gray-900">{statusSummary['shortlisted'] ?? 0}</p>
                  <p className="text-sm text-gray-500">Shortlisted</p>
                </div>
                <div className="text-center">
                  <p className="text-xl font-bold text-gray-900">{statusSummary['interview'] ?? 0}</p>
                  <p className="text-sm text-gray-500">Interviews</p>
                </div>
                <div className="text-center">
                  <p className="text-xl font-bold text-gray-900">{statusSummary['offered'] ?? 0}</p>
                  <p className="text-sm text-gray-500">Offers Made</p>
                </div>
              </div>
            </>
          ) : (
            <Alert type="info">No pipeline data available yet.</Alert>
          )}
        </Card>

        {/* Applications per job */}
        <Card>
          <CardHeader title="Applications per Job" />
          {appsPerJob.length === 0 ? (
            <Alert type="info">No job data available.</Alert>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-2 font-medium text-gray-500">Job Title</th>
                  <th className="text-right py-2 font-medium text-gray-500">Applications</th>
                </tr>
              </thead>
              <tbody>
                {appsPerJob.map((job) => (
                  <tr key={job.job_id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                    <td className="py-3 font-medium text-gray-900">{job.job_title}</td>
                    <td className="py-3 text-right text-gray-700">{job.applications}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        {/* Upcoming interviews */}
        <Card>
          <CardHeader title="Upcoming Interviews" />
          {upcomingInterviews.length === 0 ? (
            <Alert type="info">No upcoming interviews.</Alert>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-2 font-medium text-gray-500">Candidate</th>
                  <th className="text-left py-2 font-medium text-gray-500">Job</th>
                  <th className="text-left py-2 font-medium text-gray-500">Date & Time</th>
                  <th className="text-left py-2 font-medium text-gray-500">Type</th>
                </tr>
              </thead>
              <tbody>
                {upcomingInterviews.map((iv, i) => (
                  <tr key={i} className="border-b border-gray-100 last:border-0">
                    <td className="py-3 font-medium text-gray-900">{iv.candidate_name}</td>
                    <td className="py-3 text-gray-600">{iv.job_title}</td>
                    <td className="py-3 text-gray-600">{new Date(iv.scheduled_at).toLocaleString()}</td>
                    <td className="py-3 text-gray-600 capitalize">{iv.interview_type}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        {/* Candidates needing action */}
        <Card>
          <CardHeader title="Hiring Actions Pending" subtitle="Candidates delayed in the pipeline" />
          {(pendingAction as { candidate_name?: string; job_title?: string; status?: string; applied_at?: string }[]).length === 0 ? (
            <Alert type="success">No candidates pending action.</Alert>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-2 font-medium text-gray-500">Candidate</th>
                  <th className="text-left py-2 font-medium text-gray-500">Job</th>
                  <th className="text-left py-2 font-medium text-gray-500">Status</th>
                  <th className="text-left py-2 font-medium text-gray-500">Applied</th>
                </tr>
              </thead>
              <tbody>
                {(pendingAction as { candidate_name?: string; job_title?: string; status?: string; applied_at?: string }[]).map((c, i) => (
                  <tr key={i} className="border-b border-gray-100 last:border-0">
                    <td className="py-3 font-medium text-gray-900">{c.candidate_name}</td>
                    <td className="py-3 text-gray-600">{c.job_title}</td>
                    <td className="py-3 text-gray-600 capitalize">{c.status}</td>
                    <td className="py-3 text-gray-500">{c.applied_at ? new Date(c.applied_at).toLocaleDateString() : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </Layout>
  );
}
