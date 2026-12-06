import { CheckCircle2,Circle,Clock,Flag,Inbox,ShieldAlert,ShieldCheck,XCircle } from 'lucide-react';
import React from 'react';
import { JobStatus } from '../../types';

interface StatusChipProps {
  status: JobStatus | 'pending_verification' | 'verified' | 'rejected' | 'active' | 'suspended';
  size?: 'sm' | 'md';
  className?: string;
}

export const StatusChip: React.FC<StatusChipProps> = ({ status, size = 'sm', className = '' }) => {
  const sizeClasses = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs font-medium';
  const iconSize = size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5';

  switch (status) {
    case 'open':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-soft)] text-[var(--brand-hover)] font-medium border border-[var(--brand-soft-border)] ${sizeClasses} ${className}`}>
          <Circle className={`${iconSize} stroke-[2.5]`} />
          <span>Open</span>
        </span>
      );
    case 'offers_received':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] font-semibold border border-[var(--brand-soft-border)] ${sizeClasses} ${className}`}>
          <Inbox className={`${iconSize} stroke-[2]`} />
          <span>Offers Received</span>
        </span>
      );
    case 'in_progress':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--warning-soft)] text-[var(--warning)] font-medium border border-[var(--accent-border)] ${sizeClasses} ${className}`}>
          <Clock className={`${iconSize} stroke-[2]`} />
          <span>In Progress</span>
        </span>
      );
    case 'completed':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--brand)]/10 text-[var(--brand)] font-semibold border border-[var(--brand)]/20 ${sizeClasses} ${className}`}>
          <CheckCircle2 className={`${iconSize} stroke-[2.5]`} />
          <span>Completed</span>
        </span>
      );
    case 'cancelled':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--danger-soft)] text-[var(--danger)] font-medium border border-[var(--danger-border)] ${sizeClasses} ${className}`}>
          <XCircle className={`${iconSize} stroke-[2]`} />
          <span>Cancelled</span>
        </span>
      );
    case 'disputed':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--danger-soft)] text-[var(--danger-fg-hover)] font-medium border border-[var(--danger-border)] ${sizeClasses} ${className}`}>
          <Flag className={`${iconSize} stroke-[2]`} />
          <span>Disputed</span>
        </span>
      );
    case 'pending_verification':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-cream)] text-[var(--accent-ink)] font-medium border border-[var(--accent-border)] ${sizeClasses} ${className}`}>
          <ShieldAlert className={`${iconSize} stroke-[2]`} />
          <span>Pending Verification</span>
        </span>
      );
    case 'verified':
    case 'active':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] font-medium border border-[var(--brand-soft-border)] ${sizeClasses} ${className}`}>
          <ShieldCheck className={`${iconSize} stroke-[2]`} />
          <span>{status === 'active' ? 'Active' : 'Verified'}</span>
        </span>
      );
    case 'suspended':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-muted)] text-[var(--muted)] font-medium border border-[var(--border)] ${sizeClasses} ${className}`}>
          <XCircle className={`${iconSize} stroke-[2]`} />
          <span>Suspended</span>
        </span>
      );
    default:
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-tint)] text-[var(--muted)] font-medium border border-[var(--border)] ${sizeClasses} ${className}`}>
          <span>{String(status)}</span>
        </span>
      );
  }
};
