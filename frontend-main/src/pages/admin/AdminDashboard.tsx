import { useEffect, useState } from 'react';
import {
  getAppsPerJob, getStatusSummary, getUpcomingInterviews,
  getJobPerformance, getRecentResumes,
} from '../../api/admin';
import { AppPerJob, StatusSummary, UpcomingInterview } from '../../types';
import Layout from '../../components/layout/Layout';
import Card, { CardHeader } from '../../components/ui/Card';
import { PageSpinner } from '../../components/ui/Spinner';
import Alert from '../../components/ui/Alert';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const STATUS_COLORS: Record<string, string> = {
  applied:     '#94a3b8',
  shortlisted: '#fbbf24',
  interview:   '#3b82f6',
  offered:     '#10b981',
  rejected:    '#ef4444',
};

export default function AdminDashboard() {
  const [appsPerJob, setAppsPerJob] = useState<AppPerJob[]>([]);
  const [statusSummary, setStatusSummary] = useState<StatusSummary>({});
  const [upcomingInterviews, setUpcomingInterviews] = useState<UpcomingInterview[]>([]);
  const [jobPerformance, setJobPerformance] = useState<unknown[]>([]);
  const [recentResumes, setRecentResumes] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.allSettled([
      getAppsPerJob(),
      getStatusSummary(),
      getUpcomingInterviews(),
      getJobPerformance(),
      getRecentResumes(),
    ]).then(([apj, ss, ui, jp, rr]) => {
      if (apj.status === 'fulfilled') setAppsPerJob(apj.value);
      if (ss.status === 'fulfilled') setStatusSummary(ss.value);
      if (ui.status === 'fulfilled') setUpcomingInterviews(ui.value);
      if (jp.status === 'fulfilled') setJobPerformance(jp.value as unknown[]);
      if (rr.status === 'fulfilled') setRecentResumes(rr.value as unknown[]);
    }).catch(() => setError('Failed to load dashboard data')).finally(() => setLoading(false));
  }, []);

  const totalApps = appsPerJob.reduce((s, j) => s + j.applications, 0);

  const statusChartData = Object.entries(statusSummary).map(([key, value]) => ({
    status: key.charAt(0).toUpperCase() + key.slice(1),
    count: value as number,
    color: STATUS_COLORS[key] ?? '#94a3b8',
  }));

  if (loading) return <Layout><PageSpinner /></Layout>;

  return (
    <Layout>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
          <p className="text-gray-500 mt-1">Platform-wide analytics and monitoring</p>
        </div>

        {error && <Alert type="error">{error}</Alert>}

        {/* Metrics */}
        <div className="grid grid-cols-3 gap-4">
          {[
            { label: 'Total Jobs', value: appsPerJob.length },
            { label: 'Total Applications', value: totalApps },
            { label: 'Status Types', value: Object.keys(statusSummary).length },
          ].map((m) => (
            <div key={m.label} className="bg-white rounded-xl border border-gray-200 p-5 text-center">
              <p className="text-3xl font-bold text-gray-900">{m.value}</p>
              <p className="text-sm text-gray-500 mt-1">{m.label}</p>
            </div>
          ))}
        </div>

        {/* Status chart */}
        <Card>
          <CardHeader title="Applications by Status" />
          {statusChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={statusChartData}>
                <XAxis dataKey="status" tick={{ fontSize: 13 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {statusChartData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : <Alert type="info">No data available.</Alert>}
        </Card>

        {/* Applications per job */}
        <Card>
          <CardHeader title="Applications per Job" />
          {appsPerJob.length === 0 ? (
            <Alert type="info">No job data.</Alert>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-2 font-medium text-gray-500">Job Title</th>
                  <th className="text-right py-2 font-medium text-gray-500">Applications</th>
                </tr>
              </thead>
              <tbody>
                {appsPerJob.map((j) => (
                  <tr key={j.job_id} className="border-b border-gray-100 last:border-0">
                    <td className="py-3 font-medium text-gray-900">{j.job_title}</td>
                    <td className="py-3 text-right text-gray-700">{j.applications}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        {/* Job performance */}
        {jobPerformance.length > 0 && (
          <Card>
            <CardHeader title="Job Performance" />
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200">
                    {Object.keys((jobPerformance[0] as Record<string, unknown>)).map((k) => (
                      <th key={k} className="text-left py-2 font-medium text-gray-500 capitalize">{k.replace(/_/g, ' ')}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(jobPerformance as Record<string, unknown>[]).map((row, i) => (
                    <tr key={i} className="border-b border-gray-100 last:border-0">
                      {Object.values(row).map((v, j) => (
                        <td key={j} className="py-3 text-gray-700">{String(v)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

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
                  <th className="text-left py-2 font-medium text-gray-500">Scheduled</th>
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

        {/* Recent resumes */}
        {recentResumes.length > 0 && (
          <Card>
            <CardHeader title="Recently Uploaded Resumes" />
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200">
                    {Object.keys((recentResumes[0] as Record<string, unknown>)).map((k) => (
                      <th key={k} className="text-left py-2 font-medium text-gray-500 capitalize">{k.replace(/_/g, ' ')}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(recentResumes as Record<string, unknown>[]).map((row, i) => (
                    <tr key={i} className="border-b border-gray-100 last:border-0">
                      {Object.values(row).map((v, j) => (
                        <td key={j} className="py-3 text-gray-700">{String(v)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </Layout>
  );
}
