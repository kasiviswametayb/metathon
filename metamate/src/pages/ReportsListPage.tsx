import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, extractErrorMessage } from '../lib/api';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, ErrorState, PageSkeleton } from '../components/ui/States';

export default function ReportsListPage() {
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadReports() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/reports');
      setReports(res.data?.data ?? []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load reports'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReports();
  }, []);

  if (loading) return <PageSkeleton rows={3} />;
  if (error) return <ErrorState message={error} onRetry={loadReports} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Meeting Reports</h1>
        <p className="text-sm text-slate-500 mt-1">Post-call summaries, customer requirements, and sentiment.</p>
      </div>

      {reports.length === 0 ? (
        <EmptyState
          title="No reports yet"
          description="Reports are automatically generated and emailed when a meeting ends."
        />
      ) : (
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4 font-semibold">Prospect</th>
                <th className="py-3.5 px-4 font-semibold">Agent</th>
                <th className="py-3.5 px-4 font-semibold">Status</th>
                <th className="py-3.5 px-4 font-semibold">Generated</th>
                <th className="py-3.5 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reports.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 transition">
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-slate-900">{r.prospect_name || 'Prospect'}</div>
                    <div className="text-xs text-slate-500">{r.prospect_email || r.room_id}</div>
                  </td>
                  <td className="py-3.5 px-4 font-medium text-slate-700">{r.agent_name || '—'}</td>
                  <td className="py-3.5 px-4">
                    <StatusBadge status={r.meeting_status} />
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-500">{r.created_at}</td>
                  <td className="py-3.5 px-4 text-right">
                    <Link
                      to={`/reports/${r.meeting_id}`}
                      className="inline-block bg-blue-50 text-blue-700 hover:bg-blue-100 px-2.5 py-1 rounded-lg font-semibold text-xs transition"
                    >
                      Open report →
                    </Link>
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
