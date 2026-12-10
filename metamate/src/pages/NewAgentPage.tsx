import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, extractErrorMessage } from '../lib/api';
import { useAuth } from '../context/auth-context';

export default function NewAgentPage() {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { setDemoMode } = useAuth();
  const navigate = useNavigate();

  async function createAgent(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/agents', {
        name,
        source: { type: 'url', origin: url },
      });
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
        <Link to="/agents" className="text-sm text-blue-600 hover:underline">
          ← Back to agents
        </Link>
        <h1 className="text-2xl font-bold text-slate-900 mt-2">Create Agent</h1>
        <p className="text-sm text-slate-600 mt-1">
          Enter your product name and a public URL (`http://` or `https://`) to scrape its features.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg text-sm">{error}</div>
      )}

      <form onSubmit={createAgent} className="bg-white border border-slate-200 rounded-lg p-6 shadow-sm space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Agent name</label>
          <input
            required
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="e.g., Acme Demo"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Website URL</label>
          <input
            required
            type="url"
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="https://example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition"
        >
          {loading ? 'Scraping & creating...' : 'Create agent'}
        </button>
      </form>
    </div>
  );
}
