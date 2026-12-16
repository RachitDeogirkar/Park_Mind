import React, { useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Minus,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useParkMind } from '@/services/ParkMindContext';
import { PILOT_AREAS } from '@/services/demoData';
import { LegalBadge, StatusBadge } from '@/components/common/StatusBadge';
import { DemoDataBanner } from '@/components/common/DemoDataBanner';
import type {
  LegalVerificationStatus,
  ParkingStatus,
  ParkingZone,
  PilotAreaId,
  VehicleType,
} from '@/types/parking';

export const ZoneManagementPage: React.FC = () => {
  const { zones, addDemoZone, updateDemoZone, deleteDemoZone } = useParkMind();

  const [search, setSearch] = useState('');
  const [areaFilter, setAreaFilter] = useState<PilotAreaId | 'all'>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingZone, setEditingZone] = useState<ParkingZone | null>(null);

  // Add zone form state
  const [newName, setNewName] = useState('');
  const [newAreaId, setNewAreaId] = useState<PilotAreaId>('sitabuldi');
  const [newCapacity, setNewCapacity] = useState(40);
  const [newRate, setNewRate] = useState(25);
  const [newType, setNewType] = useState<ParkingZone['zoneType']>('Off-Street Lot');
  const [newVehicle, setNewVehicle] = useState<VehicleType>('both');
  const [newHours, setNewHours] = useState('07:00 - 22:00 (SIMULATED)');

  // Edit zone form state
  const [editForm, setEditForm] = useState<{
    name: string;
    totalCapacity: number;
    availableSlots: number;
    safeEntranceLat: number;
    safeEntranceLng: number;
    vehicleSupport: VehicleType;
    operatingHours: string;
    legalStatus: LegalVerificationStatus;
    verificationSource: string;
    restrictionDescription: string;
  }>({
    name: '',
    totalCapacity: 40,
    availableSlots: 10,
    safeEntranceLat: 21.1448,
    safeEntranceLng: 79.0834,
    vehicleSupport: 'both',
    operatingHours: '',
    legalStatus: 'demo_verified',
    verificationSource: 'SIMULATED_DEMO',
    restrictionDescription: '',
  });

  const openEditModal = (z: ParkingZone) => {
    setEditingZone(z);
    setEditForm({
      name: z.name,
      totalCapacity: z.totalCapacity,
      availableSlots: z.availableSlots,
      safeEntranceLat: z.safeEntranceLat ?? z.latitude,
      safeEntranceLng: z.safeEntranceLng ?? z.longitude,
      vehicleSupport: z.vehicleSupport,
      operatingHours: z.operatingHours,
      legalStatus: z.legalStatus,
      verificationSource: z.verificationSource ?? 'SIMULATED_DEMO',
      restrictionDescription: z.restrictionSummary ?? '',
    });
  };

  const filtered = zones.filter((z) => {
    if (areaFilter !== 'all' && z.areaId !== areaFilter) return false;
    if (
      search.trim() &&
      !`${z.name} ${z.code} ${z.areaName}`.toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const area = PILOT_AREAS.find((a) => a.id === newAreaId) ?? PILOT_AREAS[0];
    const jitterLng = (Math.random() - 0.5) * 0.004;
    const jitterLat = (Math.random() - 0.5) * 0.004;
    const lat = Number((area.center[1] + jitterLat).toFixed(4));
    const lng = Number((area.center[0] + jitterLng).toFixed(4));

    addDemoZone({
      code: `SIM-${area.name.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      name: newName.trim() || `SIMULATED — ${area.name} New Bay`,
      areaId: area.id,
      areaName: area.name,
      zoneType: newType,
      status: 'available',
      legalStatus: 'pending_review',
      latitude: lat,
      longitude: lng,
      safeEntranceLat: lat,
      safeEntranceLng: lng,
      totalCapacity: newCapacity,
      availableSlots: Math.round(newCapacity * 0.7),
      twoWheelerSlots: Math.round(newCapacity * 0.4),
      fourWheelerSlots: Math.round(newCapacity * 0.3),
      vehicleSupport: newVehicle,
      hourlyRateInr: newRate,
      operatingHours: newHours,
      aiPredictedOccupancy30m: 45,
      aiConfidencePct: 80,
      amenities: ['SIMULATED Zone'],
      permitPlaceholderRef: `SIM-NEW-${Date.now().toString().slice(-4)}`,
    });

    setNewName('');
    setShowAddModal(false);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingZone) return;
    updateDemoZone(editingZone.id, {
      name: editForm.name,
      totalCapacity: editForm.totalCapacity,
      availableSlots: Math.min(editForm.totalCapacity, editForm.availableSlots),
      safeEntranceLat: editForm.safeEntranceLat,
      safeEntranceLng: editForm.safeEntranceLng,
      vehicleSupport: editForm.vehicleSupport,
      operatingHours: editForm.operatingHours,
      legalStatus: editForm.legalStatus,
      verificationSource: editForm.verificationSource,
      restrictionDescription: editForm.restrictionDescription,
    });
    setEditingZone(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-navy-900">Parking Zone Management</h1>
          <p className="text-xs text-slate-500">
            Add/edit zones, entrance coordinates, permitted vehicles & hours, restrictions, and legal verification
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Parking Zone
        </button>
      </div>

      <DemoDataBanner />

      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by zone name, code, or corridor..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-teal-600 focus:bg-white"
          />
        </div>

        <select
          value={areaFilter}
          onChange={(e) => setAreaFilter(e.target.value as PilotAreaId | 'all')}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-navy-900 outline-none focus:border-teal-600"
        >
          <option value="all">All Pilot Areas</option>
          {PILOT_AREAS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[920px] text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">Zone</th>
              <th className="px-4 py-3">Locality & Hours</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Verification</th>
              <th className="px-4 py-3">Free / Cap</th>
              <th className="px-4 py-3">Vehicles</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((zone) => (
              <tr key={zone.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <p className="font-bold text-navy-900">{zone.name}</p>
                  <p className="font-mono text-[10px] text-slate-400">
                    {zone.code} · Ent: {(zone.safeEntranceLat ?? zone.latitude).toFixed(4)},{' '}
                    {(zone.safeEntranceLng ?? zone.longitude).toFixed(4)}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-navy-800">{zone.areaName}</p>
                  <p className="text-[11px] text-slate-500">{zone.operatingHours}</p>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1">
                    <StatusBadge status={zone.status} compact />
                    <select
                      value={zone.status}
                      onChange={(e) =>
                        updateDemoZone(zone.id, {
                          status: e.target.value as ParkingStatus,
                        })
                      }
                      className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px]"
                    >
                      <option value="available">Available</option>
                      <option value="vacating_soon">Vacating Soon</option>
                      <option value="occupied">Occupied</option>
                      <option value="unknown">Unknown</option>
                      <option value="restricted">Restricted</option>
                    </select>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1">
                    <LegalBadge status={zone.legalStatus} />
                    <select
                      value={zone.legalStatus}
                      onChange={(e) =>
                        updateDemoZone(zone.id, {
                          legalStatus: e.target.value as LegalVerificationStatus,
                        })
                      }
                      className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px]"
                    >
                      <option value="demo_verified">Verified (SIMULATED)</option>
                      <option value="pending_review">Unverified / Pending</option>
                      <option value="suspended">Suspended / Restricted</option>
                    </select>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateDemoZone(zone.id, {
                          availableSlots: Math.max(0, zone.availableSlots - 1),
                        })
                      }
                      className="rounded border border-slate-200 p-1 hover:bg-slate-100"
                      aria-label="Decrease available bays"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[50px] text-center font-semibold text-navy-900 tabular-nums">
                      {zone.availableSlots}/{zone.totalCapacity}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateDemoZone(zone.id, {
                          availableSlots: Math.min(
                            zone.totalCapacity,
                            zone.availableSlots + 1,
                          ),
                        })
                      }
                      className="rounded border border-slate-200 p-1 hover:bg-slate-100"
                      aria-label="Increase available bays"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </td>
                <td className="px-4 py-3 text-xs font-medium text-slate-700">
                  {zone.vehicleSupport === 'both'
                    ? '2W & 4W'
                    : zone.vehicleSupport === 'two_wheeler'
                    ? '2-Wheeler'
                    : '4-Wheeler'}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(zone)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-navy-900 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit
                    </button>
                    {zone.legalStatus !== 'demo_verified' ? (
                      <button
                        type="button"
                        onClick={() =>
                          updateDemoZone(zone.id, { legalStatus: 'demo_verified' })
                        }
                        className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Verify
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          updateDemoZone(zone.id, { legalStatus: 'pending_review' })
                        }
                        className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-100"
                      >
                        <ShieldAlert className="h-3 w-3" />
                        Unverify
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteDemoZone(zone.id)}
                      className="rounded p-1 text-rose-600 hover:bg-rose-50"
                      aria-label="Delete zone"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-floating"
          >
            <h2 className="text-base font-bold text-navy-900">Add Simulated Parking Zone</h2>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Zone Name
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., SIMULATED — Sitabuldi East Bay"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-teal-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Locality
                </label>
                <select
                  value={newAreaId}
                  onChange={(e) => setNewAreaId(e.target.value as PilotAreaId)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  {PILOT_AREAS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Permitted Vehicle Type
                </label>
                <select
                  value={newVehicle}
                  onChange={(e) => setNewVehicle(e.target.value as VehicleType)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="both">Both (2W & 4W)</option>
                  <option value="two_wheeler">2-Wheeler Only</option>
                  <option value="four_wheeler">4-Wheeler Only</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Zone Type
                </label>
                <select
                  value={newType}
                  onChange={(e) =>
                    setNewType(e.target.value as ParkingZone['zoneType'])
                  }
                  className="w-full rounded-lg border border-slate-300 px-2 py-2 text-xs"
                >
                  <option value="Off-Street Lot">Off-Street</option>
                  <option value="On-Street Bay">On-Street</option>
                  <option value="Multi-Level Plaza">Multi-Level</option>
                  <option value="Designated Zone">Designated</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Capacity
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={newCapacity}
                  onChange={(e) => setNewCapacity(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Rate (₹/hr)
                </label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={newRate}
                  onChange={(e) => setNewRate(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Permitted Hours
              </label>
              <input
                type="text"
                value={newHours}
                onChange={(e) => setNewHours(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                Create Zone
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full Edit Modal */}
      {editingZone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-floating"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h2 className="text-base font-bold text-navy-900">
                Edit Zone · {editingZone.code}
              </h2>
              <span className="text-xs text-slate-500">{editingZone.areaName}</span>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Zone Name
              </label>
              <input
                type="text"
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Total Capacity
                </label>
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={editForm.totalCapacity}
                  onChange={(e) =>
                    setEditForm({ ...editForm, totalCapacity: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Estimated Free Spaces
                </label>
                <input
                  type="number"
                  min={0}
                  max={editForm.totalCapacity}
                  value={editForm.availableSlots}
                  onChange={(e) =>
                    setEditForm({ ...editForm, availableSlots: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Safe Entrance Lat
                </label>
                <input
                  type="number"
                  step="0.000001"
                  value={editForm.safeEntranceLat}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      safeEntranceLat: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Safe Entrance Lng
                </label>
                <input
                  type="number"
                  step="0.000001"
                  value={editForm.safeEntranceLng}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      safeEntranceLng: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Permitted Vehicle Types
                </label>
                <select
                  value={editForm.vehicleSupport}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      vehicleSupport: e.target.value as VehicleType,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="both">Both (2W & 4W)</option>
                  <option value="two_wheeler">2-Wheeler Only</option>
                  <option value="four_wheeler">4-Wheeler Only</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Permitted Hours
                </label>
                <input
                  type="text"
                  value={editForm.operatingHours}
                  onChange={(e) =>
                    setEditForm({ ...editForm, operatingHours: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Legal Verification Status
                </label>
                <select
                  value={editForm.legalStatus}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      legalStatus: e.target.value as LegalVerificationStatus,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="demo_verified">Verified (SIMULATED)</option>
                  <option value="pending_review">Unverified / Pending</option>
                  <option value="suspended">Suspended / Restricted</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Verification Source
                </label>
                <input
                  type="text"
                  value={editForm.verificationSource}
                  onChange={(e) =>
                    setEditForm({ ...editForm, verificationSource: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Parking Restrictions Description
              </label>
              <input
                type="text"
                value={editForm.restrictionDescription}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    restrictionDescription: e.target.value,
                  })
                }
                placeholder="e.g., No parking during peak hours 17:00-20:00 (SIMULATED)"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingZone(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
