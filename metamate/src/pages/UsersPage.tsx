import { useEffect, useState } from 'react';
import { api, extractErrorMessage } from '../lib/api';
import type { User, UserRole } from '../lib/schemas';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { ErrorState, PageSkeleton } from '../components/ui/States';

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('SALES');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);

  async function loadUsers() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/users');
      setUsers(res.data?.data ?? []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load users'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadUsers();
  }, []);

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await api.post('/users', { name, email, role, password });
      setUsers((prev) => [res.data.data, ...prev]);
      setName('');
      setEmail('');
      setPassword('');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to create user'));
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleAvailability(u: any) {
    const next = u.calendar_status === 'busy' ? 'available' : 'busy';
    try {
      const res = await api.patch(`/users/${u.id}/availability`, { calendar_status: next });
      setUsers((prev) => prev.map((item) => (item.id === u.id ? res.data.data : item)));
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update calendar status'));
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await api.delete(`/users/${deleteTarget.id}`);
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete user'));
    } finally {
      setDeleteTarget(null);
    }
  }

  if (loading) return <PageSkeleton rows={3} />;
  if (error && users.length === 0) return <ErrorState message={error} onRetry={loadUsers} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Team Users & Roster</h1>
        <p className="text-sm text-slate-500 mt-1">
          Manage ADMIN, SALES, and PRODUCT accounts. Sales & Admin users receive handoff invites.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 p-3.5 rounded-xl text-sm">{error}</div>
      )}

      <form onSubmit={createUser} className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">Name</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Jordan Lee"
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">Email</label>
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="jordan@metamate.local"
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">Role</label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
          >
            <option value="SALES">SALES</option>
            <option value="PRODUCT">PRODUCT</option>
            <option value="ADMIN">ADMIN</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">Temp Password</label>
          <input
            required
            type="password"
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Min 6 chars"
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15 focus:border-blue-500 transition"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 shadow-xs transition"
        >
          {submitting ? 'Adding...' : 'Add user'}
        </button>
      </form>

      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs uppercase tracking-wider text-slate-500">
              <th className="py-3.5 px-4 font-semibold">Name</th>
              <th className="py-3.5 px-4 font-semibold">Email</th>
              <th className="py-3.5 px-4 font-semibold">Role</th>
              <th className="py-3.5 px-4 font-semibold">Calendar</th>
              <th className="py-3.5 px-4 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50/70 transition">
                <td className="py-3.5 px-4 font-semibold text-slate-900">{u.name}</td>
                <td className="py-3.5 px-4 text-slate-600">{u.email}</td>
                <td className="py-3.5 px-4">
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200/80 text-xs font-semibold">
                    {u.role}
                  </span>
                </td>
                <td className="py-3.5 px-4">
                  <button
                    type="button"
                    onClick={() => void toggleAvailability(u)}
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border transition ${
                      (u as any).calendar_status === 'busy'
                        ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    {(u as any).calendar_status === 'busy' ? 'Busy' : 'Available'}
                  </button>
                </td>
                <td className="py-3.5 px-4 text-right">
                  <button
                    onClick={() => setDeleteTarget(u)}
                    className="text-xs font-semibold text-red-600 hover:text-red-700 px-2 py-1 rounded-lg hover:bg-red-50 transition"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete user"
        message={`Remove ${deleteTarget?.name} (${deleteTarget?.email}) from the team?`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
