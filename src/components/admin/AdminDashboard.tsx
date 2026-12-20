import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ExternalLink,
  Plus,
  Search,
  ShieldCheck,
  Siren,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRideSafety } from '../../context/RideSafetyContext';
import { validateHospitalForm } from '../../config/validation';
import {
  createParticipatingHospital,
  fetchAllHospitalStaff,
  fetchAllUsersForAdmin,
  fetchParticipatingHospitals,
  subscribeToAllIncidents,
  subscribeToNotifications,
  updateHospitalStaffStatus,
  updateHospitalStatus,
  updateIncidentStatus,
  updateUserRoleByAdmin,
} from '../../services/firestoreDataService';
import { getGoogleMapsDirectionsUrl } from '../../services/locationService';
import type {
  Hospital,
  HospitalStaff,
  Incident,
  NearbyHospitalPlace,
  NotificationRecord,
  TraumaLevel,
  UserProfile,
  UserRole,
} from '../../types/models';
import { IncidentMap, type MapIncidentPin } from '../common/IncidentMap';
import { EmptyState, ErrorBanner, LoadingRows } from '../common/StateViews';
import { IncidentStatusTag, SemanticStatusTag } from '../common/StatusBadge';

type AdminTab = 'overview' | 'users' | 'hospitals' | 'incidents';

