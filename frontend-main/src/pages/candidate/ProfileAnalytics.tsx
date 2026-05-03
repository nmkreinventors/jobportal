import { useEffect, useState } from 'react';
import { Eye, Send, Star, Bookmark, TrendingUp } from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { getProfileAnalytics } from '../../api/candidate';
import { CandidateAnalytics } from '../../types';
import Layout from '../../components/layout/Layout';
import Card, { CardHeader } from '../../components/ui/Card';
import { PageSpinner } from '../../components/ui/Spinner';
import Alert from '../../components/ui/Alert';

const STATUS_COLORS: Record<string, string> = {
  Applied:     '#94a3b8',
  Shortlisted: '#fbbf24',
  Interview:   '#3b82f6',
  Offered:     '#10b981',
  Rejected:    '#ef4444',
};

const STATUS_MAP: Record<string, string> = {
  applied: 'Applied',
  shortlisted: 'Shortlisted',
  interview: 'Interview',
  offered: 'Offered',
  rejected: 'Rejected',
};

interface MetricCardProps { icon: React.ReactNode; label: string; value: string | number; }
function MetricCard({ icon, label, value }: MetricCardProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 flex items-center gap-4">
      <div className="h-12 w-12 rounded-xl bg-brand-50 flex items-center justify-center text-brand-600">
        {icon}
      </div>
      <div>
        <p className="text-2xl font-bold text-gray-900">{value}</p>
        <p className="text-sm text-gray-500">{label}</p>
      </div>
    </div>
  );
}

export default function ProfileAnalytics() {
  const [data, setData] = useState<CandidateAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getProfileAnalytics()
      .then(setData)
      .catch(() => setError('Failed to load analytics data'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Layout><PageSpinner /></Layout>;

  const pieData = data
    ? Object.entries(STATUS_MAP)
        .map(([key, label]) => ({ name: label, value: data.application_breakdown[key as keyof typeof data.application_breakdown] ?? 0 }))
        .filter((d) => d.value > 0)
    : [];

  const tableRows = Object.entries(STATUS_MAP).map(([key, label]) => ({
    status: label,
    count: data?.application_breakdown[key as keyof typeof data.application_breakdown] ?? 0,
  }));

  return (
    <Layout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Application Analytics</h1>
          <p className="text-gray-500 mt-1">Track your job application progress and profile reach</p>
        </div>

        {error && <Alert type="error">{error}</Alert>}

        {data && (
          <>
            {/* Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard icon={<Eye size={22} />} label="Profile Views" value={data.profile_views} />
              <MetricCard icon={<Send size={22} />} label="Applications" value={data.total_applications} />
              <MetricCard icon={<TrendingUp size={22} />} label="Profile Score" value={`${data.profile_score}%`} />
              <MetricCard icon={<Bookmark size={22} />} label="Saved Jobs" value={data.saved_jobs} />
            </div>

            <div className="grid lg:grid-cols-2 gap-6">
              {/* Pie chart */}
              <Card>
                <CardHeader title="Application Status Breakdown" />
                {pieData.length === 0 ? (
                  <Alert type="info">No application activity yet.</Alert>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={100}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {pieData.map((entry) => (
                          <Cell key={entry.name} fill={STATUS_COLORS[entry.name]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </Card>

              {/* Table */}
              <Card>
                <CardHeader title="Detailed Status Count" />
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="text-left py-2 font-medium text-gray-500">Status</th>
                      <th className="text-right py-2 font-medium text-gray-500">Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.map((row) => (
                      <tr key={row.status} className="border-b border-gray-100 last:border-0">
                        <td className="py-3">
                          <span className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ background: STATUS_COLORS[row.status] }}
                            />
                            {row.status}
                          </span>
                        </td>
                        <td className="py-3 text-right font-semibold text-gray-900">{row.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
