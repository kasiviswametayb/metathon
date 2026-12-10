import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, extractErrorMessage } from '../lib/api';
import type { Agent } from '../lib/schemas';
import { useAuth } from '../context/auth-context';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ErrorState, PageSkeleton } from '../components/ui/States';

export default function AgentDetailPage() {
  const { id } = useParams();
  const [agent, setAgent] = useState<Agent | null>(null);
  const [loading, setLoading] = useState(true);
  const [scraping, setScraping] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const { user, setDemoMode } = useAuth();

  async function loadAgent() {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/agents/${id}`);
      setAgent(res.data?.data ?? null);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load agent'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAgent();
  }, [id]);

  async function runScrape() {
    if (!agent || !agent.sources?.[0]) return;
    setScraping(true);
    setError('');
    setToast('');
    try {
      const res = await api.post('/sources', {
        agentId: agent.id,
        url: agent.sources[0].origin,
      });
      if (res.data?.data?.demoMode) {
        setDemoMode(true);
      }
      setToast('Knowledge refreshed successfully.');
      await loadAgent();
    } catch (err) {
      setError(extractErrorMessage(err, 'Scraping failed'));
    } finally {
      setScraping(false);
    }
  }

  if (loading) return <PageSkeleton rows={2} />;
  if (error && !agent) return <ErrorState message={error} onRetry={loadAgent} />;
  if (!agent) return null;

  const source = agent.sources?.[0];
  const isAdmin = user?.role === 'ADMIN';

  return (
    <div className="space-y-6">
      <div>
        <Link to="/agents" className="text-sm text-blue-600 hover:underline">
          ← Back to agents
        </Link>
        <div className="flex items-center justify-between mt-2">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{agent.name}</h1>
            <StatusBadge status={agent.status} />
          </div>
          {isAdmin && source && (
            <button
              onClick={runScrape}
              disabled={scraping}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              {scraping ? 'Scraping...' : 'Re-scrape URL'}
            </button>
          )}
        </div>
      </div>

      {toast && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2.5 rounded-lg text-sm">
          {toast}
        </div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2.5 rounded-lg text-sm">
          {error}
        </div>
      )}

      {source && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Knowledge Source ({source.type.toUpperCase()})</h2>
            <StatusBadge status={source.status} />
          </div>
          <p className="text-sm text-blue-600 break-all">{source.origin}</p>
          {source.text && (
            <pre className="mt-3 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700 whitespace-pre-wrap max-h-48 overflow-y-auto">
              {source.text}
            </pre>
          )}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">
          Extracted Features ({agent.features?.length ?? 0})
        </h2>
        {!agent.features || agent.features.length === 0 ? (
          <p className="text-sm text-slate-500">No features extracted yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {agent.features.map((f) => (
              <li key={f.id} className="py-2.5">
                <p className="text-sm font-medium text-slate-900">{f.name}</p>
                {f.description && <p className="text-xs text-slate-600 mt-0.5">{f.description}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
