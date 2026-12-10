const STYLES: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  scheduled: 'bg-blue-100 text-blue-800 border-blue-200',
  live: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  handoff: 'bg-orange-100 text-orange-800 border-orange-200',
  ended: 'bg-slate-100 text-slate-700 border-slate-200',
  failed: 'bg-red-100 text-red-800 border-red-200',
  ready: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  scraping: 'bg-amber-100 text-amber-800 border-amber-200',
  idle: 'bg-slate-100 text-slate-700 border-slate-200',
  connected: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  not_connected: 'bg-slate-100 text-slate-600 border-slate-200',
  sent: 'bg-blue-100 text-blue-800 border-blue-200',
  accepted: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  declined: 'bg-red-100 text-red-800 border-red-200',
  expired: 'bg-slate-100 text-slate-600 border-slate-200',
  closed: 'bg-slate-100 text-slate-600 border-slate-200',
};

const LABELS: Record<string, string> = {
  pending: 'Pending',
  scheduled: 'Scheduled',
  live: 'Live',
  handoff: 'Handoff',
  ended: 'Ended',
  failed: 'Failed',
  ready: 'Ready',
  scraping: 'Scraping',
  idle: 'Idle',
  connected: 'Connected',
  not_connected: 'Not connected',
  sent: 'Sent',
  accepted: 'Accepted',
  declined: 'Declined',
  expired: 'Expired',
  closed: 'Closed',
};

export function StatusBadge({ status }: { status?: string | null }) {
  const key = (status ?? 'idle').toLowerCase();
  const cls = STYLES[key] ?? 'bg-slate-100 text-slate-700 border-slate-200';
  const label = LABELS[key] ?? status ?? 'Unknown';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {label}
    </span>
  );
}
