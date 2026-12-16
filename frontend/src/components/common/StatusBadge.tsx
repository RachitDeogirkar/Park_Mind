import React from 'react';
import { Ban, CheckCircle2, Clock, HelpCircle, XCircle } from 'lucide-react';
import type { LegalVerificationStatus, ParkingStatus } from '@/types/parking';
import { LEGAL_STATUS_META, PARKING_STATUS_META } from '@/utils/parkingStatus';

interface StatusBadgeProps {
  status: ParkingStatus;
  compact?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, compact = false }) => {
  const meta = PARKING_STATUS_META[status];

  const Icon =
    status === 'available'
      ? CheckCircle2
      : status === 'occupied'
      ? XCircle
      : status === 'vacating_soon'
      ? Clock
      : status === 'restricted'
      ? Ban
      : HelpCircle;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border font-semibold ${
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs'
      } ${meta.badgeClasses}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
};

export const LegalBadge: React.FC<{ status: LegalVerificationStatus }> = ({ status }) => {
  const meta = LEGAL_STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.classes}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {meta.label}
    </span>
  );
};
