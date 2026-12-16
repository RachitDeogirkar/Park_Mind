import type {
  AppNotification,
  ParkingSession,
  ParkingZone,
  PilotAreaId,
  SavedLocation,
  UserReport,
  VacancyClaim,
} from '@/types/parking';

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
  'http://localhost:8000/api/v1';

const TOKEN_STORAGE_KEY = 'parkmind_jwt_token';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') detail = data.detail;
    } catch {
      // Ignore parse error
    }
    throw new Error(detail);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

function localityToAreaId(locality: string): PilotAreaId {
  const slug = locality.trim().toLowerCase().replace(/\s+/g, '-');
  if (
    slug === 'sitabuldi' ||
    slug === 'mohan-nagar' ||
    slug === 'manewada' ||
    slug === 'civil-lines' ||
    slug === 'jaripatka'
  ) {
    return slug;
  }
  return 'sitabuldi';
}

export interface ApiZoneDto {
  id: number;
  zone_code: string;
  zone_name: string;
  locality: string;
  latitude: number;
  longitude: number;
  safe_entrance_lat?: number | null;
  safe_entrance_lng?: number | null;
  zone_type: string;
  vehicle_type: 'two_wheeler' | 'four_wheeler' | 'both';
  estimated_capacity: number;
  estimated_free_spaces: number;
  parking_status: 'available' | 'occupied' | 'vacating_soon' | 'unknown' | 'restricted';
  status_reason?: string | null;
  legal_verification_status: string;
  permitted_hours: string;
  last_updated_at: string;
  verification_source: string;
  data_confidence: number;
  hourly_rate_inr: number;
  amenities: string[] | null;
  restriction_summary?: string | null;
  is_simulated: boolean;
  two_wheeler_free: number;
  four_wheeler_free: number;
  ai_predicted_occupancy_30m: number;
  ai_confidence_pct: number;
}

