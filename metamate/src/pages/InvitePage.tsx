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
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="bg-white border border-slate-200 rounded-lg shadow-sm max-w-md w-full p-8 space-y-5">
        <h1 className="text-xl font-bold text-slate-900">Teammate Handoff Invite</h1>

        {loading ? (
          <div className="h-24 bg-slate-100 rounded animate-pulse" />
        ) : error ? (
          <div className="space-y-4">
            <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg">{error}</div>
            <Link to="/requests" className="text-sm text-blue-600 hover:underline">
              Back to dashboard
            </Link>
          </div>
        ) : declined ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">You declined this handoff invitation.</p>
            <Link to="/requests" className="text-sm text-blue-600 hover:underline">
              Back to dashboard
            </Link>
          </div>
        ) : invite ? (
          <div className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Prospect</span>
                <span className="font-medium text-slate-900">{invite.prospectName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Product Agent</span>
                <span className="font-medium text-slate-900">{invite.agentName}</span>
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
                  className="flex-1 bg-blue-600 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
                >
                  {acting ? 'Joining...' : 'Accept & Join Room'}
                </button>
                <button
                  onClick={handleDecline}
                  disabled={acting}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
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
