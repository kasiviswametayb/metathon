import { useEffect, useState } from 'react';
import { api, extractErrorMessage } from '../lib/api';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ErrorState, PageSkeleton } from '../components/ui/States';

const PROVIDERS = [
  { id: 'jitsi', name: 'Jitsi Meet', free: true, note: 'Free embedded meeting rooms, no API key required.' },
  { id: 'google-meet', name: 'Google Meet', free: false, note: 'Information only — requires paid Workspace/Meet API integration.' },
  { id: 'teams', name: 'Microsoft Teams', free: false, note: 'Information only — requires paid Graph/ACS integration.' },
];

export default function IntegrationsPage() {
  const [connections, setConnections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadConnections() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/integrations');
      setConnections(res.data?.data ?? []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load integrations'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadConnections();
  }, []);

  async function connect(provider: string) {
    try {
      const res = await api.post(`/integrations/${provider}/connect`);
      const updated = res.data?.data;
      setConnections((prev) =>
        prev.some((c) => c.provider === provider)
          ? prev.map((c) => (c.provider === provider ? { ...c, ...updated } : c))
          : [...prev, updated]
      );
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update integration'));
    }
  }

  if (loading) return <PageSkeleton rows={3} />;
  if (error) return <ErrorState message={error} onRetry={loadConnections} />;

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Integrations</h1>
        <p className="text-sm text-slate-600 mt-1">Video room providers available for live demos.</p>
      </div>

      <div className="space-y-3">
        {PROVIDERS.map((p) => {
          const conn = connections.find((c) => c.provider === p.id);
          const status = conn?.status ?? (p.free ? 'connected' : 'not_connected');
          const connected = status === 'connected';
          return (
            <div key={p.id} className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm flex items-center justify-between gap-4">
              <div>
                <h3 className="font-semibold text-slate-900">{p.name}</h3>
                <p className="text-sm text-slate-600 mt-0.5">{p.note}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <StatusBadge status={status} />
                {!connected && (
                  <button
                    onClick={() => void connect(p.id)}
                    disabled={!p.free}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                      p.free
                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                        : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {p.free ? 'Connect' : 'Paid key required'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