export function mapApiZoneToFrontend(z: ApiZoneDto): ParkingZone {
  const allowedTypes: ParkingZone['zoneType'][] = [
    'On-Street Bay',
    'Off-Street Lot',
    'Multi-Level Plaza',
    'Designated Zone',
    'Restricted Corridor',
  ];
  const zoneType = allowedTypes.includes(z.zone_type as ParkingZone['zoneType'])
    ? (z.zone_type as ParkingZone['zoneType'])
    : 'Off-Street Lot';

  const legalStatus: ParkingZone['legalStatus'] =
    z.legal_verification_status === 'verified'
      ? 'demo_verified'
      : z.legal_verification_status === 'suspended' ||
        z.legal_verification_status === 'RESTRICTED_UNVERIFIED'
      ? 'suspended'
      : z.legal_verification_status === 'SIMULATED'
      ? 'demo_verified'
      : 'pending_review';

  return {
    id: String(z.id),
    code: z.zone_code,
    name: z.zone_name,
    areaId: localityToAreaId(z.locality),
    areaName: z.locality,
    zoneType,
    status: z.parking_status,
    statusReason: z.status_reason ?? undefined,
    legalStatus,
    isSimulatedDemo: true,
    latitude: z.latitude,
    longitude: z.longitude,
    safeEntranceLat: z.safe_entrance_lat ?? z.latitude,
    safeEntranceLng: z.safe_entrance_lng ?? z.longitude,
    totalCapacity: z.estimated_capacity,
    availableSlots: z.estimated_free_spaces,
    twoWheelerSlots: z.two_wheeler_free,
    fourWheelerSlots: z.four_wheeler_free,
    vehicleSupport: z.vehicle_type,
    hourlyRateInr: z.hourly_rate_inr,
    operatingHours: z.permitted_hours,
    lastUpdatedLabel: `${z.verification_source} · ${new Date(
      z.last_updated_at,
    ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    lastUpdatedAtIso: z.last_updated_at,
    verificationSource: z.verification_source,
    dataConfidence: z.data_confidence,
    restrictionSummary: z.restriction_summary ?? undefined,
    aiPredictedOccupancy30m: Math.round(z.ai_predicted_occupancy_30m),
    aiConfidencePct: z.ai_confidence_pct,
    amenities: z.amenities ?? [],
    permitPlaceholderRef: `${z.legal_verification_status} (${z.verification_source})`,
  };
}

export interface ApiUserDto {
  id: number;
  full_name: string;
  email: string;
  role: 'driver' | 'admin' | 'operator';
  vehicle_plate?: string | null;
  preferred_vehicle: '2-Wheeler' | '4-Wheeler';
  preferred_locality?: string | null;
}

export interface ApiTokenResponse {
  access_token: string;
  token_type: string;
  user: ApiUserDto;
}

export async function apiLogin(email: string, password: string): Promise<ApiTokenResponse> {
  return request<ApiTokenResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function apiRegister(payload: {
  full_name: string;
  email: string;
  password: string;
  vehicle_plate?: string;
  preferred_vehicle?: string;
  preferred_locality?: string;
}): Promise<ApiTokenResponse> {
  return request<ApiTokenResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiGetMe(): Promise<ApiUserDto> {
  return request<ApiUserDto>('/auth/me');
}

export async function apiUpdateMe(payload: {
  full_name?: string;
  vehicle_plate?: string;
  preferred_vehicle?: string;
  preferred_locality?: string;
}): Promise<ApiUserDto> {
  return request<ApiUserDto>('/auth/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function apiFetchZones(): Promise<ParkingZone[]> {
  const rows = await request<ApiZoneDto[]>('/zones');
  return rows.map(mapApiZoneToFrontend);
}

export async function apiSearchZones(params: {
  q?: string;
  locality?: string;
  status?: string;
  vehicle_type?: string;
}): Promise<ParkingZone[]> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.locality) qs.set('locality', params.locality);
  if (params.status) qs.set('status', params.status);
  if (params.vehicle_type) qs.set('vehicle_type', params.vehicle_type);
  const rows = await request<ApiZoneDto[]>(`/zones/search?${qs.toString()}`);
  return rows.map(mapApiZoneToFrontend);
}

interface ApiSessionDto {
  id: number;
  zone_id: number;
  zone_name: string;
  locality: string;
  vehicle_number: string;
  vehicle_type: '2-Wheeler' | '4-Wheeler';
  expected_duration_minutes: number;
  started_at: string;
  expected_end_at: string;
  grace_ends_at: string;
  ended_at?: string | null;
  duration_minutes: number;
  estimated_cost_inr: number;
  status: 'active' | 'grace_period' | 'leaving' | 'completed' | 'expired' | 'cancelled';
}

function mapApiSession(s: ApiSessionDto): ParkingSession {
  return {
    id: String(s.id),
    zoneId: String(s.zone_id),
    zoneName: s.zone_name,
    areaName: s.locality,
    vehicleNumber: s.vehicle_number,
    vehicleType: s.vehicle_type,
    expectedDurationMinutes: s.expected_duration_minutes,
    startedAt: s.started_at,
    expectedEndAt: s.expected_end_at,
    graceEndsAt: s.grace_ends_at,
    endedAt: s.ended_at ?? undefined,
    durationMinutes: s.duration_minutes,
    estimatedCostInr: s.estimated_cost_inr,
    status: s.status,
    isSimulatedDemo: true,
  };
}

export async function apiStartSession(payload: {
  zone_id: number;
  vehicle_type: '2-Wheeler' | '4-Wheeler';
  expected_duration_minutes: number;
  vehicle_number?: string;
}): Promise<ParkingSession> {
  const s = await request<ApiSessionDto>('/sessions/start', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return mapApiSession(s);
}

export async function apiMarkSessionLeaving(sessionId: string): Promise<ParkingSession> {
  const s = await request<ApiSessionDto>(`/sessions/${sessionId}/leaving`, {
    method: 'POST',
  });
  return mapApiSession(s);
}

export async function apiExtendSession(
  sessionId: string,
  additional_minutes: number,
): Promise<ParkingSession> {
  const s = await request<ApiSessionDto>(`/sessions/${sessionId}/extend`, {
    method: 'POST',
    body: JSON.stringify({ additional_minutes }),
  });
  return mapApiSession(s);
}

export async function apiEndSession(sessionId: string): Promise<void> {
  await request(`/sessions/${sessionId}/end`, { method: 'POST' });
}

export async function apiFetchSessionHistory(): Promise<ParkingSession[]> {
  const rows = await request<ApiSessionDto[]>('/sessions/history');
  return rows.map(mapApiSession);
}

export interface ApiVacancyClaimDto {
  id: number;
  zone_id: number;
  zone_name: string;
  locality: string;
  user_id: number;
  reporter_name: string;
  claim_type: string;
  estimated_window_minutes: number;
  expected_vacate_at: string;
  vehicle_type: string;
  status: 'active' | 'confirmed_vacated' | 'cancelled' | 'expired';
  interested_count: number;
  user_has_interest: boolean;
  disclaimer: string;
  created_at: string;
}

export function mapApiVacancyClaim(c: ApiVacancyClaimDto): VacancyClaim {
  return {
    id: String(c.id),
    zoneId: String(c.zone_id),
    zoneName: c.zone_name,
    areaName: c.locality,
    userId: c.user_id,
    reporterName: c.reporter_name,
    claimType: c.claim_type,
    estimatedWindowMinutes: c.estimated_window_minutes,
    expectedVacateAt: c.expected_vacate_at,
    vehicleType: c.vehicle_type,
    status: c.status,
    interestedCount: c.interested_count,
    userHasInterest: c.user_has_interest,
    disclaimer: c.disclaimer,
    createdAt: c.created_at,
  };
}

export async function apiFetchVacancyClaims(zoneId?: string): Promise<VacancyClaim[]> {
  const qs = zoneId ? `?zone_id=${encodeURIComponent(zoneId)}` : '';
  const rows = await request<ApiVacancyClaimDto[]>(`/vacancy-claims${qs}`);
  return rows.map(mapApiVacancyClaim);
}

export async function apiCreateVacancyClaim(
  zone_id: number,
  vehicle_type: '2-Wheeler' | '4-Wheeler' = '4-Wheeler',
  estimated_window_minutes = 10,
): Promise<VacancyClaim> {
  const row = await request<ApiVacancyClaimDto>('/vacancy-claims', {
    method: 'POST',
    body: JSON.stringify({
      zone_id,
      claim_type:
        estimated_window_minutes <= 5
          ? 'vacating_in_5m'
          : estimated_window_minutes <= 10
          ? 'vacating_in_10m'
          : 'leaving_now',
      estimated_window_minutes,
      vehicle_type,
    }),
  });
  return mapApiVacancyClaim(row);
}

export async function apiExpressVacancyInterest(claimId: string): Promise<VacancyClaim> {
  const row = await request<ApiVacancyClaimDto>(`/vacancy-claims/${claimId}/interest`, {
    method: 'POST',
  });
  return mapApiVacancyClaim(row);
}

export async function apiCancelVacancyClaim(claimId: string): Promise<VacancyClaim> {
  const row = await request<ApiVacancyClaimDto>(`/vacancy-claims/${claimId}/cancel`, {
    method: 'POST',
  });
  return mapApiVacancyClaim(row);
}

export async function apiConfirmVacancyDeparture(claimId: string): Promise<VacancyClaim> {
  const row = await request<ApiVacancyClaimDto>(`/vacancy-claims/${claimId}/confirm`, {
    method: 'POST',
  });
  return mapApiVacancyClaim(row);
}

export interface ApiRouteResponse {
  zone_id: number;
  zone_name: string;
  locality: string;
  entrance_lat: number;
  entrance_lng: number;
  distance_km: number;
  duration_minutes: number;
  route_source: string;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  steps: Array<{
    instruction: string;
    distance_m: number;
    duration_s: number;
  }>;
  google_maps_url: string;
  osm_directions_url: string;
  access_safety_notice: string;
  is_simulated: boolean;
}

export async function apiComputeRoute(
  zone_id: number,
  origin_lat: number,
  origin_lng: number,
): Promise<ApiRouteResponse> {
  return request<ApiRouteResponse>('/navigation/route', {
    method: 'POST',
    body: JSON.stringify({ zone_id, origin_lat, origin_lng }),
  });
}

export interface ApiVoiceInterpretResponse {
  transcript: string;
  detected_language: 'en' | 'hi' | 'mr';
  normalized_place: string | null;
  geocoded_lat: number | null;
  geocoded_lng: number | null;
  intent: string;
  requires_confirmation: boolean;
  proposed_action: 'park_here' | 'im_leaving' | 'extend' | null;
  spoken_reply: string;
  zones: ApiZoneDto[];
}

export async function apiInterpretVoice(
  transcript: string,
  language?: string,
): Promise<ApiVoiceInterpretResponse> {
  return request<ApiVoiceInterpretResponse>('/voice/interpret', {
    method: 'POST',
    body: JSON.stringify({ transcript, language }),
  });
}

export interface ApiAssistantResponse {
  reply: string;
  source: string;
  recommended_zone_id: number | null;
  recommended_zone_name: string | null;
  grounded_zones_count: number;
}

export async function apiAssistantChat(payload: {
  message: string;
  user_lat?: number;
  user_lng?: number;
  selected_zone_id?: number;
}): Promise<ApiAssistantResponse> {
  return request<ApiAssistantResponse>('/assistant/chat', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiFetchSavedLocations(): Promise<SavedLocation[]> {
  const rows = await request<
    Array<{
      id: number;
      zone_id?: number | null;
      label: string;
      locality: string;
      latitude: number;
      longitude: number;
      notes?: string | null;
      created_at: string;
    }>
  >('/saved-locations');
  return rows.map((item) => ({
    id: String(item.id),
    zoneId: item.zone_id ? String(item.zone_id) : undefined,
    label: item.label,
    areaId: localityToAreaId(item.locality),
    areaName: item.locality,
    latitude: item.latitude,
    longitude: item.longitude,
    notes: item.notes ?? '',
    savedAt: new Date(item.created_at).toLocaleDateString(),
  }));
}

export async function apiSaveLocation(zone: ParkingZone): Promise<SavedLocation> {
  const item = await request<{
    id: number;
    zone_id?: number | null;
    label: string;
    locality: string;
    latitude: number;
    longitude: number;
    notes?: string | null;
    created_at: string;
  }>('/saved-locations', {
    method: 'POST',
    body: JSON.stringify({
      zone_id: Number(zone.id),
      label: zone.name,
      locality: zone.areaName,
      latitude: zone.latitude,
      longitude: zone.longitude,
      notes: `${zone.zoneType} · ₹${zone.hourlyRateInr}/hr (SIMULATED)`,
    }),
  });
  return {
    id: String(item.id),
    zoneId: item.zone_id ? String(item.zone_id) : undefined,
    label: item.label,
    areaId: localityToAreaId(item.locality),
    areaName: item.locality,
    latitude: item.latitude,
    longitude: item.longitude,
    notes: item.notes ?? '',
    savedAt: 'Saved',
  };
}

export async function apiDeleteSavedLocation(savedId: string): Promise<void> {
  await request(`/saved-locations/${savedId}`, { method: 'DELETE' });
}

export async function apiCreateReport(payload: {
  zone_id: number;
  report_type: UserReport['reportType'];
  reported_free_spaces?: number;
  notes: string;
}): Promise<UserReport> {
  const r = await request<{
    id: number;
    zone_id: number;
    zone_name: string;
    locality: string;
    reporter_name: string;
    report_type: UserReport['reportType'];
    reported_free_spaces?: number | null;
    notes: string;
    moderation_status: 'pending' | 'verified' | 'rejected';
    created_at: string;
  }>('/reports', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    id: String(r.id),
    zoneId: String(r.zone_id),
    zoneName: r.zone_name,
    areaName: r.locality,
    reporterName: r.reporter_name,
    reportType: r.report_type,
    reportedSlots: r.reported_free_spaces ?? undefined,
    notes: r.notes,
    status: r.moderation_status,
    createdAt: new Date(r.created_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
    isSimulatedDemo: true,
  };
}

export async function apiFetchNotifications(): Promise<AppNotification[]> {
  const rows = await request<
    Array<{
      id: number;
      title: string;
      message: string;
      category: AppNotification['category'];
      is_read: boolean;
      created_at: string;
    }>
  >('/notifications');
  return rows.map((n) => ({
    id: String(n.id),
    title: n.title,
    message: n.message,
    category: n.category,
    read: n.is_read,
    timestamp: new Date(n.created_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
  }));
}

export async function apiMarkNotificationRead(id: string): Promise<void> {
  await request(`/notifications/${id}/read`, { method: 'PATCH' });
}

export async function apiMarkAllNotificationsRead(): Promise<void> {
  await request('/notifications/read-all', { method: 'POST' });
}

export async function apiFetchEmergencyResources(): Promise<
  Array<{
    id: number;
    title: string;
    category: string;
    locality?: string | null;
    contact_placeholder: string;
    status: string;
    instructions: string;
    is_simulated: boolean;
  }>
> {
  return request('/emergency-resources');
}

export async function apiAdminFetchReports(conflictingOnly = false): Promise<UserReport[]> {
  const rows = await request<
    Array<{
      id: number;
      zone_id: number;
      zone_name: string;
      locality: string;
      reporter_name: string;
      report_type: UserReport['reportType'];
      reported_free_spaces?: number | null;
      notes: string;
      moderation_status: 'pending' | 'verified' | 'rejected';
      moderation_reason?: string | null;
      has_conflict?: boolean;
      created_at: string;
    }>
  >(`/admin/reports${conflictingOnly ? '?conflicting_only=true' : ''}`);
  return rows.map((r) => ({
    id: String(r.id),
    zoneId: String(r.zone_id),
    zoneName: r.zone_name,
    areaName: r.locality,
    reporterName: r.reporter_name,
    reportType: r.report_type,
    reportedSlots: r.reported_free_spaces ?? undefined,
    notes: r.notes,
    status: r.moderation_status,
    moderationReason: r.moderation_reason ?? undefined,
    hasConflict: Boolean(r.has_conflict),
    createdAt: new Date(r.created_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
    isSimulatedDemo: true,
  }));
}

export async function apiAdminReviewReport(
  reportId: string,
  decision: 'verified' | 'rejected',
  moderation_reason?: string,
): Promise<void> {
  await request(`/admin/reports/${reportId}/review`, {
    method: 'PATCH',
    body: JSON.stringify({ decision, moderation_reason }),
  });
}

export interface ApiAuditLogDto {
  id: number;
  admin_user_id: number;
  action: string;
  target_table: string;
  target_id: number | null;
  details_json: Record<string, unknown> | null;
  created_at: string;
}

export async function apiAdminAuditLogs(): Promise<ApiAuditLogDto[]> {
  return request<ApiAuditLogDto[]>('/admin/audit-logs');
}

export interface ApiAdminOverviewDto {
  total_zones: number;
  simulated_zones: number;
  total_capacity: number;
  total_free_spaces: number;
  total_occupied_spaces: number;
  unknown_status_zones: number;
  restricted_status_zones: number;
  occupancy_pct: number;
  pending_reports: number;
  active_sessions: number;
  localities: Array<{
    locality: string;
    zone_count: number;
    total_capacity: number;
    free_spaces: number;
    occupied_spaces: number;
    occupancy_pct: number;
  }>;
  high_demand_localities: Array<{
    locality: string;
    zone_count: number;
    total_capacity: number;
    free_spaces: number;
    occupied_spaces: number;
    occupancy_pct: number;
  }>;
  recent_reports: Array<{
    id: number;
    zone_name: string;
    locality: string;
    report_type: string;
    moderation_status: string;
    notes: string;
    created_at: string;
  }>;
}

export async function apiAdminFetchOverview(): Promise<ApiAdminOverviewDto> {
  return request<ApiAdminOverviewDto>('/admin/analytics/overview');
}

export interface ApiAdminOccupancyAnalyticsDto {
  locality_breakdown: Array<{
    locality: string;
    zone_count: number;
    total_capacity: number;
    free_spaces: number;
    occupied_spaces: number;
    occupancy_pct: number;
  }>;
  hourly_demand: Array<{
    hour: string;
    sitabuldi: number;
    civilLines: number;
    mohanNagar: number;
    manewada: number;
    jaripatka: number;
    predictedAvg: number;
  }>;
  zone_utilization: Array<{
    zone_id: number;
    zone_code: string;
    zone_name: string;
    locality: string;
    capacity: number;
    free_spaces: number;
    occupied_spaces: number;
    utilization_pct: number;
    session_count: number;
    turnover_rate: number;
    freshness_bucket: string;
    parking_status: string;
  }>;
  report_volume: Array<{
    report_type: string;
    total: number;
    pending: number;
    verified: number;
    rejected: number;
  }>;
  freshness_summary: {
    fresh_lt_15m: number;
    aging_15_60m: number;
    stale_gt_60m: number;
  };
  decision_support: Array<{
    category: string;
    priority: string;
    zone_id: number | null;
    zone_name: string | null;
    locality: string;
    reason: string;
    advisory_note: string;
  }>;
  recent_search_count: number;
}

export async function apiAdminFetchOccupancyAnalytics(): Promise<ApiAdminOccupancyAnalyticsDto> {
  return request<ApiAdminOccupancyAnalyticsDto>('/admin/analytics/occupancy');
}

export async function apiAdminCreateZone(payload: {
  zone_code: string;
  zone_name: string;
  locality: string;
  latitude: number;
  longitude: number;
  zone_type: string;
  estimated_capacity: number;
  estimated_free_spaces: number;
  hourly_rate_inr: number;
}): Promise<ParkingZone> {
  const created = await request<ApiZoneDto>('/admin/zones', {
    method: 'POST',
    body: JSON.stringify({
      ...payload,
      legal_verification_status: 'SIMULATED',
      verification_source: 'SIMULATED_DEMO',
      is_simulated: true,
    }),
  });
  return mapApiZoneToFrontend(created);
}

export async function apiAdminUpdateZone(
  zoneId: string,
  patch: {
    zone_name?: string;
    locality?: string;
    estimated_capacity?: number;
    estimated_free_spaces?: number;
    safe_entrance_lat?: number;
    safe_entrance_lng?: number;
    vehicle_type?: 'two_wheeler' | 'four_wheeler' | 'both';
    permitted_hours?: string;
    parking_status?: string;
    legal_verification_status?: string;
    verification_source?: string;
    data_confidence?: number;
    hourly_rate_inr?: number;
    restriction_type?: string;
    restriction_description?: string;
  },
): Promise<ParkingZone> {
  const updated = await request<ApiZoneDto>(`/admin/zones/${zoneId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return mapApiZoneToFrontend(updated);
}

export async function apiAdminDeleteZone(zoneId: string): Promise<void> {
  await request(`/admin/zones/${zoneId}`, { method: 'DELETE' });
}

export async function apiAdminSimulateTick(): Promise<ParkingZone[]> {
  const rows = await request<ApiZoneDto[]>('/admin/zones/simulate-tick', {
    method: 'POST',
  });
  return rows.map(mapApiZoneToFrontend);
}

export interface ApiPredictionDetailDto {
  prediction_id: number;
  zone_id: number;
  zone_code: string;
  zone_name: string;
  locality: string;
  estimated_capacity: number;
  horizon_minutes: number;
  predicted_occupancy_pct: number;
  predicted_free_spaces: number;
  expected_demand: string;
  baseline_occupancy_pct: number;
  model_name: string;
  model_version: string;
  data_status: string;
  predicted_for: string;
  generated_at: string;
  confidence_score: number;
  confidence_level: 'high' | 'moderate' | 'low_uncertain' | string;
  uncertainty_margin_pct: number;
  confidence_justified: boolean;
  justification_reason: string;
  is_simulated: boolean;
  accuracy_disclaimer: string;
}

export interface ApiPredictionHistoryDto {
  id: number;
  zone_id: number;
  zone_code: string;
  zone_name: string;
  locality: string;
  horizon_minutes: number;
  predicted_occupancy_pct: number;
  predicted_free_spaces: number;
  actual_observed_occupancy_pct: number | null;
  confidence_score: number;
  model_version: string;
  predicted_for: string;
  created_at: string;
  is_simulated: boolean;
}

export interface ApiPredictionConfidenceDto {
  zone_id: number;
  zone_code: string;
  zone_name: string;
  parking_status: string;
  confidence_score: number;
  confidence_level: string;
  uncertainty_margin_pct: number;
  confidence_justified: boolean;
  justification_reason: string;
  data_status: string;
  model_version: string;
  last_updated_at: string;
  is_simulated: boolean;
  accuracy_disclaimer: string;
}

export interface ApiAdminPredictionAnalyticsDto {
  model_name: string;
  model_version: string;
  baseline_model_version: string;
  horizon_minutes: number;
  split_strategy: string;
  train_start: string;
  train_end: string;
  test_start: string;
  test_end: string;
  train_rows: number;
  test_rows: number;
  synthetic_rows: number;
  observed_rows: number;
  simulated_mae_pct: number;
  simulated_rmse_pct: number;
  simulated_r2: number;
  baseline_mae_pct: number;
  baseline_rmse_pct: number;
  mae_improvement_over_baseline_pct: number;
  feature_importances: Array<{
    feature_key: string;
    feature: string;
    importance_pct: number;
  }>;
  prediction_vs_actual: Array<{
    timestamp: string;
    label: string;
    actual_occupancy_pct: number;
    rf_predicted_pct: number;
    baseline_predicted_pct: number;
    confidence_lower_pct: number;
    confidence_upper_pct: number;
  }>;
  zone_performance: Array<{
    zone_id: number;
    zone_code: string;
    zone_name: string;
    locality: string;
    sample_count: number;
    rf_mae_pct: number;
    baseline_mae_pct: number;
    rf_rmse_pct: number;
    mae_improvement_pct: number;
    actual_avg_pct: number;
    predicted_avg_pct: number;
    baseline_avg_pct: number;
  }>;
  historical_trends: Array<{
    hour: string;
    historical_baseline_pct: number;
    recent_actual_pct: number;
    rf_predicted_pct: number;
  }>;
  baseline_vs_observed: Array<{
    zone_id: number;
    zone_code: string;
    zone_name: string;
    locality: string;
    hour_of_day: number;
    baseline_expected_pct: number;
    actual_recorded_pct: number | null;
    variance_pct: number | null;
    observation_status: string;
  }>;
  zone_forecasts: Array<{
    zone_id: number;
    zone_code: string;
    zone_name: string;
    locality: string;
    estimated_capacity: number;
    horizon_minutes: number;
    predicted_occupancy_pct: number;
    predicted_free_spaces: number;
    expected_demand: string;
    baseline_occupancy_pct: number;
    confidence_score: number;
    confidence_level: string;
    uncertainty_margin_pct: number;
    confidence_justified: boolean;
    justification_reason: string;
    predicted_for: string;
    model_version: string;
    data_status: string;
    is_simulated: boolean;
  }>;
  data_status: string;
  accuracy_disclaimer: string;
  is_simulated_dataset: boolean;
}

export async function apiRequestPrediction(
  zone_id: number,
  horizon_minutes = 30,
): Promise<ApiPredictionDetailDto> {
  return request<ApiPredictionDetailDto>('/predictions/predict', {
    method: 'POST',
    body: JSON.stringify({ zone_id, horizon_minutes }),
  });
}

export async function apiFetchPredictionHistory(
  zoneId?: number,
  limit = 20,
): Promise<ApiPredictionHistoryDto[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (zoneId !== undefined) params.set('zone_id', String(zoneId));
  return request<ApiPredictionHistoryDto[]>(`/predictions/history?${params.toString()}`);
}

export async function apiFetchPredictionConfidence(
  zoneId: number,
  horizonMinutes = 30,
): Promise<ApiPredictionConfidenceDto> {
  return request<ApiPredictionConfidenceDto>(
    `/predictions/confidence/${zoneId}?horizon_minutes=${horizonMinutes}`,
  );
}

export async function apiAdminFetchPredictionAnalytics(
  horizonMinutes = 30,
): Promise<ApiAdminPredictionAnalyticsDto> {
  return request<ApiAdminPredictionAnalyticsDto>(
    `/admin/analytics/predictions?horizon_minutes=${horizonMinutes}`,
  );
}

export async function apiAdminRetrainPredictionModel(
  horizonMinutes = 30,
): Promise<ApiAdminPredictionAnalyticsDto> {
  return request<ApiAdminPredictionAnalyticsDto>(
    `/admin/analytics/predictions/retrain?horizon_minutes=${horizonMinutes}`,
    { method: 'POST' },
  );
}