export function AdminDashboard({ onBack }: { onBack?: () => void }) {
  const { user, isAdmin, isDemoMode, setDemoMode, signIn } = useAuth();
  const {
    activeProfile,
    hospitals: sharedHospitals,
    incidents: sharedIncidents,
    notifications: sharedNotifications,
  } = useRideSafety();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [users, setUsers] = useState<UserProfile[]>([activeProfile]);
  const [hospitals, setHospitals] = useState<Hospital[]>(sharedHospitals);
  const [staffRequests, setStaffRequests] = useState<HospitalStaff[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>(sharedIncidents);
  const [notifications, setNotifications] = useState<NotificationRecord[]>(sharedNotifications);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [hospitalSearch, setHospitalSearch] = useState('');
  const [incidentSearch, setIncidentSearch] = useState('');
  const [incidentStatusFilter, setIncidentStatusFilter] = useState<'all' | 'active' | 'resolved'>(
    'all'
  );
  const [showAddHospitalForm, setShowAddHospitalForm] = useState(false);

  const [hospitalForm, setHospitalForm] = useState({
    name: '',
    code: '',
    address: '',
    phone: '',
    emergencyDeskPhone: '',
    lat: '',
    lng: '',
    traumaLevel: 'Level 1' as TraumaLevel,
  });
  const [hospitalErrors, setHospitalErrors] = useState<Record<string, string>>({});
  const [creatingHospital, setCreatingHospital] = useState(false);
  const [hospitalSuccess, setHospitalSuccess] = useState<string | null>(null);

  const isLiveAdmin = Boolean(user && isAdmin);
  const canViewAdmin = isLiveAdmin || isDemoMode || !user;

  useEffect(() => {
    if (!isLiveAdmin || !user) {
      setUsers([activeProfile]);
      setHospitals(sharedHospitals);
      setIncidents(sharedIncidents);
      setNotifications(sharedNotifications);
      return;
    }

    setLoading(true);
    setError(null);

    Promise.all([
      fetchAllUsersForAdmin(),
      fetchParticipatingHospitals(true),
      fetchAllHospitalStaff(),
    ])
      .then(([userList, hospList, staffList]) => {
        setUsers(userList);
        setHospitals(hospList);
        setStaffRequests(staffList);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load admin records.');
      })
      .finally(() => setLoading(false));

    const unsubInc = subscribeToAllIncidents(setIncidents);
    const unsubNotif = subscribeToNotifications(user.uid, true, setNotifications);
    return () => {
      unsubInc();
      unsubNotif();
    };
  }, [isLiveAdmin, user, activeProfile, sharedHospitals, sharedIncidents, sharedNotifications]);

  const metrics = useMemo(() => {
    const riders = users.filter((u) => u.role === 'rider' || u.role === 'family').length;
    const participating = hospitals.filter((h) => h.status === 'active').length;
    const pendingStaff = staffRequests.filter((s) => s.status === 'pending').length;

    const byIncidentStatus = {
      active: incidents.filter((i) => i.status === 'active').length,
      acknowledged: incidents.filter((i) => i.status === 'hospital_acknowledged').length,
      responseConfirmed: incidents.filter((i) => i.status === 'response_confirmed').length,
      resolved: incidents.filter((i) => i.status === 'resolved').length,
      falseAlarm: incidents.filter((i) => i.status === 'false_alarm').length,
    };

    const activeIncidents =
      byIncidentStatus.active +
      byIncidentStatus.acknowledged +
      byIncidentStatus.responseConfirmed;
    const resolvedIncidents = byIncidentStatus.resolved + byIncidentStatus.falseAlarm;

    const deliveredInApp = notifications.filter(
      (n) => n.deliveryStatus === 'delivered_in_app' || n.deliveryStatus === 'acknowledged'
    ).length;
    const queuedPending = notifications.filter(
      (n) => n.deliveryStatus === 'queued_fcm_pending'
    ).length;
    const failedNotifs = notifications.filter((n) => n.deliveryStatus === 'failed').length;

    return {
      riders,
      participating,
      pendingStaff,
      activeIncidents,
      resolvedIncidents,
      byIncidentStatus,
      deliveredInApp,
      queuedPending,
      failedNotifs,
      totalNotifications: notifications.length,
    };
  }, [users, hospitals, staffRequests, incidents, notifications]);

  const cityMapHospitals: NearbyHospitalPlace[] = useMemo(
    () =>
      hospitals.map((h) => ({
        placeId: h.id,
        name: h.name,
        address: h.address,
        phone: h.emergencyDeskPhone || h.phone,
        lat: h.lat,
        lng: h.lng,
        distanceKm: 0,
        source: 'registered_firestore',
        registeredHospitalId: h.id,
        traumaLevel: h.traumaLevel,
        isDemoRecord: h.isDemoRecord,
      })),
    [hospitals]
  );

  const cityMapIncidents: MapIncidentPin[] = useMemo(
    () =>
      incidents.map((i) => ({
        id: i.id,
        label: i.riderName,
        lat: i.lat,
        lng: i.lng,
        subtitle: `${i.triggerSource.replace(/_/g, ' ')} · ${i.status.replace(/_/g, ' ')}`,
        status: i.status === 'hospital_acknowledged' ? 'acknowledged' : i.status,
      })),
    [incidents]
  );

  const mapCenter = useMemo(() => {
    if (incidents[0]) return { lat: incidents[0].lat, lng: incidents[0].lng };
    if (hospitals[0]) return { lat: hospitals[0].lat, lng: hospitals[0].lng };
    return { lat: 12.9716, lng: 77.5946 };
  }, [incidents, hospitals]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.vehicle?.registrationNumber || '').toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userRoleFilter]);

  const filteredHospitals = useMemo(() => {
    const q = hospitalSearch.trim().toLowerCase();
    if (!q) return hospitals;
    return hospitals.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.code.toLowerCase().includes(q) ||
        h.traumaLevel.toLowerCase().includes(q)
    );
  }, [hospitals, hospitalSearch]);

  const filteredIncidents = useMemo(() => {
    const q = incidentSearch.trim().toLowerCase();
    return incidents.filter((i) => {
      if (incidentStatusFilter === 'active') {
        if (!['active', 'hospital_acknowledged', 'response_confirmed'].includes(i.status)) {
          return false;
        }
      } else if (incidentStatusFilter === 'resolved') {
        if (!['resolved', 'false_alarm'].includes(i.status)) return false;
      }
      if (!q) return true;
      return (
        i.riderName.toLowerCase().includes(q) ||
        i.id.toLowerCase().includes(q) ||
        (i.acknowledgedByHospitalName || '').toLowerCase().includes(q)
      );
    });
  }, [incidents, incidentSearch, incidentStatusFilter]);

  const handleCreateHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    setHospitalSuccess(null);
    const validation = validateHospitalForm(hospitalForm);
    setHospitalErrors(validation.errors);
    if (!validation.valid) return;

    if (!isLiveAdmin || !user) {
      const demoHosp: Hospital = {
        id: `demo_hosp_${Date.now()}`,
        name: hospitalForm.name.trim(),
        code: hospitalForm.code.trim(),
        address: hospitalForm.address.trim(),
        phone: hospitalForm.phone.trim(),
        emergencyDeskPhone: hospitalForm.emergencyDeskPhone.trim(),
        lat: Number(hospitalForm.lat),
        lng: Number(hospitalForm.lng),
        traumaLevel: hospitalForm.traumaLevel,
        status: 'active',
        isDemoRecord: true,
        createdBy: 'demo_admin',
      };
      setHospitals((prev) => [demoHosp, ...prev]);
      setHospitalSuccess('Demo hospital added locally (not persisted to Firestore).');
      setShowAddHospitalForm(false);
      return;
    }

    setCreatingHospital(true);
    try {
      const created = await createParticipatingHospital(user.uid, {
        name: hospitalForm.name,
        code: hospitalForm.code,
        address: hospitalForm.address,
        phone: hospitalForm.phone,
        emergencyDeskPhone: hospitalForm.emergencyDeskPhone,
        lat: Number(hospitalForm.lat),
        lng: Number(hospitalForm.lng),
        traumaLevel: hospitalForm.traumaLevel,
      });
      setHospitals((prev) => [created, ...prev]);
      setHospitalForm({
        name: '',
        code: '',
        address: '',
        phone: '',
        emergencyDeskPhone: '',
        lat: '',
        lng: '',
        traumaLevel: 'Level 1',
      });
      setHospitalSuccess(`Registered ${created.name} in Cloud Firestore.`);
      setShowAddHospitalForm(false);
    } catch (err) {
      setHospitalErrors({
        form: err instanceof Error ? err.message : 'Unable to register hospital.',
      });
    } finally {
      setCreatingHospital(false);
    }
  };

  const handleToggleHospitalStatus = async (h: Hospital) => {
    const nextStatus = h.status === 'active' ? 'suspended' : 'active';
    if (!isLiveAdmin) {
      setHospitals((prev) =>
        prev.map((row) => (row.id === h.id ? { ...row, status: nextStatus } : row))
      );
      return;
    }
    try {
      await updateHospitalStatus(h.id, nextStatus);
      setHospitals((prev) =>
        prev.map((row) => (row.id === h.id ? { ...row, status: nextStatus } : row))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update hospital status.');
    }
  };

  const handleUserRoleChange = async (targetUid: string, nextRole: UserRole) => {
    if (!isLiveAdmin) {
      setUsers((prev) => prev.map((u) => (u.uid === targetUid ? { ...u, role: nextRole } : u)));
      return;
    }
    try {
      await updateUserRoleByAdmin(targetUid, nextRole);
      setUsers((prev) => prev.map((u) => (u.uid === targetUid ? { ...u, role: nextRole } : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update user role.');
    }
  };

  const handleStaffDecision = async (staffUid: string, status: 'active' | 'revoked') => {
    if (!isLiveAdmin) return;
    try {
      await updateHospitalStaffStatus(staffUid, status);
      setStaffRequests((prev) =>
        prev.map((s) => (s.uid === staffUid ? { ...s, status } : s))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update staff request.');
    }
  };

  const handleResolveIncident = async (incidentId: string) => {
    if (!isLiveAdmin) {
      setIncidents((prev) =>
        prev.map((i) => (i.id === incidentId ? { ...i, status: 'resolved' } : i))
      );
      return;
    }
    try {
      await updateIncidentStatus(incidentId, 'resolved', { notes: 'Marked resolved by Admin.' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resolve incident.');
    }
  };

  if (!canViewAdmin) {
    return (
      <div className="max-w-xl mx-auto py-4 space-y-4">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-400 hover:text-teal-300"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to safety app</span>
          </button>
        )}

        <div className="rr-card p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-teal-500/15 border border-teal-400/30 text-teal-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="rr-kicker text-teal-400">Operations Governance</p>
              <h2 className="mt-1 font-display text-xl font-semibold text-white">Admin console</h2>
              <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                {user
                  ? `Signed in as ${user.email}. Administrative tools require a verified Admin account in Firestore.`
                  : 'Sign in with an authorized Admin Google account to oversee citywide incidents, hospitals, and user roles.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!user && (
              <button type="button" onClick={() => void signIn()} className="rr-btn-primary">
                Sign in with Google
              </button>
            )}
            <button type="button" onClick={() => setDemoMode(true)} className="rr-btn-secondary">
              Preview with demo data
            </button>
          </div>
        </div>
      </div>
    );
  }

  const totalIncidentCount = Math.max(1, incidents.length);
  const totalNotifCount = Math.max(1, metrics.totalNotifications);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="border-b border-[#1b283b] pb-3.5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-400 hover:text-teal-300 mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to safety app</span>
            </button>
          )}
          <p className="rr-kicker text-teal-400">Operations Console</p>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-white">
            Network monitoring &amp; registry
          </h1>
          <p className="text-xs text-slate-400 tabular-nums">
            {metrics.riders} riders · {metrics.participating} active hospitals ·{' '}
            {metrics.activeIncidents} open incidents
            {metrics.pendingStaff > 0 ? ` · ${metrics.pendingStaff} pending staff` : ''}
          </p>
        </div>

        <nav className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'users', label: `Users (${users.length})` },
              {
                id: 'hospitals',
                label:
                  metrics.pendingStaff > 0
                    ? `Hospitals (${metrics.pendingStaff})`
                    : 'Hospitals',
              },
              { id: 'incidents', label: 'Incidents & Logs' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                tab === item.id
                  ? 'bg-teal-500/20 text-teal-200 border border-teal-400/40'
                  : 'text-slate-400 border border-transparent hover:bg-[#182538] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      {!isLiveAdmin && user && (
        <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/25 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
          <span>Preview mode — showing sample records.</span>
          <button
            type="button"
            onClick={() => setDemoMode(false)}
            className="font-semibold underline text-amber-100"
          >
            Exit preview
          </button>
        </div>
      )}

      {error && <ErrorBanner message={error} />}
      {hospitalSuccess && (
        <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <span>{hospitalSuccess}</span>
          <button
            type="button"
            onClick={() => setHospitalSuccess(null)}
            className="p-1 rounded hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="rr-card overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#1b283b] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">City operations map</h2>
                <p className="text-xs text-slate-400">
                  Participating hospitals &amp; active / historical incidents
                </p>
              </div>
              <div className="flex items-center gap-3.5 text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-teal-400" />
                  Hospitals ({hospitals.length})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-red-400" />
                  Active ({metrics.activeIncidents})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-slate-400" />
                  Closed ({metrics.resolvedIncidents})
                </span>
              </div>
            </div>
            <div className="p-3 bg-[#0e1726]">
              <IncidentMap
                center={mapCenter}
                nearbyHospitals={cityMapHospitals}
                incidentPins={cityMapIncidents}
                heightClass="h-[320px]"
                defaultZoom={12}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Incident Lifecycle */}
            <div className="rr-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Incident lifecycle</h3>
                <Siren className="w-4 h-4 text-red-400" />
              </div>

              <div className="h-2.5 rounded-full overflow-hidden bg-[#0e1726] flex">
                <div
                  className="bg-red-500 h-full"
                  style={{ width: `${(metrics.byIncidentStatus.active / totalIncidentCount) * 100}%` }}
                />
                <div
                  className="bg-amber-400 h-full"
                  style={{
                    width: `${(metrics.byIncidentStatus.acknowledged / totalIncidentCount) * 100}%`,
                  }}
                />
                <div
                  className="bg-teal-400 h-full"
                  style={{
                    width: `${(metrics.byIncidentStatus.responseConfirmed / totalIncidentCount) * 100}%`,
                  }}
                />
                <div
                  className="bg-emerald-500 h-full"
                  style={{
                    width: `${(metrics.byIncidentStatus.resolved / totalIncidentCount) * 100}%`,
                  }}
                />
                <div
                  className="bg-amber-200/70 h-full"
                  style={{
                    width: `${(metrics.byIncidentStatus.falseAlarm / totalIncidentCount) * 100}%`,
                  }}
                />
              </div>

              <div className="space-y-2 text-xs tabular-nums">
                {[
                  { label: 'Confirmed emergency', count: metrics.byIncidentStatus.active, dot: 'bg-red-500' },
                  { label: 'Hospital acknowledged', count: metrics.byIncidentStatus.acknowledged, dot: 'bg-amber-400' },
                  { label: 'Response confirmed', count: metrics.byIncidentStatus.responseConfirmed, dot: 'bg-teal-400' },
                  { label: 'Resolved', count: metrics.byIncidentStatus.resolved, dot: 'bg-emerald-500' },
                  { label: 'False alarm / cancelled', count: metrics.byIncidentStatus.falseAlarm, dot: 'bg-amber-200/70' },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-slate-300">
                      <span className={`w-2 h-2 rounded-full ${row.dot}`} />
                      {row.label}
                    </span>
                    <span className="font-mono font-medium text-white">{row.count}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Notification Delivery */}
            <div className="rr-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Notification delivery</h3>
                <Activity className="w-4 h-4 text-teal-400" />
              </div>

              <div className="space-y-3 text-xs tabular-nums">
                {[
                  {
                    label: 'Delivered in-app / ack',
                    count: metrics.deliveredInApp,
                    pct: (metrics.deliveredInApp / totalNotifCount) * 100,
                    bar: 'bg-emerald-400',
                  },
                  {
                    label: 'Queued FCM / SMS pending',
                    count: metrics.queuedPending,
                    pct: (metrics.queuedPending / totalNotifCount) * 100,
                    bar: 'bg-amber-400',
                  },
                  {
                    label: 'Failed deliveries',
                    count: metrics.failedNotifs,
                    pct: (metrics.failedNotifs / totalNotifCount) * 100,
                    bar: 'bg-red-500',
                  },
                ].map((row) => (
                  <div key={row.label} className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300">{row.label}</span>
                      <span className="font-mono font-medium text-white">{row.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#0e1726] overflow-hidden">
                      <div className={`h-full rounded-full ${row.bar}`} style={{ width: `${row.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Hospital Availability */}
            <div className="rr-card p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Hospital network</h3>
                <Building2 className="w-4 h-4 text-teal-400" />
              </div>

              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-semibold text-white tabular-nums">
                  {metrics.participating}
                </span>
                <span className="text-xs text-slate-400">of {hospitals.length} active facilities</span>
              </div>

              <div className="divide-y divide-[#1b283b] text-xs">
                {(['Level 1', 'Level 2', 'Level 3', 'Emergency Clinic'] as TraumaLevel[]).map(
                  (level) => {
                    const count = hospitals.filter(
                      (h) => h.status === 'active' && h.traumaLevel === level
                    ).length;
                    return (
                      <div key={level} className="py-2 flex items-center justify-between">
                        <span className="text-slate-300">{level}</span>
                        <span className="font-mono font-medium text-white tabular-nums">{count}</span>
                      </div>
                    );
                  }
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: USERS */}
      {tab === 'users' && (
        <div className="rr-card overflow-hidden">
          <div className="p-4 border-b border-[#1b283b] flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white">
              Registered users ({filteredUsers.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user, vehicle..."
                  className="rr-input !pl-9 !py-1.5 !text-xs w-48"
                />
              </div>
              <select
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value as 'all' | UserRole)}
                className="rr-input !py-1.5 !text-xs w-auto"
              >
                <option value="all">All roles</option>
                <option value="rider">Rider</option>
                <option value="family">Family</option>
                <option value="hospital">Hospital</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="p-4">
              <LoadingRows count={3} />
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Users className="w-4 h-4" />}
                title="No users found"
                description="Try clearing the search or role filter."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#0e1726] border-b border-[#1b283b]">
                  <tr className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Vehicle &amp; blood</th>
                    <th className="px-4 py-3">Device ID</th>
                    <th className="px-4 py-3">Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1b283b] text-xs">
                  {filteredUsers.map((u) => (
                    <tr key={u.uid} className="hover:bg-[#182538]/50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white">{u.displayName}</p>
                        <p className="text-slate-400">{u.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-200">{u.vehicle?.makeModel || 'Unregistered'}</p>
                        <p className="text-slate-400 font-mono">
                          {u.vehicle?.registrationNumber || '—'} · {u.bloodGroup || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {u.deviceId || 'None'}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={u.role}
                          onChange={(e) =>
                            void handleUserRoleChange(u.uid, e.target.value as UserRole)
                          }
                          className="rr-input !py-1.5 !px-2.5 !text-xs w-auto"
                        >
                          <option value="rider">Rider</option>
                          <option value="family">Family</option>
                          <option value="hospital">Hospital</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB: HOSPITALS & STAFF */}
      {tab === 'hospitals' && (
        <div className="space-y-4">
          {staffRequests.length > 0 && (
            <div className="rr-card overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#1b283b]">
                <h2 className="text-sm font-semibold text-white">Staff verification queue</h2>
              </div>
              <div className="divide-y divide-[#1b283b]">
                {staffRequests.map((s) => (
                  <div
                    key={s.uid}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {s.staffName}{' '}
                        <span className="font-normal text-xs text-slate-400">· {s.department}</span>
                      </p>
                      <p className="text-xs text-slate-400">
                        {s.hospitalName} · {s.email}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <SemanticStatusTag
                        compact
                        label={s.status}
                        tone={
                          s.status === 'active'
                            ? 'success'
                            : s.status === 'pending'
                            ? 'warning'
                            : 'neutral'
                        }
                      />
                      {s.status !== 'active' && (
                        <button
                          type="button"
                          onClick={() => void handleStaffDecision(s.uid, 'active')}
                          className="rr-btn-primary !py-1 !px-2.5 !text-xs"
                        >
                          Approve
                        </button>
                      )}
                      {s.status !== 'revoked' && (
                        <button
                          type="button"
                          onClick={() => void handleStaffDecision(s.uid, 'revoked')}
                          className="rr-btn-secondary !py-1 !px-2.5 !text-xs"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rr-card overflow-hidden">
            <div className="p-4 border-b border-[#1b283b] flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-white">
                Participating hospitals ({filteredHospitals.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={hospitalSearch}
                    onChange={(e) => setHospitalSearch(e.target.value)}
                    placeholder="Filter hospitals..."
                    className="rr-input !pl-9 !py-1.5 !text-xs w-44"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddHospitalForm((v) => !v)}
                  className="rr-btn-primary !py-1.5 !px-3 !text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showAddHospitalForm ? 'Close' : 'Register'}</span>
                </button>
              </div>
            </div>

            {showAddHospitalForm && (
              <form
                onSubmit={(e) => void handleCreateHospital(e)}
                className="p-4 bg-[#0e1726] border-b border-[#1b283b] space-y-3"
              >
                {hospitalErrors.form && <ErrorBanner message={hospitalErrors.form} />}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="lg:col-span-2">
                    <label className="rr-label">Hospital name *</label>
                    <input
                      type="text"
                      value={hospitalForm.name}
                      onChange={(e) => setHospitalForm({ ...hospitalForm, name: e.target.value })}
                      className="rr-input !py-2 !text-xs"
                    />
                  </div>
                  <div>
                    <label className="rr-label">Facility code *</label>
                    <input
                      type="text"
                      value={hospitalForm.code}
                      onChange={(e) => setHospitalForm({ ...hospitalForm, code: e.target.value })}
                      placeholder="BLR-MTEC-01"
                      className="rr-input !py-2 !text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="rr-label">Trauma level</label>
                    <select
                      value={hospitalForm.traumaLevel}
                      onChange={(e) =>
                        setHospitalForm({
                          ...hospitalForm,
                          traumaLevel: e.target.value as TraumaLevel,
                        })
                      }
                      className="rr-input !py-2 !text-xs"
                    >
                      <option value="Level 1">Level 1</option>
                      <option value="Level 2">Level 2</option>
                      <option value="Level 3">Level 3</option>
                      <option value="Emergency Clinic">Emergency Clinic</option>
                    </select>
                  </div>
                  <div className="lg:col-span-2">
                    <label className="rr-label">Address *</label>
                    <input
                      type="text"
                      value={hospitalForm.address}
                      onChange={(e) =>
                        setHospitalForm({ ...hospitalForm, address: e.target.value })
                      }
                      className="rr-input !py-2 !text-xs"
                    />
                  </div>
                  <div>
                    <label className="rr-label">Main phone *</label>
                    <input
                      type="tel"
                      value={hospitalForm.phone}
                      onChange={(e) => setHospitalForm({ ...hospitalForm, phone: e.target.value })}
                      className="rr-input !py-2 !text-xs"
                    />
                  </div>
                  <div>
                    <label className="rr-label">Emergency desk phone *</label>
                    <input
                      type="tel"
                      value={hospitalForm.emergencyDeskPhone}
                      onChange={(e) =>
                        setHospitalForm({ ...hospitalForm, emergencyDeskPhone: e.target.value })
                      }
                      className="rr-input !py-2 !text-xs"
                    />
                  </div>
                  <div>
                    <label className="rr-label">Latitude *</label>
                    <input
                      type="number"
                      step="any"
                      value={hospitalForm.lat}
                      onChange={(e) => setHospitalForm({ ...hospitalForm, lat: e.target.value })}
                      placeholder="12.9716"
                      className="rr-input !py-2 !text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="rr-label">Longitude *</label>
                    <input
                      type="number"
                      step="any"
                      value={hospitalForm.lng}
                      onChange={(e) => setHospitalForm({ ...hospitalForm, lng: e.target.value })}
                      placeholder="77.5946"
                      className="rr-input !py-2 !text-xs font-mono"
                    />
                  </div>
                </div>
                <button type="submit" disabled={creatingHospital} className="rr-btn-primary !text-xs">
                  {creatingHospital ? 'Registering...' : 'Save hospital'}
                </button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#0e1726] border-b border-[#1b283b]">
                  <tr className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-3">Facility</th>
                    <th className="px-4 py-3">Level</th>
                    <th className="px-4 py-3">Desk phone</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1b283b] text-xs">
                  {filteredHospitals.map((h) => (
                    <tr key={h.id} className="hover:bg-[#182538]/50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white">{h.name}</p>
                        <p className="font-mono text-slate-400">{h.code}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-300">{h.traumaLevel}</td>
                      <td className="px-4 py-3 font-mono text-slate-300 tabular-nums">
                        {h.emergencyDeskPhone || h.phone}
                      </td>
                      <td className="px-4 py-3">
                        <SemanticStatusTag
                          compact
                          label={h.status.replace(/_/g, ' ')}
                          tone={h.status === 'active' ? 'success' : 'warning'}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleToggleHospitalStatus(h)}
                          className="rr-btn-secondary !py-1 !px-2.5 !text-xs"
                        >
                          {h.status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: INCIDENTS & AUDIT LOG */}
      {tab === 'incidents' && (
        <div className="space-y-4">
          <div className="rr-card overflow-hidden">
            <div className="p-4 border-b border-[#1b283b] flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-white">
                Incident monitoring ({filteredIncidents.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={incidentSearch}
                    onChange={(e) => setIncidentSearch(e.target.value)}
                    placeholder="Search rider, ID..."
                    className="rr-input !pl-9 !py-1.5 !text-xs w-44"
                  />
                </div>
                <select
                  value={incidentStatusFilter}
                  onChange={(e) =>
                    setIncidentStatusFilter(e.target.value as 'all' | 'active' | 'resolved')
                  }
                  className="rr-input !py-1.5 !text-xs w-auto"
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active / open</option>
                  <option value="resolved">Closed / cancelled</option>
                </select>
              </div>
            </div>

            {filteredIncidents.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<Siren className="w-4 h-4" />}
                  title="No incidents found"
                  description="Adjust filters or wait for new emergency alerts."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#0e1726] border-b border-[#1b283b]">
                    <tr className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-3">Rider &amp; source</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Coordinates</th>
                      <th className="px-4 py-3">Hospital</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1b283b] text-xs">
                    {filteredIncidents.map((inc) => (
                      <tr key={inc.id} className="hover:bg-[#182538]/50">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-white">
                            {inc.riderName}
                            {inc.isDemoRecord && (
                              <span className="ml-2 text-[10px] font-semibold uppercase text-amber-300">
                                Demo
                              </span>
                            )}
                          </p>
                          <p className="text-slate-400 capitalize">
                            {inc.triggerSource.replace(/_/g, ' ')}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <IncidentStatusTag status={inc.status} />
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-300 tabular-nums">
                          {inc.lat.toFixed(4)}, {inc.lng.toFixed(4)}
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {inc.acknowledgedByHospitalName || 'Unassigned'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <a
                              href={getGoogleMapsDirectionsUrl(inc.lat, inc.lng)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rr-btn-secondary !py-1 !px-2.5 !text-xs"
                            >
                              <span>Map</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            {inc.status !== 'resolved' && inc.status !== 'false_alarm' && (
                              <button
                                type="button"
                                onClick={() => void handleResolveIncident(inc.id)}
                                className="rr-btn-primary !py-1 !px-2.5 !text-xs"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Resolve</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Audit Ledger */}
          <div className="rr-card overflow-hidden">
            <div className="px-4 py-3.5 border-b border-[#1b283b]">
              <h2 className="text-sm font-semibold text-white">
                Notification audit ledger ({notifications.length})
              </h2>
            </div>
            {notifications.length === 0 ? (
              <div className="p-4 text-xs text-slate-400">No notifications recorded yet.</div>
            ) : (
              <div className="divide-y divide-[#1b283b]">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
                      n.isCancellation ? 'bg-amber-500/8' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium truncate ${
                          n.isCancellation ? 'text-amber-200' : 'text-white'
                        }`}
                      >
                        {n.title}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {n.recipientLabel} · {n.channel.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <SemanticStatusTag
                      compact
                      label={
                        n.isCancellation
                          ? 'False Alarm'
                          : n.deliveryStatus === 'delivered_in_app' ||
                            n.deliveryStatus === 'acknowledged'
                          ? 'Delivered'
                          : n.deliveryStatus === 'failed'
                          ? 'Failed'
                          : 'Pending'
                      }
                      tone={
                        n.isCancellation
                          ? 'warning'
                          : n.deliveryStatus === 'delivered_in_app' ||
                            n.deliveryStatus === 'acknowledged'
                          ? 'success'
                          : n.deliveryStatus === 'failed'
                          ? 'critical'
                          : 'warning'
                      }
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
