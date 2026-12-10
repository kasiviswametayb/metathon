import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/auth-context';
import { PageSkeleton } from '../ui/States';

interface NavItem {
  to: string;
  label: string;
  roles: ('ADMIN' | 'SALES' | 'PRODUCT')[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/requests', label: 'Requests', roles: ['ADMIN', 'SALES', 'PRODUCT'] },
  { to: '/agents', label: 'Agents', roles: ['ADMIN', 'SALES'] },
  { to: '/reports', label: 'Reports', roles: ['ADMIN', 'SALES', 'PRODUCT'] },
  { to: '/analytics', label: 'Analytics', roles: ['ADMIN', 'SALES', 'PRODUCT'] },
  { to: '/integrations', label: 'Integrations', roles: ['ADMIN'] },
  { to: '/users', label: 'Users', roles: ['ADMIN'] },
];

export function AppShell() {
  const { user, loading, logout, demoMode } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-8 max-w-[1120px] mx-auto">
        <PageSkeleton rows={4} />
      </div>
    );
  }

  if (!user) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar */}
      <aside className="w-60 bg-white border-r border-slate-200 flex flex-col justify-between shrink-0">
        <div>
          <div className="h-14 px-5 flex items-center border-b border-slate-200">
            <Link to={user.role === 'PRODUCT' ? '/analytics' : '/requests'} className="flex items-center gap-2 font-semibold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center text-sm font-bold">M</span>
              <span>MetaMate</span>
            </Link>
          </div>
          <nav className="p-3 space-y-1">
            {visibleNav.map((item) => {
              const active = location.pathname === item.to || location.pathname.startsWith(item.to + '/');
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`block px-3 py-2 rounded-lg text-sm font-medium transition ${
                    active ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="pt-4 mt-4 border-t border-slate-200">
              <Link
                to="/request"
                className="block px-3 py-2 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                Public Request Form ↗
              </Link>
            </div>
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-2">
          <div>
            <p className="text-sm font-medium text-slate-900 truncate">{user.name}</p>
            <p className="text-xs text-slate-500">{user.role}</p>
          </div>
          <button
            onClick={() => void logout()}
            className="w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 border border-slate-200"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between">
          <div className="text-sm text-slate-500">Live Product Demo Platform</div>
          <div className="flex items-center gap-3">
            {demoMode && (
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                DEMO MODE
              </span>
            )}
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
              {user.role}
            </span>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1120px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
