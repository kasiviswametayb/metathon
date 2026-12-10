import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AppShell } from './components/layout/AppShell';
import LoginPage from './pages/LoginPage';
import RequestDemoPage from './pages/RequestDemoPage';
import AgentsPage from './pages/AgentsPage';
import NewAgentPage from './pages/NewAgentPage';
import AgentDetailPage from './pages/AgentDetailPage';
import RequestsPage from './pages/RequestsPage';
import IntegrationsPage from './pages/IntegrationsPage';
import MeetingPage from './pages/MeetingPage';
import InvitePage from './pages/InvitePage';
import ReportsListPage from './pages/ReportsListPage';
import ReportPage from './pages/ReportPage';
import AnalyticsPage from './pages/AnalyticsPage';
import UsersPage from './pages/UsersPage';

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/request', element: <RequestDemoPage /> },
  { path: '/meet/:roomId', element: <MeetingPage /> },
  { path: '/invite/:token', element: <InvitePage /> },
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <Navigate to="/requests" replace /> },
      { path: 'requests', element: <RequestsPage /> },
      { path: 'agents', element: <AgentsPage /> },
      { path: 'agents/new', element: <NewAgentPage /> },
      { path: 'agents/:id', element: <AgentDetailPage /> },
      { path: 'reports', element: <ReportsListPage /> },
      { path: 'reports/:meetingId', element: <ReportPage /> },
      { path: 'analytics', element: <AnalyticsPage /> },
      { path: 'integrations', element: <IntegrationsPage /> },
      { path: 'users', element: <UsersPage /> },
    ],
  },
  { path: '*', element: <Navigate to="/request" replace /> },
]);

export default function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
