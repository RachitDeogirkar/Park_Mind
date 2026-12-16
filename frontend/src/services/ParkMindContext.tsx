import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_USER_PROFILE,
  INITIAL_DEMO_REPORTS,
  INITIAL_DEMO_SESSIONS,
  INITIAL_DEMO_ZONES,
  INITIAL_NOTIFICATIONS,
  INITIAL_SAVED_LOCATIONS,
} from '@/services/demoData';
import {
  apiAdminCreateZone,
  apiAdminDeleteZone,
  apiAdminFetchReports,
  apiAdminReviewReport,
  apiAdminSimulateTick,
  apiAdminUpdateZone,
  apiCancelVacancyClaim,
  apiConfirmVacancyDeparture,
  apiCreateReport,
  apiCreateVacancyClaim,
  apiDeleteSavedLocation,
  apiEndSession,
  apiExpressVacancyInterest,
  apiExtendSession,
  apiFetchNotifications,
  apiFetchSavedLocations,
  apiFetchSessionHistory,
  apiFetchVacancyClaims,
  apiFetchZones,
  apiGetMe,
  apiLogin,
  apiMarkAllNotificationsRead,
  apiMarkNotificationRead,
  apiMarkSessionLeaving,
  apiRegister,
  apiSaveLocation,
  apiStartSession,
  apiUpdateMe,
  type ApiVacancyClaimDto,
  type ApiZoneDto,
  getAuthToken,
  mapApiVacancyClaim,
  mapApiZoneToFrontend,
  setAuthToken,
} from '@/services/api';
import { ParkMindWsClient, type WsConnectionState } from '@/services/wsClient';
import type {
  AppNotification,
  ParkingSession,
  ParkingStatus,
  ParkingZone,
  SavedLocation,
  UserProfile,
  UserReport,
  VacancyClaim,
} from '@/types/parking';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: 'info' | 'success' | 'warning';
}

export interface AdminSettingsState {
  defaultForecastHorizonMin: 15 | 30 | 60;
  staleThresholdMinutes: number;
  autoFlagHighOccupancyPct: number;
  requireDualApprovalForZones: boolean;
  demoSimulationIntervalSec: number;
}

const DEFAULT_ADMIN_SETTINGS: AdminSettingsState = {
  defaultForecastHorizonMin: 30,
  staleThresholdMinutes: 30,
  autoFlagHighOccupancyPct: 85,
  requireDualApprovalForZones: true,
  demoSimulationIntervalSec: 15,
};

interface ParkMindContextValue {
  apiConnected: boolean;
  wsStatus: WsConnectionState;
  currentUserId: number | null;
  authRole: 'driver' | 'admin' | null;
  loginAs: (role: 'driver' | 'admin', customName?: string, customEmail?: string) => void;
  loginWithBackend: (
    email: string,
    password: string,
    expectedRole?: 'driver' | 'admin',
  ) => Promise<'driver' | 'admin'>;
  registerWithBackend: (payload: {
    full_name: string;
    email: string;
    password: string;
    vehicle_plate?: string;
  }) => Promise<void>;
  logout: () => void;

  zones: ParkingZone[];
  refreshZones: () => Promise<void>;
  addDemoZone: (
    zone: Omit<ParkingZone, 'id' | 'isSimulatedDemo' | 'lastUpdatedLabel'>,
  ) => void;
  updateDemoZone: (
    zoneId: string,
    patch: Partial<ParkingZone> & {
      restrictionType?: string;
      restrictionDescription?: string;
    },
  ) => void;
  deleteDemoZone: (zoneId: string) => void;
  simulateLiveRefresh: () => void;

  sessions: ParkingSession[];
  startDemoSession: (
    zone: ParkingZone,
    vehicleType: '2-Wheeler' | '4-Wheeler',
    expectedDurationMinutes?: number,
  ) => Promise<ParkingSession>;
  extendDemoSession: (sessionId: string, additionalMinutes: number) => Promise<void>;
  markLeavingSession: (sessionId: string) => Promise<void>;
  endDemoSession: (sessionId: string) => Promise<void>;
  reportZoneLeaving: (
    zone: ParkingZone,
    vehicleType?: '2-Wheeler' | '4-Wheeler',
    windowMinutes?: number,
  ) => Promise<void>;
  vacancyClaims: VacancyClaim[];
  expressVacancyInterest: (claimId: string) => Promise<void>;
  cancelVacancySignal: (claimId: string) => Promise<void>;
  confirmVacancyDeparture: (claimId: string) => Promise<void>;

  savedLocations: SavedLocation[];
  toggleSaveZone: (zone: ParkingZone) => void;
  removeSavedLocation: (id: string) => void;

