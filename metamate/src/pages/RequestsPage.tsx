import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, extractErrorMessage } from '../lib/api';
import type { DemoRequest } from '../lib/schemas';
import { useAuth } from '../context/auth-context';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, ErrorState, PageSkeleton } from '../components/ui/States';

const FILTERS = ['all', 'pending', 'scheduled', 'live', 'ended'] as const;

export default function RequestsPage() {
  const [requests, setRequests] = useState<DemoRequest[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [loading, setLoading] = useState(true);
  const [runningScheduler, setRunningScheduler] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const { user } = useAuth();

  async function loadRequests() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/requests', { params: filter === 'all' ? {} : { status: filter } });
      setRequests(res.data?.data ?? []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load requests'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRequests();
  }, [filter]);

  async function runSchedulerNow() {
    setRunningScheduler(true);
    setToast('');
    setError('');
    try {
      const res = await api.post('/scheduler/run');
      const { processed, failed } = res.data?.data ?? { processed: 0, failed: 0 };
      setToast(`Scheduler ran: ${processed} scheduled, ${failed} failed.`);
      await loadRequests();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to run scheduler'));
    } finally {
      setRunningScheduler(false);
    }
  }

  function copyRoomLink(roomId: string) {
    const url = `${window.location.origin}/meet/${roomId}`;
    void navigator.clipboard.writeText(url);
    setToast('Room link copied to clipboard.');
  }

  if (loading) return <PageSkeleton rows={4} />;
  if (error && requests.length === 0) return <ErrorState message={error} onRetry={loadRequests} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Demo Requests</h1>
          <p className="text-sm text-slate-500 mt-1">
            Pending requests are scheduled every 5 minutes and emailed a private room link.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {user?.role === 'ADMIN' && (
            <button
              onClick={runSchedulerNow}
              disabled={runningScheduler}
              className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 shadow-xs transition"
            >
              {runningScheduler ? 'Running...' : 'Run scheduler now'}
            </button>
          )}
          <button
            onClick={loadRequests}
            className="bg-white border border-slate-200 text-slate-700 px-3.5 py-2 rounded-xl text-sm font-medium hover:bg-slate-50 shadow-2xs transition"
          >
            Refresh
          </button>
        </div>
      </div>

      {toast && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-sm font-medium">
          {toast}
        </div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-medium">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold capitalize transition ${
              filter === f
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {requests.length === 0 ? (
        <EmptyState
          title="No requests found"
          description="Prospects can submit demo requests from the public /request page."
        />
      ) : (
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4 font-semibold">Prospect</th>
                <th className="py-3.5 px-4 font-semibold">Agent</th>
                <th className="py-3.5 px-4 font-semibold">Preferred Time</th>
                <th className="py-3.5 px-4 font-semibold">Status</th>
                <th className="py-3.5 px-4 font-semibold text-right">Room</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 transition">
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-slate-900">{r.prospect_name}</div>
                    <div className="text-xs text-slate-500">{r.prospect_email}</div>
                  </td>
                  <td className="py-3.5 px-4 font-medium text-slate-700">{r.agent_name || r.agent_id}</td>
                  <td className="py-3.5 px-4 text-slate-500">{r.preferred_time || '—'}</td>
                  <td className="py-3.5 px-4">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="py-3.5 px-4 text-right space-x-2">
                    {r.room_id && r.status !== 'ended' && (
                      <>
                        <Link
                          to={`/meet/${r.room_id}`}
                          className="inline-block bg-blue-50 text-blue-700 hover:bg-blue-100 px-2.5 py-1 rounded-lg font-semibold text-xs transition"
                        >
                          Open room
                        </Link>
                        <button
                          onClick={() => copyRoomLink(r.room_id!)}
                          className="text-slate-500 hover:text-slate-800 text-xs font-medium px-2 py-1 rounded-lg hover:bg-slate-100 transition"
                        >
                          Copy link
                        </button>
                      </>
                    )}
                    {r.room_id && r.status === 'ended' && (
                      <Link
                        to={`/reports/${r.room_id}`}
                        className="inline-block text-blue-600 hover:underline font-semibold text-xs"
                      >
                        View report →
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
