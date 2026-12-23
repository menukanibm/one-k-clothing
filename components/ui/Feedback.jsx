export function Badge({ children, tone = 'neutral', className = '' }) {
  const tones = {
    neutral: 'bg-sand text-obsidian border-linen',
    success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    warning: 'bg-amber-50 text-amber-800 border-amber-200',
    danger: 'bg-red-50 text-red-800 border-red-200',
    info: 'bg-sky-50 text-sky-800 border-sky-200',
    dark: 'bg-obsidian text-bone border-obsidian',
    accent: 'bg-amber-100 text-amber-900 border-amber-300',
  };
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        tones[tone] || tones.neutral
      } ${className}`}
    >
      {children}
    </span>
  );
}

export function Skeleton({ className = '' }) {
  return (
    <div
      className={`animate-pulse rounded-md bg-linen/70 ${className}`}
      aria-hidden="true"
    />
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-linen bg-white/60 px-6 py-12 text-center">
      {Icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sand text-ink-muted">
          <Icon className="h-5 w-5" />
        </div>
      )}
      <h3 className="text-sm font-semibold text-obsidian">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-xs text-ink-muted leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function orderStatusTone(status) {
  switch (String(status || '').toLowerCase()) {
    case 'completed':
    case 'delivered':
    case 'approved':
      return 'success';
    case 'pending':
      return 'warning';
    case 'processing':
    case 'confirmed':
    case 'shipped':
    case 'packed':
      return 'info';
    case 'cancelled':
    case 'rejected':
      return 'danger';
    default:
      return 'neutral';
  }
}
