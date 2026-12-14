import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, extractErrorMessage } from '../lib/api';
import type { Agent } from '../lib/schemas';
import { useAuth } from '../context/auth-context';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, ErrorState, PageSkeleton } from '../components/ui/States';
import { ConfirmModal } from '../components/ui/ConfirmModal';

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Agent | null>(null);
  const { user } = useAuth();
  const navigate = useNavigate();

  async function loadAgents() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/agents');
      setAgents(res.data?.data ?? []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load agents'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAgents();
  }, []);

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await api.delete(`/agents/${deleteTarget.id}`);
      setAgents((prev) => prev.filter((a) => a.id !== deleteTarget.id));
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete agent'));
    } finally {
      setDeleteTarget(null);
    }
  }

  if (loading) return <PageSkeleton rows={3} />;
  if (error) return <ErrorState message={error} onRetry={loadAgents} />;

  const isAdmin = user?.role === 'ADMIN';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Agents</h1>
          <p className="text-sm text-slate-500 mt-1">Product agents trained from your live website knowledge.</p>
        </div>
        {isAdmin && (
          <button
            onClick={() => navigate('/agents/new')}
            className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:from-blue-700 hover:to-indigo-700 shadow-xs transition"
          >
            + New agent
          </button>
        )}
      </div>

      {agents.length === 0 ? (
        <EmptyState
          title="No agents yet"
          description="Create an agent with a product URL so it can learn features and guide prospects."
          actionLabel={isAdmin ? 'Create your first agent' : undefined}
          onAction={isAdmin ? () => navigate('/agents/new') : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {agents.map((a) => (
            <div key={a.id} className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs hover:shadow-md hover:border-slate-300/80 flex flex-col justify-between gap-4 transition">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-slate-900 text-base">{a.name}</h3>
                  <StatusBadge status={a.status} />
                </div>
                {a.sources?.[0]?.origin && (
                  <p className="text-xs text-slate-500 truncate bg-slate-50 border border-slate-100 px-2.5 py-1.5 rounded-lg">
                    {a.sources[0].origin}
                  </p>
                )}
                <p className="text-xs font-medium text-slate-600">
                  {a.featureCount ?? 0} feature{(a.featureCount ?? 0) === 1 ? '' : 's'} learned
                </p>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <Link to={`/agents/${a.id}`} className="text-sm font-semibold text-blue-600 hover:text-blue-700 hover:underline">
                  View details →
                </Link>
                {isAdmin && (
                  <button
                    onClick={() => setDeleteTarget(a)}
                    className="text-xs font-semibold text-red-600 hover:text-red-700 px-2 py-1 rounded-lg hover:bg-red-50 transition"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete agent"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? Its knowledge sources and features will be removed.`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
