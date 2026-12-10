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
        <h1 className="text-2xl font-bold text-slate-900">Meeting Reports</h1>
        <p className="text-sm text-slate-600 mt-1">Post-call summaries, customer requirements, and sentiment.</p>
      </div>

      {reports.length === 0 ? (
        <EmptyState
          title="No reports yet"
          description="Reports are automatically generated and emailed when a meeting ends."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <th className="py-3 px-4 font-semibold">Prospect</th>
                <th className="py-3 px-4 font-semibold">Agent</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Generated</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reports.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{r.prospect_name || 'Prospect'}</div>
                    <div className="text-xs text-slate-500">{r.prospect_email || r.room_id}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-700">{r.agent_name || '—'}</td>
                  <td className="py-3 px-4">
                    <StatusBadge status={r.meeting_status} />
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-500">{r.created_at}</td>
                  <td className="py-3 px-4 text-right">
                    <Link to={`/reports/${r.meeting_id}`} className="text-blue-600 hover:underline font-medium text-xs">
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
