import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, extractErrorMessage } from '../lib/api';

interface PublicAgent {
  id: string;
  name: string;
  status: string;
}

export default function RequestDemoPage() {
  const navigate = useNavigate();
  const [agents, setAgents] = useState<PublicAgent[]>([]);
  const [prospectName, setProspectName] = useState('');
  const [prospectEmail, setProspectEmail] = useState('');
  const [agentId, setAgentId] = useState('');
  const [preferredTime, setPreferredTime] = useState<any>("");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [createdRequestId, setCreatedRequestId] = useState<string | null>(null);
  const [joiningNow, setJoiningNow] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/requests/agents')
      .then((res) => {
        const list = (res.data?.data ?? []) as PublicAgent[];
        setAgents(list);
        if (list.length > 0) setAgentId(list[0].id);
      })
      .catch(() => setError('Could not load available product agents.'));
  }, []);

  const escapeHtml = (s: string) =>
    s.replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)
    );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/requests', {
        prospect_name: prospectName,
        prospect_email: prospectEmail,
        agent_id: agentId,
        preferred_time: preferredTime || null,
      });

      const room: string = res.data?.room_id || crypto.randomUUID();
      const roomUrl = `${window.location.origin}/meet/${room}`;

      const emailRes = await api.post('/mail/send', {
        to: prospectEmail,
        subject: 'Your MetaMate demo room link',
        text: `Hi ${prospectName},\n\nYour demo room is ready.\n\nOpen this link when you are ready to start:\n${roomUrl}`,
        html: `
        <p>Hi ${escapeHtml(prospectName)},</p>
        <p>Your demo room is ready.</p>
        <div style="text-align: center; margin: 20px 0;">
          <a href="${roomUrl}"
             style="background-color: #4f46e5; color: #ffffff; padding: 12px 24px;
                    text-decoration: none; border-radius: 6px; font-weight: bold;">
            Open Demo Room
          </a>
        </div>
        <p>Open the link when you are ready to start.</p>
      `,
      });

      if (emailRes.data?.ok) {
        setRoomId(room);
        setSubmitted(true);
      } else {
        setError('Failed to send email. Request saved pending email.');
      }

      setCreatedRequestId(res.data?.data?.id ?? null);
      setSubmitted(true);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to submit request'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoinNow() {
    if (!createdRequestId || joiningNow) return;
    setError('');
    setJoiningNow(true);
    try {
      const res = await api.post(`/requests/${createdRequestId}/join-now`);
      const meetPath = res.data?.data?.meetPath;
      if (meetPath) {
        navigate(meetPath);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to open meeting room'));
      setJoiningNow(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-indigo-50/50 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-lg bg-white/95 backdrop-blur-xs border border-slate-200/90 rounded-2xl shadow-lg shadow-slate-200/60 p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold shadow-xs">
              M
            </span>
            <div>
              <span className="block text-lg font-bold text-slate-900 leading-none">MetaMate</span>
              <span className="block text-[10px] font-medium text-slate-400 uppercase tracking-wider mt-0.5">
                Interactive AI Walkthrough
              </span>
            </div>
          </div>
          <Link
            to="/login"
            className="text-xs font-medium text-slate-500 hover:text-slate-800 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition"
          >
            Team login →
          </Link>
        </div>

        {submitted ? (
          <div className="bg-emerald-50/90 border border-emerald-200 rounded-2xl p-6 space-y-4 text-center">
            <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto font-bold text-lg">
              ✓
            </div>
            <h2 className="text-lg font-bold text-emerald-950">Your session is confirmed</h2>
            <p className="text-sm text-emerald-800">
              We&apos;ve queued your private meeting link for <strong>{prospectEmail}</strong>. It will arrive within 5 minutes.
            </p>
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-2.5 rounded-xl">{error}</div>
            )}
            <div className="pt-3 border-t border-emerald-200/80 space-y-3">
              <p className="text-xs text-emerald-800">
                Haven&apos;t received the meeting link yet, or ready to start right away?
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {createdRequestId && (
                  <button
                    type="button"
                    onClick={() => void handleJoinNow()}
                    disabled={joiningNow}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-sm font-semibold hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 shadow-sm shadow-blue-600/20 transition"
                  >
                    {joiningNow ? 'Opening meeting room...' : 'Join Now'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setCreatedRequestId(null);
                    setProspectName('');
                    setProspectEmail('');
                  }}
                  className="px-4 py-2.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 text-sm font-medium hover:bg-emerald-100 transition"
                >
                  Submit another request
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Request a Live Product Walkthrough</h1>
              <p className="text-sm text-slate-500 mt-1.5">
                Choose a product agent and enter your email. Our live AI guide will meet you in a private room.
              </p>
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3.5 rounded-xl">{error}</div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">Your name</label>
                <input
                  required
                  value={prospectName}
                  onChange={(e) => setProspectName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">Work email</label>
                <input
                  type="email"
                  required
                  value={prospectEmail}
                  onChange={(e) => setProspectEmail(e.target.value)}
                  placeholder="alex@company.com"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">Product</label>
                {agents.length === 0 ? (
                  <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                    No product agents are available yet. Ask your team admin to create one.
                  </p>
                ) : (
                  <select
                    required
                    value={agentId}
                    onChange={(e) => setAgentId(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
                  >
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">Preferred time</label>
                <input
                  type="datetime-local"
                  required
                  value={preferredTime || ''}
                  onChange={(e) => setPreferredTime(e.target.value || null)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
                />
                <p className="text-xs text-slate-400 mt-1">Select date and time for the demo</p>
              </div>

              <button
                type="submit"
                disabled={submitting || agents.length === 0}
                className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 shadow-sm shadow-blue-600/20 transition"
              >
                {submitting ? 'Submitting...' : 'Request room link'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}