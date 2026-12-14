import { useEffect, useState } from 'react';
import { api, extractErrorMessage } from '../lib/api';
import { useAuth } from '../context/auth-context';
import { ErrorState, PageSkeleton } from '../components/ui/States';

export default function AnalyticsPage() {
  const [summary, setSummary] = useState<any>(null);
  const [byAgent, setByAgent] = useState<Record<string, { question: string; ts: string }[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { user } = useAuth();

  async function loadAnalytics() {
    setLoading(true);
    setError('');
    try {
      const sumRes = await api.get('/analytics/summary');
      setSummary(sumRes.data?.data);
      if (user?.role === 'PRODUCT' || user?.role === 'ADMIN') {
        const qRes = await api.get('/analytics/questions');
        setByAgent(qRes.data?.data ?? {});
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load analytics'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAnalytics();
  }, [user?.role]);

  if (loading) return <PageSkeleton rows={3} />;
  if (error || !summary) return <ErrorState message={error || 'No analytics data'} onRetry={loadAnalytics} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Product Analytics</h1>
        <p className="text-sm text-slate-500 mt-1">Prospect questions, confusion points, and handoff metrics.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Total Requests</p>
          <p className="text-3xl font-bold text-slate-900 mt-1.5 tabular-nums">{summary.totalRequests}</p>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Total Meetings</p>
          <p className="text-3xl font-bold text-slate-900 mt-1.5 tabular-nums">{summary.totalMeetings}</p>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Handoffs</p>
          <p className="text-3xl font-bold text-orange-600 mt-1.5 tabular-nums">{summary.handoffs}</p>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Handoff Rate</p>
          <p className="text-3xl font-bold text-blue-600 mt-1.5 tabular-nums">{summary.handoffRate}%</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Top Prospect Questions</h2>
          {(summary.topQuestions ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">No prospect questions recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {summary.topQuestions.map((q: any, i: number) => (
                <li key={i} className="py-2.5 flex justify-between gap-2">
                  <span className="text-slate-700">{q.question}</span>
                  <span className="text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-0.5 rounded-full h-fit">
                    {q.count}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Confusion Points & Handoffs</h2>
          {(summary.confusionPoints ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">No confusion points or failed actions yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {summary.confusionPoints.map((c: any, i: number) => (
                <li key={i} className="py-2.5 flex justify-between gap-2">
                  <span className="text-slate-700">{c.text}</span>
                  <span className="text-xs text-slate-400 shrink-0">{c.ts}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {Object.keys(byAgent).length > 0 && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Questions by Product Agent</h2>
          {Object.entries(byAgent).map(([agentName, items]) => (
            <div key={agentName} className="border-t border-slate-100 pt-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-blue-600 mb-2">{agentName}</h3>
              <ul className="space-y-1.5 text-sm text-slate-700">
                {items.map((item, idx) => (
                  <li key={idx}>• {item.question}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
