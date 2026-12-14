import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, extractErrorMessage } from '../lib/api';
import { useAuth } from '../context/auth-context';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ErrorState, PageSkeleton } from '../components/ui/States';

export default function ReportPage() {
  const { meetingId } = useParams();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { setDemoMode } = useAuth();

  async function loadReport() {
    if (!meetingId) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/reports/${meetingId}`);
      const payload = res.data?.data;
      setData(payload);
      if (payload?.report?.demo_mode) setDemoMode(true);
    } catch (err) {
      setError(extractErrorMessage(err, 'Report not found'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReport();
  }, [meetingId]);

  if (loading) return <PageSkeleton rows={3} />;
  if (error || !data) return <ErrorState message={error || 'Report not found'} onRetry={loadReport} />;

  const { meeting, request, participants = [], invitations = [], report } = data;

  return (
    <div className="space-y-6">
      <div>
        <Link to="/reports" className="text-sm font-medium text-blue-600 hover:underline">
          ← Back to reports
        </Link>
        <div className="flex items-center justify-between mt-2">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Call Report</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {request?.prospect_name ? `${request.prospect_name} (${request.prospect_email})` : `Room ${meeting.room_id}`}
            </p>
          </div>
          <StatusBadge status={meeting.status} />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 mb-3">1. Features Shown</h2>
          <ul className="space-y-1.5 text-sm text-slate-700">
            {(report.features_shown ?? []).length === 0 ? (
              <li className="text-slate-400">None recorded</li>
            ) : (
              report.features_shown.map((f: string, i: number) => <li key={i}>• {f}</li>)
            )}
          </ul>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 mb-3">2. Customer Needs</h2>
          <ul className="space-y-1.5 text-sm text-slate-700">
            {(report.customer_needs ?? []).length === 0 ? (
              <li className="text-slate-400">None recorded</li>
            ) : (
              report.customer_needs.map((n: string, i: number) => <li key={i}>• {n}</li>)
            )}
          </ul>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 mb-3">3. Requirements</h2>
          <ul className="space-y-1.5 text-sm text-slate-700">
            {(report.requirements ?? []).length === 0 ? (
              <li className="text-slate-400">None recorded</li>
            ) : (
              report.requirements.map((r: string, i: number) => <li key={i}>• {r}</li>)
            )}
          </ul>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 mb-3">4. Sentiment</h2>
          <div className="space-y-2 text-sm">
            {(report.sentiment ?? []).length === 0 ? (
              <p className="text-slate-400">No sentiment data</p>
            ) : (
              report.sentiment.map((s: any, i: number) => (
                <div key={i} className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                  <span className="font-medium text-slate-800">{s.topic}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100 text-xs font-medium capitalize">
                    {s.sentiment}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs md:col-span-2">
          <h2 className="text-sm font-bold text-slate-900 mb-2">5. Business Analysis</h2>
          <p className="text-sm text-slate-700 leading-relaxed">
            {report.business_analysis || 'No analysis available.'}
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 mb-3">6. Handoffs & Open Questions</h2>
          <ul className="space-y-1.5 text-sm text-slate-700">
            {[...(report.handoffs ?? []), ...(report.open_questions ?? [])].length === 0 ? (
              <li className="text-slate-400">None</li>
            ) : (
              [...(report.handoffs ?? []), ...(report.open_questions ?? [])].map((q: string, i: number) => (
                <li key={i}>• {q}</li>
              ))
            )}
          </ul>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Participants & Invitations</h2>
          <div className="space-y-2 text-xs text-slate-700">
            {participants.map((p: any) => (
              <div key={p.id} className="flex justify-between">
                <span>
                  <strong>{p.kind}</strong> {p.user_name ? `(${p.user_name})` : ''}
                </span>
                <span className="text-slate-500">{p.joined_at}</span>
              </div>
            ))}
            {invitations.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                {invitations.map((inv: any) => (
                  <div key={inv.id} className="flex justify-between items-center">
                    <span>Invite → {inv.user_name || 'Teammate'}</span>
                    <StatusBadge status={inv.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