  reports: UserReport[];
  submitUserReport: (input: {
    zoneId: string;
    reportType: UserReport['reportType'];
    reportedSlots?: number;
    notes: string;
  }) => Promise<void>;
  reviewUserReport: (
    reportId: string,
    decision: 'verified' | 'rejected',
    moderationReason?: string,
  ) => void;

  notifications: AppNotification[];
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;

  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => void;

  adminSettings: AdminSettingsState;
  updateAdminSettings: (patch: Partial<AdminSettingsState>) => void;
  resetAllDemoData: () => void;

  toasts: ToastMessage[];
  pushToast: (title: string, description?: string, variant?: ToastMessage['variant']) => void;
  dismissToast: (id: string) => void;
}

const STORAGE_KEY = 'parkmind_phase1_state_v1';

const ParkMindContext = createContext<ParkMindContextValue | null>(null);

function loadPersistedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export const ParkMindProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const persisted = loadPersistedState();

  const [apiConnected, setApiConnected] = useState(false);
  const [wsStatus, setWsStatus] = useState<WsConnectionState>('offline');
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [authRole, setAuthRole] = useState<'driver' | 'admin' | null>(
    persisted?.authRole ?? null,
  );
  const [zones, setZones] = useState<ParkingZone[]>(persisted?.zones ?? INITIAL_DEMO_ZONES);
  const [vacancyClaims, setVacancyClaims] = useState<VacancyClaim[]>([]);
  const [sessions, setSessions] = useState<ParkingSession[]>(
    persisted?.sessions ?? INITIAL_DEMO_SESSIONS,
  );
  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>(
    persisted?.savedLocations ?? INITIAL_SAVED_LOCATIONS,
  );
  const [reports, setReports] = useState<UserReport[]>(
    persisted?.reports ?? INITIAL_DEMO_REPORTS,
  );
  const [notifications, setNotifications] = useState<AppNotification[]>(
    persisted?.notifications ?? INITIAL_NOTIFICATIONS,
  );
  const [profile, setProfile] = useState<UserProfile>(
    persisted?.profile ?? DEFAULT_USER_PROFILE,
  );
  const [adminSettings, setAdminSettings] = useState<AdminSettingsState>(
    persisted?.adminSettings ?? DEFAULT_ADMIN_SETTINGS,
  );
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const pushToast = (
    title: string,
    description?: string,
    variant: ToastMessage['variant'] = 'info',
  ) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, title, description, variant }]);
    setTimeout(() => {
      dismissToast(id);
    }, 3600);
  };

  const hydrateAuthenticatedData = async (role: 'driver' | 'admin') => {
    try {
      const [sessData, savedData, notifData] = await Promise.all([
        apiFetchSessionHistory(),
        apiFetchSavedLocations(),
        apiFetchNotifications(),
      ]);
      setSessions(sessData);
      setSavedLocations(savedData);
      setNotifications(notifData);

      if (role === 'admin') {
        const repData = await apiAdminFetchReports();
        setReports(repData);
      }
    } catch {
      // Keep cached/local state if secondary call fails
    }
  };

  const refreshZones = async () => {
    try {
      const [serverZones, claims] = await Promise.all([
        apiFetchZones(),
        apiFetchVacancyClaims().catch(() => [] as VacancyClaim[]),
      ]);
      setZones(serverZones);
      setVacancyClaims(claims);
      setApiConnected(true);
    } catch {
      setApiConnected(false);
    }
  };

  // Initial backend sync on app mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [serverZones, claims] = await Promise.all([
          apiFetchZones(),
          apiFetchVacancyClaims().catch(() => [] as VacancyClaim[]),
        ]);
        if (!mounted) return;
        setZones(serverZones);
        setVacancyClaims(claims);
        setApiConnected(true);

        if (getAuthToken()) {
          const me = await apiGetMe();
          if (!mounted) return;
          const mappedRole = me.role === 'admin' || me.role === 'operator' ? 'admin' : 'driver';
          setCurrentUserId(me.id);
          setAuthRole(mappedRole);
          setProfile((prev) => ({
            ...prev,
            name: me.full_name,
            email: me.email,
            role: mappedRole,
            vehiclePlate: me.vehicle_plate ?? prev.vehiclePlate,
            preferredVehicle: me.preferred_vehicle,
          }));
          await hydrateAuthenticatedData(mappedRole);
        }
      } catch {
        if (mounted) setApiConnected(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Real-time WebSocket subscription
  useEffect(() => {
    if (!apiConnected) return;
    const client = new ParkMindWsClient(
      (msg) => {
        if (msg.event === 'zone.updated') {
          const updated = mapApiZoneToFrontend(msg.payload as unknown as ApiZoneDto);
          setZones((prev) => {
            const exists = prev.some((z) => z.id === updated.id);
            return exists
              ? prev.map((z) => (z.id === updated.id ? updated : z))
              : [updated, ...prev];
          });
        } else if (
          msg.event === 'vacancy.created' ||
          msg.event === 'vacancy.interest_updated'
        ) {
          const claim = mapApiVacancyClaim(msg.payload as unknown as ApiVacancyClaimDto);
          setVacancyClaims((prev) => {
            const exists = prev.some((c) => c.id === claim.id);
            return exists
              ? prev.map((c) => (c.id === claim.id ? claim : c))
              : [claim, ...prev];
          });
          if (msg.event === 'vacancy.created') {
            pushToast(
              `Exit Signal · ${claim.areaName}`,
              `${claim.zoneName} vacating in ~${claim.estimatedWindowMinutes}m (not guaranteed)`,
              'info',
            );
          }
        } else if (
          msg.event === 'vacancy.cancelled' ||
          msg.event === 'vacancy.confirmed' ||
          msg.event === 'vacancy.expired'
        ) {
          const claim = mapApiVacancyClaim(msg.payload as unknown as ApiVacancyClaimDto);
          setVacancyClaims((prev) => prev.filter((c) => c.id !== claim.id));
        } else if (msg.event === 'report.created' || msg.event === 'report.reviewed') {
          const r = msg.payload as {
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
          };
          const mapped: UserReport = {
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
          setReports((prev) => {
            const exists = prev.some((item) => item.id === mapped.id);
            return exists
              ? prev.map((item) => (item.id === mapped.id ? mapped : item))
              : [mapped, ...prev];
          });
        } else if (msg.event === 'notification.created') {
          const n = msg.payload as {
            id: number;
            title: string;
            message: string;
            category: AppNotification['category'];
            is_read: boolean;
            created_at?: string;
          };
          const mapped: AppNotification = {
            id: String(n.id),
            title: n.title,
            message: n.message,
            category: n.category,
            read: n.is_read,
            timestamp: n.created_at
              ? new Date(n.created_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Just now',
          };
          setNotifications((prev) =>
            prev.some((x) => x.id === mapped.id) ? prev : [mapped, ...prev],
          );
          pushToast(mapped.title, mapped.message, 'info');
        }
      },
      (state) => setWsStatus(state),
    );
    client.connect(getAuthToken());
    return () => client.disconnect();
  }, [apiConnected, authRole]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          authRole,
          zones,
          sessions,
          savedLocations,
          reports,
          notifications,
          profile,
          adminSettings,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [authRole, zones, sessions, savedLocations, reports, notifications, profile, adminSettings]);

  const loginAs = (role: 'driver' | 'admin', customName?: string, customEmail?: string) => {
    setAuthRole(role);
    setProfile((prev) => ({
      ...prev,
      role,
      name: customName?.trim() || (role === 'admin' ? 'Municipal Officer (Demo)' : prev.name),
      email:
        customEmail?.trim() ||
        (role === 'admin' ? 'admin.demo@parkmind.example.com' : prev.email),
    }));
    pushToast(
      role === 'admin' ? 'Signed in to Municipal Admin Portal' : 'Signed in to Driver Dashboard',
      'Local demo mode active',
      'success',
    );
  };

  const loginWithBackend = async (
    email: string,
    password: string,
    expectedRole?: 'driver' | 'admin',
  ): Promise<'driver' | 'admin'> => {
    try {
      const res = await apiLogin(email, password);
      const role: 'driver' | 'admin' =
        res.user.role === 'admin' || res.user.role === 'operator' ? 'admin' : 'driver';
      if (expectedRole === 'admin' && role !== 'admin') {
        throw new Error('This account does not have Municipal Admin permissions.');
      }
      setAuthToken(res.access_token);
      setApiConnected(true);
      setCurrentUserId(res.user.id);
      setAuthRole(role);
      setProfile((prev) => ({
        ...prev,
        name: res.user.full_name,
        email: res.user.email,
        role,
        vehiclePlate: res.user.vehicle_plate ?? prev.vehiclePlate,
        preferredVehicle: res.user.preferred_vehicle,
      }));
      await Promise.all([refreshZones(), hydrateAuthenticatedData(role)]);
      pushToast('Authenticated via FastAPI', `Signed in as ${res.user.full_name}`, 'success');
      return role;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed';
      // Fall back to local demo login only if backend is unreachable
      if (message.toLowerCase().includes('fetch') || message.toLowerCase().includes('network')) {
        const fallbackRole = expectedRole ?? 'driver';
        loginAs(fallbackRole, undefined, email);
        return fallbackRole;
      }
      pushToast('Authentication error', message, 'warning');
      throw err;
    }
  };

  const registerWithBackend = async (payload: {
    full_name: string;
    email: string;
    password: string;
    vehicle_plate?: string;
  }): Promise<void> => {
    try {
      const res = await apiRegister(payload);
      setAuthToken(res.access_token);
      setApiConnected(true);
      setCurrentUserId(res.user.id);
      setAuthRole('driver');
      setProfile((prev) => ({
        ...prev,
        name: res.user.full_name,
        email: res.user.email,
        role: 'driver',
        vehiclePlate: res.user.vehicle_plate ?? prev.vehiclePlate,
      }));
      await Promise.all([refreshZones(), hydrateAuthenticatedData('driver')]);
      pushToast('Driver account created', res.user.email, 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Registration failed';
      pushToast('Registration error', message, 'warning');
      throw err;
    }
  };

  const logout = () => {
    setAuthToken(null);
    setCurrentUserId(null);
    setAuthRole(null);
    pushToast('Signed out', 'Session token cleared', 'info');
  };

  const addDemoZone = (
    zoneInput: Omit<ParkingZone, 'id' | 'isSimulatedDemo' | 'lastUpdatedLabel'>,
  ) => {
    if (apiConnected && getAuthToken()) {
      apiAdminCreateZone({
        zone_code: zoneInput.code,
        zone_name: zoneInput.name,
        locality: zoneInput.areaName,
        latitude: zoneInput.latitude,
        longitude: zoneInput.longitude,
        zone_type: zoneInput.zoneType,
        estimated_capacity: zoneInput.totalCapacity,
        estimated_free_spaces: zoneInput.availableSlots,
        hourly_rate_inr: zoneInput.hourlyRateInr,
      })
        .then((created) => {
          setZones((prev) => [created, ...prev]);
          pushToast('Simulated zone saved to database', created.name, 'success');
        })
        .catch((err) => pushToast('Create zone failed', String(err.message), 'warning'));
      return;
    }

    const newZone: ParkingZone = {
      ...zoneInput,
      id: `demo-zone-${Date.now()}`,
      isSimulatedDemo: true,
      lastUpdatedLabel: 'SIMULATED · Just created',
    };
    setZones((prev) => [newZone, ...prev]);
    pushToast('Simulated zone added', newZone.name, 'success');
  };

  const updateDemoZone = (
    zoneId: string,
    patch: Partial<ParkingZone> & {
      restrictionType?: string;
      restrictionDescription?: string;
    },
  ) => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(zoneId)) {
      apiAdminUpdateZone(zoneId, {
        zone_name: patch.name,
        locality: patch.areaName,
        estimated_capacity: patch.totalCapacity,
        estimated_free_spaces: patch.availableSlots,
        safe_entrance_lat: patch.safeEntranceLat,
        safe_entrance_lng: patch.safeEntranceLng,
        vehicle_type: patch.vehicleSupport,
        permitted_hours: patch.operatingHours,
        parking_status: patch.status,
        legal_verification_status:
          patch.legalStatus === 'suspended'
            ? 'suspended'
            : patch.legalStatus === 'pending_review'
            ? 'pending_review'
            : patch.legalStatus === 'demo_verified'
            ? 'SIMULATED'
            : undefined,
        verification_source: patch.verificationSource,
        data_confidence: patch.dataConfidence,
        hourly_rate_inr: patch.hourlyRateInr,
        restriction_type: patch.restrictionType,
        restriction_description: patch.restrictionDescription,
      })
        .then((updated) => {
          setZones((prev) => prev.map((z) => (z.id === zoneId ? updated : z)));
          pushToast('Zone updated in database', updated.name, 'success');
        })
        .catch((err) => pushToast('Update failed', String(err.message), 'warning'));
      return;
    }

    setZones((prev) =>
      prev.map((z) => {
        if (z.id !== zoneId) return z;
        const nextAvailable =
          patch.availableSlots !== undefined ? patch.availableSlots : z.availableSlots;
        let nextStatus: ParkingStatus = patch.status ?? z.status;
        if (patch.status === undefined && patch.availableSlots !== undefined) {
          if (nextAvailable <= 0) nextStatus = 'occupied';
          else nextStatus = 'available';
        }
        return {
          ...z,
          ...patch,
          status: nextStatus,
          lastUpdatedLabel: 'SIMULATED · Updated now',
        };
      }),
    );
  };

  const deleteDemoZone = (zoneId: string) => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(zoneId)) {
      apiAdminDeleteZone(zoneId)
        .then(() => {
          setZones((prev) => prev.filter((z) => z.id !== zoneId));
          pushToast('Zone deleted from database', undefined, 'warning');
        })
        .catch((err) => pushToast('Delete failed', String(err.message), 'warning'));
      return;
    }

    setZones((prev) => prev.filter((z) => z.id !== zoneId));
    pushToast('Simulated zone removed', undefined, 'warning');
  };

  const simulateLiveRefresh = () => {
    if (apiConnected && getAuthToken() && authRole === 'admin') {
      apiAdminSimulateTick()
        .then((updated) => {
          setZones(updated);
          pushToast('Telemetry refreshed via FastAPI', 'Simulated zones updated', 'info');
        })
        .catch(() => refreshZones());
      return;
    }
    if (apiConnected) {
      refreshZones().then(() =>
        pushToast('Zones refreshed from backend', undefined, 'info'),
      );
      return;
    }

    setZones((prev) =>
      prev.map((z) => {
        if (z.status === 'unknown') return z;
        const delta = Math.floor(Math.random() * 5) - 2;
        const nextAvail = Math.max(0, Math.min(z.totalCapacity, z.availableSlots + delta));
        const nextStatus: ParkingStatus =
          nextAvail === 0 ? 'occupied' : nextAvail <= 4 ? 'vacating_soon' : 'available';
        return {
          ...z,
          availableSlots: nextAvail,
          status: nextStatus,
          lastUpdatedLabel: 'SIMULATED · Refreshed now',
        };
      }),
    );
    pushToast('Simulated telemetry refreshed', 'Local demo values updated', 'info');
  };

  const startDemoSession = async (
    zone: ParkingZone,
    vehicleType: '2-Wheeler' | '4-Wheeler',
    expectedDurationMinutes = 60,
  ): Promise<ParkingSession> => {
    if (zone.status === 'restricted') {
      const msg = 'Parking is restricted or unverified in this zone.';
      pushToast('Action blocked', msg, 'warning');
      throw new Error(msg);
    }

    if (apiConnected && getAuthToken() && /^\d+$/.test(zone.id)) {
      try {
        const created = await apiStartSession({
          zone_id: Number(zone.id),
          vehicle_type: vehicleType,
          expected_duration_minutes: expectedDurationMinutes,
          vehicle_number: profile.vehiclePlate,
        });
        setSessions((prev) => [created, ...prev]);
        await Promise.all([refreshZones(), hydrateAuthenticatedData(authRole ?? 'driver')]);
        pushToast(
          'Parked Here — Session Started',
          `${zone.name} · ${expectedDurationMinutes}m (30m grace period applies)`,
          'success',
        );
        return created;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to start session';
        pushToast('Session error', msg, 'warning');
        throw err;
      }
    }

    const nowMs = Date.now();
    const expectedEndIso = new Date(nowMs + expectedDurationMinutes * 60000).toISOString();
    const graceEndIso = new Date(
      nowMs + (expectedDurationMinutes + 30) * 60000,
    ).toISOString();
    const billedHours = Math.max(1, Math.ceil(expectedDurationMinutes / 60));

    const newSession: ParkingSession = {
      id: `demo-sess-${nowMs}`,
      zoneId: zone.id,
      zoneName: zone.name,
      areaName: zone.areaName,
      vehicleNumber: profile.vehiclePlate,
      vehicleType,
      startedAt: new Date(nowMs).toISOString(),
      expectedDurationMinutes,
      expectedEndAt: expectedEndIso,
      graceEndsAt: graceEndIso,
      durationMinutes: 0,
      estimatedCostInr: zone.hourlyRateInr * billedHours,
      status: 'active',
      isSimulatedDemo: true,
    };
    setSessions((prev) => [newSession, ...prev]);
    if (zone.availableSlots > 0) {
      updateDemoZone(zone.id, { availableSlots: zone.availableSlots - 1 });
    }
    pushToast(
      'Parked Here — Demo Session Started',
      `${zone.name} · ${expectedDurationMinutes} mins`,
      'success',
    );
    return newSession;
  };

  const extendDemoSession = async (
    sessionId: string,
    additionalMinutes: number,
  ): Promise<void> => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(sessionId)) {
      await apiExtendSession(sessionId, additionalMinutes);
      await hydrateAuthenticatedData(authRole ?? 'driver');
      pushToast('Parking time extended', `+${additionalMinutes} minutes added`, 'success');
      return;
    }

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        const anchorMs = Math.max(Date.now(), new Date(s.expectedEndAt).getTime());
        const nextEnd = new Date(anchorMs + additionalMinutes * 60000).toISOString();
        const nextGrace = new Date(
          anchorMs + (additionalMinutes + 30) * 60000,
        ).toISOString();
        const nextDur = s.expectedDurationMinutes + additionalMinutes;
        return {
          ...s,
          status: 'active',
          expectedDurationMinutes: nextDur,
          expectedEndAt: nextEnd,
          graceEndsAt: nextGrace,
        };
      }),
    );
    pushToast('Parking time extended', `+${additionalMinutes} minutes (Demo)`, 'success');
  };

  const markLeavingSession = async (sessionId: string): Promise<void> => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(sessionId)) {
      await apiMarkSessionLeaving(sessionId);
      await Promise.all([refreshZones(), hydrateAuthenticatedData(authRole ?? 'driver')]);
      pushToast('Marked Vacating Soon', "Zone updated from your 'I'm leaving' report", 'info');
      return;
    }

    const target = sessions.find((s) => s.id === sessionId);
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, status: 'leaving' } : s)),
    );
    if (target) {
      const z = zones.find((item) => item.id === target.zoneId);
      if (z && z.status !== 'restricted') {
        updateDemoZone(z.id, {
          status: 'vacating_soon',
          statusReason: 'User reported they are leaving soon.',
        });
      }
    }
    pushToast('Marked Vacating Soon', 'Nearby drivers notified (Demo)', 'info');
  };

  const reportZoneLeaving = async (
    zone: ParkingZone,
    vehicleType: '2-Wheeler' | '4-Wheeler' = '4-Wheeler',
    windowMinutes = 10,
  ): Promise<void> => {
    if (zone.status === 'restricted') {
      const msg = 'Cannot report vacancy on a restricted zone.';
      pushToast('Action blocked', msg, 'warning');
      throw new Error(msg);
    }

    if (apiConnected && getAuthToken() && /^\d+$/.test(zone.id)) {
      const created = await apiCreateVacancyClaim(
        Number(zone.id),
        vehicleType,
        windowMinutes,
      );
      setVacancyClaims((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
      await refreshZones();
      pushToast(
        "Exit Signal Broadcasted ('I'm leaving')",
        `${zone.name} marked Vacating Soon (~${windowMinutes}m window, not guaranteed)`,
        'success',
      );
      return;
    }

    const nowMs = Date.now();
    const localClaim: VacancyClaim = {
      id: `local-claim-${nowMs}`,
      zoneId: zone.id,
      zoneName: zone.name,
      areaName: zone.areaName,
      userId: currentUserId ?? 0,
      reporterName: profile.name,
      claimType: 'leaving_now',
      estimatedWindowMinutes: windowMinutes,
      expectedVacateAt: new Date(nowMs + windowMinutes * 60000).toISOString(),
      vehicleType,
      status: 'active',
      interestedCount: 0,
      userHasInterest: false,
      disclaimer: 'Potential vacancy signal only — not a guaranteed parking reservation.',
      createdAt: new Date(nowMs).toISOString(),
    };
    setVacancyClaims((prev) => [localClaim, ...prev]);
    updateDemoZone(zone.id, {
      status: 'vacating_soon',
      statusReason: `User leaving within ~${windowMinutes}m (not guaranteed).`,
    });
    pushToast("Reported 'I'm leaving'", `${zone.name} marked Vacating Soon`, 'success');
  };

  const expressVacancyInterest = async (claimId: string): Promise<void> => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(claimId)) {
      const updated = await apiExpressVacancyInterest(claimId);
      setVacancyClaims((prev) => prev.map((c) => (c.id === claimId ? updated : c)));
      pushToast(
        'Interest recorded',
        'Potential vacancy only — not a guaranteed reservation',
        'success',
      );
      return;
    }
    setVacancyClaims((prev) =>
      prev.map((c) =>
        c.id === claimId && !c.userHasInterest
          ? { ...c, interestedCount: c.interestedCount + 1, userHasInterest: true }
          : c,
      ),
    );
    pushToast('Interest recorded (Demo)', 'Not a guaranteed reservation', 'info');
  };

  const cancelVacancySignal = async (claimId: string): Promise<void> => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(claimId)) {
      await apiCancelVacancyClaim(claimId);
      setVacancyClaims((prev) => prev.filter((c) => c.id !== claimId));
      await refreshZones();
      pushToast('Departure report cancelled', 'Zone status reverted', 'info');
      return;
    }
    const claim = vacancyClaims.find((c) => c.id === claimId);
    setVacancyClaims((prev) => prev.filter((c) => c.id !== claimId));
    if (claim) {
      const z = zones.find((item) => item.id === claim.zoneId);
      if (z && z.status === 'vacating_soon') {
        updateDemoZone(z.id, {
          status: z.availableSlots > 0 ? 'available' : 'occupied',
          statusReason: 'Departure report cancelled.',
        });
      }
    }
    pushToast('Departure report cancelled', undefined, 'info');
  };

  const confirmVacancyDeparture = async (claimId: string): Promise<void> => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(claimId)) {
      await apiConfirmVacancyDeparture(claimId);
      setVacancyClaims((prev) => prev.filter((c) => c.id !== claimId));
      await refreshZones();
      pushToast('Departure confirmed', 'Space marked AVAILABLE', 'success');
      return;
    }
    const claim = vacancyClaims.find((c) => c.id === claimId);
    setVacancyClaims((prev) => prev.filter((c) => c.id !== claimId));
    if (claim) {
      const z = zones.find((item) => item.id === claim.zoneId);
      if (z && z.status !== 'restricted') {
        updateDemoZone(z.id, {
          availableSlots: Math.min(z.totalCapacity, z.availableSlots + 1),
          status: 'available',
          statusReason: 'Departure confirmed.',
        });
      }
    }
    pushToast('Departure confirmed', 'Space marked AVAILABLE', 'success');
  };

  const endDemoSession = async (sessionId: string): Promise<void> => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(sessionId)) {
      await apiEndSession(sessionId);
      await Promise.all([refreshZones(), hydrateAuthenticatedData(authRole ?? 'driver')]);
      pushToast('Session completed', 'Saved to parking history', 'info');
      return;
    }

    const target = sessions.find((s) => s.id === sessionId);
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              status: 'completed',
              endedAt: new Date().toISOString(),
              durationMinutes: Math.max(30, s.durationMinutes || 35),
            }
          : s,
      ),
    );
    if (target) {
      const z = zones.find((item) => item.id === target.zoneId);
      if (z && z.status !== 'restricted' && z.availableSlots < z.totalCapacity) {
        updateDemoZone(z.id, {
          availableSlots: z.availableSlots + 1,
          status: 'available',
        });
      }
    }
    pushToast('Demo session ended', undefined, 'info');
  };

  const toggleSaveZone = (zone: ParkingZone) => {
    const existing = savedLocations.find((s) => s.zoneId === zone.id);
    if (apiConnected && getAuthToken() && /^\d+$/.test(zone.id)) {
      if (existing) {
        apiDeleteSavedLocation(existing.id)
          .then(() => {
            setSavedLocations((prev) => prev.filter((s) => s.id !== existing.id));
            pushToast('Removed saved location', zone.name, 'info');
          })
          .catch((err) => pushToast('Remove failed', String(err.message), 'warning'));
      } else {
        apiSaveLocation(zone)
          .then((saved) => {
            setSavedLocations((prev) => [saved, ...prev]);
            pushToast('Location saved', zone.name, 'success');
          })
          .catch((err) => pushToast('Save failed', String(err.message), 'warning'));
      }
      return;
    }

    if (existing) {
      setSavedLocations((prev) => prev.filter((s) => s.zoneId !== zone.id));
      pushToast('Removed from Saved Locations', zone.name, 'info');
      return;
    }
    const item: SavedLocation = {
      id: `saved-${Date.now()}`,
      label: zone.name,
      areaId: zone.areaId,
      areaName: zone.areaName,
      zoneId: zone.id,
      latitude: zone.latitude,
      longitude: zone.longitude,
      notes: `${zone.zoneType} · ₹${zone.hourlyRateInr}/hr (Demo)`,
      savedAt: 'Saved just now',
    };
    setSavedLocations((prev) => [item, ...prev]);
    pushToast('Saved location', zone.name, 'success');
  };

  const removeSavedLocation = (id: string) => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(id)) {
      apiDeleteSavedLocation(id)
        .then(() => {
          setSavedLocations((prev) => prev.filter((s) => s.id !== id));
          pushToast('Saved location removed', undefined, 'info');
        })
        .catch((err) => pushToast('Delete failed', String(err.message), 'warning'));
      return;
    }
    setSavedLocations((prev) => prev.filter((s) => s.id !== id));
    pushToast('Saved location removed', undefined, 'info');
  };

  const submitUserReport = async (input: {
    zoneId: string;
    reportType: UserReport['reportType'];
    reportedSlots?: number;
    notes: string;
  }): Promise<void> => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(input.zoneId)) {
      const created = await apiCreateReport({
        zone_id: Number(input.zoneId),
        report_type: input.reportType,
        reported_free_spaces: input.reportedSlots,
        notes: input.notes,
      });
      setReports((prev) => [created, ...prev]);
      await refreshZones();
      pushToast('Report submitted', 'Zone status & moderation queue updated', 'success');
      return;
    }

    const zone = zones.find((z) => z.id === input.zoneId);
    const newReport: UserReport = {
      id: `rep-${Date.now()}`,
      zoneId: input.zoneId,
      zoneName: zone?.name ?? 'Unknown Demo Zone',
      areaName: zone?.areaName ?? 'Nagpur',
      reporterName: profile.name,
      reportType: input.reportType,
      reportedSlots: input.reportedSlots,
      notes: input.notes,
      status: 'pending',
      createdAt: 'Just now (Demo)',
      isSimulatedDemo: true,
    };
    setReports((prev) => [newReport, ...prev]);

    if (zone && zone.status !== 'restricted') {
      if (input.reportType === 'incorrect_info' || input.reportType === 'unverified_zone') {
        updateDemoZone(zone.id, { status: 'unknown', statusReason: 'Incorrect info reported.' });
      } else if (input.reportType === 'vacating_soon') {
        updateDemoZone(zone.id, { status: 'vacating_soon', statusReason: 'User leaving soon.' });
      } else if (input.reportType === 'occupied' || input.reportType === 'full_lot') {
        updateDemoZone(zone.id, {
          status: zone.availableSlots <= 1 ? 'occupied' : 'unknown',
          availableSlots: zone.availableSlots <= 1 ? 0 : zone.availableSlots,
        });
      } else if (input.reportType === 'available' || input.reportType === 'availability_update') {
        updateDemoZone(zone.id, {
          status: 'available',
          availableSlots: Math.max(1, input.reportedSlots ?? 1),
        });
      }
    }
    pushToast('Report submitted', 'Queued in Admin Reports', 'success');
  };

  const reviewUserReport = (
    reportId: string,
    decision: 'verified' | 'rejected',
    moderationReason?: string,
  ) => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(reportId)) {
      apiAdminReviewReport(reportId, decision, moderationReason)
        .then(async () => {
          await Promise.all([refreshZones(), hydrateAuthenticatedData('admin')]);
          pushToast(`Report ${decision}`, 'Database & audit log updated', 'success');
        })
        .catch((err) => pushToast('Review failed', String(err.message), 'warning'));
      return;
    }

    const target = reports.find((r) => r.id === reportId);
    setReports((prev) =>
      prev.map((r) =>
        r.id === reportId ? { ...r, status: decision, moderationReason } : r,
      ),
    );
    if (decision === 'verified' && target) {
      if (target.reportedSlots !== undefined) {
        updateDemoZone(target.zoneId, { availableSlots: target.reportedSlots });
      } else if (target.reportType === 'full_lot') {
        updateDemoZone(target.zoneId, { availableSlots: 0, status: 'occupied' });
      } else if (target.reportType === 'vacating_soon') {
        updateDemoZone(target.zoneId, { status: 'vacating_soon' });
      }
    }
    pushToast(`Report ${decision}`, undefined, decision === 'verified' ? 'success' : 'warning');
  };

  const markNotificationRead = (id: string) => {
    if (apiConnected && getAuthToken() && /^\d+$/.test(id)) {
      apiMarkNotificationRead(id).catch(() => {});
    }
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = () => {
    if (apiConnected && getAuthToken()) {
      apiMarkAllNotificationsRead().catch(() => {});
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    pushToast('All notifications marked read', undefined, 'info');
  };

  const clearNotifications = () => {
    setNotifications([]);
    pushToast('Notifications cleared', undefined, 'info');
  };

  const updateProfile = (patch: Partial<UserProfile>) => {
    if (apiConnected && getAuthToken()) {
      apiUpdateMe({
        full_name: patch.name,
        vehicle_plate: patch.vehiclePlate,
        preferred_vehicle: patch.preferredVehicle,
      }).catch(() => {});
    }
    setProfile((prev) => ({ ...prev, ...patch }));
    pushToast('Profile settings saved', undefined, 'success');
  };

  const updateAdminSettings = (patch: Partial<AdminSettingsState>) => {
    setAdminSettings((prev) => ({ ...prev, ...patch }));
    pushToast('Admin settings updated', undefined, 'success');
  };

  const resetAllDemoData = () => {
    setZones(INITIAL_DEMO_ZONES);
    setSessions(INITIAL_DEMO_SESSIONS);
    setSavedLocations(INITIAL_SAVED_LOCATIONS);
    setReports(INITIAL_DEMO_REPORTS);
    setNotifications(INITIAL_NOTIFICATIONS);
    setProfile(DEFAULT_USER_PROFILE);
    setAdminSettings(DEFAULT_ADMIN_SETTINGS);
    pushToast('Demo dataset reset', 'Restored initial simulated Nagpur zones', 'info');
  };

  return (
    <ParkMindContext.Provider
      value={{
        apiConnected,
        wsStatus,
        currentUserId,
        authRole,
        loginAs,
        loginWithBackend,
        registerWithBackend,
        logout,
        zones,
        refreshZones,
        addDemoZone,
        updateDemoZone,
        deleteDemoZone,
        simulateLiveRefresh,
        sessions,
        startDemoSession,
        extendDemoSession,
        markLeavingSession,
        endDemoSession,
        reportZoneLeaving,
        vacancyClaims,
        expressVacancyInterest,
        cancelVacancySignal,
        confirmVacancyDeparture,
        savedLocations,
        toggleSaveZone,
        removeSavedLocation,
        reports,
        submitUserReport,
        reviewUserReport,
        notifications,
        markNotificationRead,
        markAllNotificationsRead,
        clearNotifications,
        profile,
        updateProfile,
        adminSettings,
        updateAdminSettings,
        resetAllDemoData,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </ParkMindContext.Provider>
  );
};

export function useParkMind(): ParkMindContextValue {
  const ctx = useContext(ParkMindContext);
  if (!ctx) {
    throw new Error('useParkMind must be used inside ParkMindProvider');
  }
  return ctx;
}
