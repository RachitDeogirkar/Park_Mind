export type PilotAreaId =
  | 'sitabuldi'
  | 'mohan-nagar'
  | 'manewada'
  | 'civil-lines'
  | 'jaripatka';

export type ParkingStatus =
  | 'available'
  | 'occupied'
  | 'vacating_soon'
  | 'unknown'
  | 'restricted';

export type VehicleType = 'two_wheeler' | 'four_wheeler' | 'both';

export type LegalVerificationStatus =
  | 'demo_verified'
  | 'pending_review'
  | 'suspended';

export interface PilotArea {
  id: PilotAreaId;
  name: string;
  city: string;
  state: string;
  center: [number, number]; // [lng, lat]
  description: string;
}

export interface ParkingZone {
  id: string;
  code: string;
  name: string;
  areaId: PilotAreaId;
  areaName: string;
  zoneType:
    | 'On-Street Bay'
    | 'Off-Street Lot'
    | 'Multi-Level Plaza'
    | 'Designated Zone'
    | 'Restricted Corridor';
  status: ParkingStatus;
  statusReason?: string;
  legalStatus: LegalVerificationStatus;
  isSimulatedDemo: true;
  latitude: number;
  longitude: number;
  safeEntranceLat?: number;
  safeEntranceLng?: number;
  totalCapacity: number;
  availableSlots: number;
  twoWheelerSlots: number;
  fourWheelerSlots: number;
  vehicleSupport: VehicleType;
  hourlyRateInr: number;
  operatingHours: string;
  lastUpdatedLabel: string;
  lastUpdatedAtIso?: string;
  verificationSource?: string;
  dataConfidence?: number;
  restrictionSummary?: string;
  aiPredictedOccupancy30m: number; // 0..100
  aiConfidencePct: number;
  amenities: string[];
  permitPlaceholderRef: string;
  distanceKm?: number;
}

export interface ParkingSession {
  id: string;
  zoneId: string;
  zoneName: string;
  areaName: string;
  vehicleNumber: string;
  vehicleType: '2-Wheeler' | '4-Wheeler';
  startedAt: string;
  expectedDurationMinutes: number;
  expectedEndAt: string;
  graceEndsAt: string;
  endedAt?: string;
  durationMinutes: number;
  estimatedCostInr: number;
  status: 'active' | 'grace_period' | 'leaving' | 'completed' | 'expired' | 'cancelled';
  isSimulatedDemo: true;
}

export interface SavedLocation {
  id: string;
  label: string;
  areaId: PilotAreaId;
  areaName: string;
  zoneId?: string;
  latitude: number;
  longitude: number;
  notes: string;
  savedAt: string;
}

export interface UserReport {
  id: string;
  zoneId: string;
  zoneName: string;
  areaName: string;
  reporterName: string;
  reportType:
    | 'available'
    | 'availability_update'
    | 'occupied'
    | 'full_lot'
    | 'vacating_soon'
    | 'incorrect_info'
    | 'blocked_access'
    | 'unverified_zone';
  reportedSlots?: number;
  notes: string;
  status: 'pending' | 'verified' | 'rejected';
  moderationReason?: string;
  hasConflict?: boolean;
  createdAt: string;
  isSimulatedDemo: true;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  category: 'availability' | 'session' | 'prediction' | 'system';
  read: boolean;
  timestamp: string;
}

export interface UserProfile {
  name: string;
  email: string;
  role: 'driver' | 'admin';
  vehiclePlate: string;
  preferredVehicle: '2-Wheeler' | '4-Wheeler';
  preferredArea: PilotAreaId;
  liveAlertsEnabled: boolean;
  aiForecastsEnabled: boolean;
}

export interface HourlyDemandPoint {
  hour: string;
  sitabuldi: number;
  civilLines: number;
  mohanNagar: number;
  manewada: number;
  jaripatka: number;
  predictedAvg: number;
}

export interface VacancyClaim {
  id: string;
  zoneId: string;
  zoneName: string;
  areaName: string;
  userId: number;
  reporterName: string;
  claimType: string;
  estimatedWindowMinutes: number;
  expectedVacateAt: string;
  vehicleType: string;
  status: 'active' | 'confirmed_vacated' | 'cancelled' | 'expired';
  interestedCount: number;
  userHasInterest: boolean;
  disclaimer: string;
  createdAt: string;
}

export interface PredictionComparisonPoint {
  timeSlot: string;
  actualDemoOccupancy: number;
  rfPredictedOccupancy: number;
  confidenceLower: number;
  confidenceUpper: number;
}
