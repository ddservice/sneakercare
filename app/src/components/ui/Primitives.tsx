import type { ReactNode } from 'react';
import { IconAlert, IconCheck } from '../Icons';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1>{title}</h1>
        {subtitle && <p className="helper-text mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">{actions}</div>}
    </div>
  );
}

export function StatTile({
  label,
  value,
  note,
  tone,
  accent,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: 'default' | 'positive' | 'negative' | 'warning';
  accent?: boolean;
}) {
  const valueColor =
    tone === 'positive'
      ? 'var(--green)'
      : tone === 'negative'
        ? 'var(--red)'
        : tone === 'warning'
          ? 'var(--amber)'
          : 'var(--text)';

  return (
    <div className={`stat-tile${accent ? ' stat-tile-accent' : ''}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value" style={{ color: valueColor }}>{value}</span>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}

export function StatusBanner({
  kind,
  children,
}: {
  kind: 'ok' | 'err' | 'warn' | 'info';
  children: ReactNode;
}) {
  return (
    <div className={`status-banner ${kind}`} role={kind === 'err' ? 'alert' : 'status'}>
      <span className="mt-0.5 shrink-0">
        {kind === 'ok' ? <IconCheck width={16} height={16} /> : <IconAlert width={16} height={16} />}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="py-10 px-4 text-center flex flex-col items-center gap-2">
      <p className="text-sm font-semibold text-[var(--text)] m-0">{title}</p>
      {hint && <p className="helper-text max-w-sm">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
