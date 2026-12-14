import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, extractErrorMessage } from '../lib/api';
import { useAuth } from '../context/auth-context';

export default function NewAgentPage() {
  const [name, setName] = useState('');
  const [productName, setProductName] = useState('');
  const [url, setUrl] = useState('');
  const [scrapeLevel, setScrapeLevel] = useState<'quick' | 'standard' | 'deep'>('standard');
  const [showLogin, setShowLogin] = useState(false);
  const [loginUrl, setLoginUrl] = useState('');
  const [demoUsername, setDemoUsername] = useState('');
  const [demoPassword, setDemoPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { setDemoMode } = useAuth();
  const navigate = useNavigate();

  async function createAgent(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        name,
        productName: productName.trim() || undefined,
        source: { type: 'url', origin: url },
        scrapeLevel,
      };
      if (showLogin && demoUsername.trim() && demoPassword) {
        payload.demoCredentials = {
          loginUrl: loginUrl.trim() || undefined,
          username: demoUsername.trim(),
          password: demoPassword,
        };
      }
      const res = await api.post('/agents', payload);
      if (res.data?.data?.demoMode) {
        setDemoMode(true);
      }
      navigate(`/agents/${res.data.data.id}`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to create agent'));
      setLoading(false);
    }
  }

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link to="/agents" className="text-sm font-medium text-blue-600 hover:underline">
          ← Back to agents
        </Link>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-2">Create Agent</h1>
        <p className="text-sm text-slate-500 mt-1">
          Name the guide and the product, then add a public URL (`http://` or `https://`).
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 p-3.5 rounded-xl text-sm">{error}</div>
      )}

      <form onSubmit={createAgent} className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">Agent name</label>
          <input
            required
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
            placeholder="e.g., Shop Ease Demo"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">Product name</label>
          <input
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
            placeholder="e.g., ShopEase"
            value={productName}
            onChange={(e) => setProductName(e.target.value)}
          />
          <p className="mt-1 text-xs text-slate-400">Used in the spoken welcome. Leave blank to use the agent name.</p>
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">Website URL</label>
          <input
            required
            type="url"
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
            placeholder="https://example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">How much to learn</label>
          <select
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
            value={scrapeLevel}
            onChange={(e) => setScrapeLevel(e.target.value as 'quick' | 'standard' | 'deep')}
          >
            <option value="quick">Quick — public pages only</option>
            <option value="standard">Standard — sign in and main pages</option>
            <option value="deep">Deep — full control, including add to cart</option>
          </select>
        </div>

        <div className="border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setShowLogin((v) => !v)}
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            {showLogin ? '− Hide optional demo login' : '+ Product has a static login / admin page (optional)'}
          </button>

          {showLogin && (
            <div className="mt-3 space-y-3 bg-slate-50/80 border border-slate-200/80 rounded-xl p-4">
              <p className="text-xs text-slate-500">
                Credentials are stored locally for this demo and are used to type into the product. They are not sent to the meeting page.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Admin / Login page URL (optional)</label>
                <input
                  type="url"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
                  placeholder="https://example.com/admin/login"
                  value={loginUrl}
                  onChange={(e) => setLoginUrl(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Demo username / email</label>
                  <input
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
                    placeholder="seller@demo.com"
                    value={demoUsername}
                    onChange={(e) => setDemoUsername(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Demo password</label>
                  <input
                    type="password"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
                    placeholder="••••••••"
                    value={demoPassword}
                    onChange={(e) => setDemoPassword(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 shadow-xs transition"
        >
          {loading ? 'Starting...' : 'Create agent'}
        </button>
      </form>
    </div>
  );
}
