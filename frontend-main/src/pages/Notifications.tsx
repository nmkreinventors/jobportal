import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { getNotifications } from '../api/notifications';
import { Notification } from '../types';
import Layout from '../components/layout/Layout';
import Card from '../components/ui/Card';
import { PageSpinner } from '../components/ui/Spinner';
import Alert from '../components/ui/Alert';

export default function Notifications() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getNotifications()
      .then(setNotifications)
      .catch(() => setError('Failed to load notifications'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Layout>
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-10 w-10 rounded-xl bg-brand-50 flex items-center justify-center text-brand-600">
            <Bell size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
            <p className="text-gray-500 text-sm">Your latest updates and alerts</p>
          </div>
        </div>

        {error && <Alert type="error">{error}</Alert>}
        {loading && <PageSpinner />}
        {!loading && notifications.length === 0 && !error && (
          <Alert type="info">You have no notifications yet.</Alert>
        )}

        <div className="space-y-3">
          {notifications.map((n) => (
            <Card key={n.id} className={n.is_read ? '' : 'border-brand-200 bg-brand-50/30'}>
              <div className="flex items-start gap-3">
                <div className={`h-2 w-2 rounded-full mt-2 shrink-0 ${n.is_read ? 'bg-gray-300' : 'bg-brand-500'}`} />
                <div className="flex-1">
                  <p className="font-medium text-gray-900">{n.title}</p>
                  <p className="text-sm text-gray-600 mt-0.5">{n.message}</p>
                  <p className="text-xs text-gray-400 mt-2">
                    {new Date(n.created_at).toLocaleString()}
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </Layout>
  );
}
