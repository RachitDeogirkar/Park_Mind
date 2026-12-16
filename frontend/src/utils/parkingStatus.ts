import type { LegalVerificationStatus, ParkingStatus } from '@/types/parking';

export interface StatusMeta {
  label: string;
  shortLabel: string;
  markerHex: string;
  markerBorderHex: string;
  badgeClasses: string;
  dotClass: string;
}

export const PARKING_STATUS_META: Record<ParkingStatus, StatusMeta> = {
  available: {
    label: 'Available',
    shortLabel: 'Open',
    markerHex: '#10B981', // Green
    markerBorderHex: '#047857',
    badgeClasses: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  occupied: {
    label: 'Occupied / Full',
    shortLabel: 'Full',
    markerHex: '#EF4444', // Red
    markerBorderHex: '#B91C1C',
    badgeClasses: 'bg-red-50 text-red-800 border-red-200',
    dotClass: 'bg-red-500',
  },
  vacating_soon: {
    label: 'Vacating Soon',
    shortLabel: 'Soon',
    markerHex: '#F97316', // Orange
    markerBorderHex: '#C2410C',
    badgeClasses: 'bg-orange-50 text-orange-800 border-orange-200',
    dotClass: 'bg-orange-500',
  },
  unknown: {
    label: 'Unknown / Stale',
    shortLabel: 'Stale',
    markerHex: '#64748B', // Grey
    markerBorderHex: '#334155',
    badgeClasses: 'bg-slate-100 text-slate-700 border-slate-300',
    dotClass: 'bg-slate-500',
  },
  restricted: {
    label: 'Restricted',
    shortLabel: 'Restricted',
    markerHex: '#7C3AED', // Purple
    markerBorderHex: '#5B21B6',
    badgeClasses: 'bg-purple-50 text-purple-900 border-purple-300',
    dotClass: 'bg-purple-600',
  },
};

export const LEGAL_STATUS_META: Record<
  LegalVerificationStatus,
  { label: string; classes: string }
> = {
  demo_verified: {
    label: 'Demo Verified',
    classes: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  pending_review: {
    label: 'Pending Verification',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  suspended: {
    label: 'Suspended (Demo)',
    classes: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}
