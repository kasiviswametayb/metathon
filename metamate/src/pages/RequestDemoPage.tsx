import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, extractErrorMessage } from '../lib/api';

interface PublicAgent {
  id: string;
  name: string;
  status: string;
}

export default function RequestDemoPage() {
  const [prospectName, setProspectName] = useState('');
  const [prospectEmail, setProspectEmail] = useState('');
  const [agentId, setAgentId] = useState('');
  const [preferredTime, setPreferredTime] = useState<any>("");
  const [error, setError] = useState('');
  const [roomId, setRoomId] = useState<string | null>(null);
  const [agents, setAgents] = useState<PublicAgent[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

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
      const response = await api.post('/requests', {
        prospect_name: prospectName,
        prospect_email: prospectEmail,
        agent_id: agentId,
        preferred_time: preferredTime || null,
      });

      const room: string = response.data?.room_id || crypto.randomUUID();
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
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to submit request'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg shadow-sm p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold">M</span>
            <span className="text-lg font-semibold text-slate-900">MetaMate</span>
          </div>
          <Link to="/login" className="text-xs font-medium text-slate-500 hover:text-slate-700">
            Team login →
          </Link>
        </div>

        {submitted ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-6 space-y-3 text-center">
            <h2 className="text-lg font-semibold text-emerald-900">Request received</h2>
            <p className="text-sm text-emerald-800">
              We&apos;ll email your private room link to <strong>{prospectEmail}</strong> within 5 minutes.
            </p>
            <button
              onClick={() => {
                setSubmitted(false);
                setProspectName('');
                setProspectEmail('');
                setRoomId(null);
              }}
              className="mt-2 px-4 py-2 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-sm font-medium hover:bg-emerald-100"
            >
              Submit another request
            </button>
            {roomId && (
              <div className="mt-4">
                <h3 className="text-sm font-medium text-slate-700">Meeting Room</h3>
                <p className="text-sm text-slate-500">
                  Room ID: <code>{roomId}</code>
                </p>
                <button
                  onClick={() => window.open(`http://localhost:5173/meet/${roomId}`, '_blank')}
                  className="mt-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
                >
                  Join Now
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Request a Live Product Walkthrough</h1>
              <p className="text-sm text-slate-600 mt-1">
                Choose a product agent and enter your email. Our live AI guide will meet you in a private room.
              </p>
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg">{error}</div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Your name</label>
                <input
                  required
                  value={prospectName}
                  onChange={(e) => setProspectName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Work email</label>
                <input
                  type="email"
                  required
                  value={prospectEmail}
                  onChange={(e) => setProspectEmail(e.target.value)}
                  placeholder="alex@company.com"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Product</label>
                {agents.length === 0 ? (
                  <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    No product agents are available yet. Ask your team admin to create one.
                  </p>
                ) : (
                  <select
                    required
                    value={agentId}
                    onChange={(e) => setAgentId(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                <label className="block text-sm font-medium text-slate-700 mb-1">Preferred time</label>
                <input
                  type="datetime-local"
                  required
                  value={preferredTime || ''}
                  onChange={(e) => setPreferredTime(e.target.value || null)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-xs text-slate-500">Select date and time for the demo</p>
              </div>

              <button
                type="submit"
                disabled={submitting || agents.length === 0}
                className="w-full bg-blue-600 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition"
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