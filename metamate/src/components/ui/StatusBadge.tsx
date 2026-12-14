const STYLES: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200/80',
  scheduled: 'bg-blue-50 text-blue-700 border-blue-200/80',
  live: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  handoff: 'bg-orange-50 text-orange-700 border-orange-200/80',
  ended: 'bg-slate-100 text-slate-600 border-slate-200',
  failed: 'bg-red-50 text-red-700 border-red-200/80',
  ready: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  scraping: 'bg-amber-50 text-amber-700 border-amber-200/80',
  idle: 'bg-slate-100 text-slate-600 border-slate-200',
  connected: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  not_connected: 'bg-slate-100 text-slate-600 border-slate-200',
  sent: 'bg-blue-50 text-blue-700 border-blue-200/80',
  accepted: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  declined: 'bg-red-50 text-red-700 border-red-200/80',
  expired: 'bg-slate-100 text-slate-600 border-slate-200',
  closed: 'bg-slate-100 text-slate-600 border-slate-200',
};

const DOTS: Record<string, string> = {
  live: 'bg-emerald-500 animate-pulse',
  ready: 'bg-emerald-500',
  accepted: 'bg-emerald-500',
  connected: 'bg-emerald-500',
  handoff: 'bg-orange-500 animate-pulse',
  scraping: 'bg-amber-500 animate-pulse',
  pending: 'bg-amber-500',
  scheduled: 'bg-blue-500',
  sent: 'bg-blue-500',
  failed: 'bg-red-500',
  declined: 'bg-red-500',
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
  const dot = DOTS[key] ?? 'bg-slate-400';
  const label = LABELS[key] ?? status ?? 'Unknown';
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
