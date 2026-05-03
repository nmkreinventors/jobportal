import { useEffect, useState } from 'react';
import { Building2, Calendar } from 'lucide-react';
import { getMyApplications, withdrawApplication } from '../../api/applications';
import { Application } from '../../types';
import Layout from '../../components/layout/Layout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import { PageSpinner } from '../../components/ui/Spinner';
import Alert from '../../components/ui/Alert';
import StatusBadge from '../../components/shared/StatusBadge';

function normalizeStatus(status: string) {
  return status.toLowerCase().replace('applicationstatus.', '').trim();
}

export default function MyApplications() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    getMyApplications()
      .then(setApplications)
      .catch(() => setError('Failed to load applications'))
      .finally(() => setLoading(false));
  }, []);

  async function handleWithdraw(applicationId: string) {
    setWithdrawingId(applicationId);
    try {
      await withdrawApplication(applicationId);
      setApplications((prev) => prev.filter((a) => String(a.application_id) !== applicationId));
      setConfirmId(null);
    } catch {
      setError('Failed to withdraw application. Please try again.');
    } finally {
      setWithdrawingId(null);
    }
  }

  return (
    <Layout>
      <div className="max-w-3xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">My Applications</h1>
          <p className="text-gray-500 mt-1">Track the status of all jobs you've applied for</p>
        </div>

        {error && <Alert type="error" className="mb-4">{error}</Alert>}
        {loading && <PageSpinner />}

        {!loading && applications.length === 0 && !error && (
          <Alert type="info">You haven't applied for any jobs yet. <a href="/jobs" className="underline text-brand-600">Explore jobs</a></Alert>
        )}

        <div className="space-y-4">
          {applications.map((app) => {
            const appId = String(app.application_id);
            const s = normalizeStatus(app.status);
            const isWithdrawable = ['applied', 'shortlisted', 'interview'].includes(s);
            const isConfirming = confirmId === appId;

            return (
              <Card key={appId}>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold text-gray-900 text-lg">{app.job_title}</h3>
                      <StatusBadge status={app.status} />
                    </div>
                    <div className="flex flex-wrap gap-4 mt-2 text-sm text-gray-500">
                      <span className="flex items-center gap-1">
                        <Building2 size={14} />
                        {app.company_name}
                      </span>
                      <span className="flex items-center gap-1">
                        <Calendar size={14} />
                        Applied {new Date(app.applied_at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    </div>
                  </div>
                </div>
                {isWithdrawable && (
                  <div className="mt-4 pt-4 border-t border-gray-100 flex items-center gap-3">
                    {isConfirming ? (
                      <>
                        <span className="text-sm text-gray-600">Withdraw this application?</span>
                        <Button
                          size="sm"
                          variant="danger"
                          loading={withdrawingId === appId}
                          onClick={() => handleWithdraw(appId)}
                        >
                          Yes, Withdraw
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setConfirmId(null)}>
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button size="sm" variant="secondary" onClick={() => setConfirmId(appId)}>
                        Withdraw Application
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>

        {!loading && applications.length > 0 && (
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4">
            {['applied', 'shortlisted', 'interview', 'offered', 'rejected'].map((status) => {
              const count = applications.filter(
                (a) => a.status.toLowerCase().replace('applicationstatus.', '') === status
              ).length;
              if (count === 0) return null;
              return (
                <div key={status} className="bg-white rounded-xl border border-gray-200 p-4 text-center">
                  <p className="text-2xl font-bold text-gray-900">{count}</p>
                  <p className="text-sm text-gray-500 capitalize">{status}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
}
