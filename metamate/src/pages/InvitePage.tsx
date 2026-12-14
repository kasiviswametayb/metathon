import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api, extractErrorMessage } from '../lib/api';
import { useAuth } from '../context/auth-context';
import { PageSkeleton } from '../components/ui/States';
import { StatusBadge } from '../components/ui/StatusBadge';

export default function InvitePage() {
  const { token } = useParams();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [invite, setInvite] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');
  const [declined, setDeclined] = useState(false);

  useEffect(() => {
    if (authLoading || !user || !token) return;
    setLoading(true);
    api
      .get(`/invitations/${token}`)
      .then((res) => setInvite(res.data?.data))
      .catch((err) => setError(extractErrorMessage(err, 'Unable to load invitation')))
      .finally(() => setLoading(false));
  }, [authLoading, user, token]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 p-8 max-w-md mx-auto">
        <PageSkeleton rows={1} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} replace />;
  }

  async function handleAccept() {
    if (!token) return;
    setActing(true);
    setError('');
    try {
      const res = await api.post(`/invitations/${token}/accept`);
      const roomId = res.data?.data?.roomId;
      navigate(`/meet/${roomId}`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not accept invitation'));
      setActing(false);
    }
  }

  async function handleDecline() {
    if (!token) return;
    setActing(true);
    setError('');
    try {
      await api.post(`/invitations/${token}/decline`);
      setDeclined(true);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not decline invitation'));
    } finally {
      setActing(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-blue-50/40 to-indigo-50/60 flex items-center justify-center p-6">
      <div className="bg-white/95 backdrop-blur-xs border border-slate-200/90 rounded-2xl shadow-lg shadow-slate-200/60 max-w-md w-full p-8 space-y-5">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center text-xs font-bold shadow-xs">
            M
          </span>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Teammate Handoff Invite</h1>
        </div>

        {loading ? (
          <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
        ) : error ? (
          <div className="space-y-4">
            <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3.5 rounded-xl">{error}</div>
            <Link to="/requests" className="text-sm font-semibold text-blue-600 hover:underline">
              Back to dashboard
            </Link>
          </div>
        ) : declined ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">You declined this handoff invitation.</p>
            <Link to="/requests" className="text-sm font-semibold text-blue-600 hover:underline">
              Back to dashboard
            </Link>
          </div>
        ) : invite ? (
          <div className="space-y-4">
            <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Prospect</span>
                <span className="font-semibold text-slate-900">{invite.prospectName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Product Agent</span>
                <span className="font-semibold text-slate-900">{invite.agentName}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Invite Status</span>
                <StatusBadge status={invite.status} />
              </div>
            </div>

            {invite.status === 'sent' ? (
              <div className="flex gap-3">
                <button
                  onClick={handleAccept}
                  disabled={acting}
                  className="flex-1 bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 shadow-sm transition"
                >
                  {acting ? 'Joining...' : 'Accept & Join Room'}
                </button>
                <button
                  onClick={handleDecline}
                  disabled={acting}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
                >
                  Decline
                </button>
              </div>
            ) : (
              <p className="text-sm text-slate-600">
                This invitation is no longer active ({invite.status}).
              </p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
