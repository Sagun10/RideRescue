import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitBranch,
  LogIn,
  Navigation,
  Search,
  Siren,
  Stethoscope,
  Truck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRideSafety } from '../../context/RideSafetyContext';
import {
  FALSE_ALARM_CANCELLATION_MESSAGE,
  mapAlertToNotificationState,
} from '../../services/accidentVerificationService';
import { submitHospitalStaffAccessRequest } from '../../services/firestoreDataService';
import { getGoogleMapsDirectionsUrl } from '../../services/locationService';
import type { HospitalAlert, HospitalAlertStatus, HospitalNotificationState } from '../../types/models';
import { IncidentMap } from '../common/IncidentMap';
import { EmptyState, ErrorBanner } from '../common/StateViews';
import { HospitalNotificationStateTag } from '../common/StatusBadge';

function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime())
      ? ts
      : d.toLocaleString([], {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
  }
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    return (ts as { toDate: () => Date }).toDate().toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Recorded';
}

const TIMELINE_STEPS: { id: HospitalAlertStatus; label: string }[] = [
  { id: 'received', label: 'Sent' },
  { id: 'acknowledged', label: 'Ack' },
  { id: 'response_confirmed', label: 'Confirmed' },
  { id: 'resolved', label: 'Resolved' },
];

export function HospitalDashboard({ onBack }: { onBack?: () => void }) {
  const { user, hospitalStaff, isAdmin, isDemoMode, setDemoMode, signIn, refreshProfile } =
    useAuth();
  const {
    hospitals,
    hospitalAlerts: alerts,
    updateAlertState,
    declineAndRerouteAlert,
  } = useRideSafety();

  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    'active_queue' | 'sent' | 'acknowledged' | 'cancelled' | 'history'
  >('active_queue');
  const [searchQuery, setSearchQuery] = useState('');
  const [responderNote, setResponderNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [rerouteFeedback, setRerouteFeedback] = useState<string | null>(null);

  // Staff Login / Access Request Form
  const [staffLoginForm, setStaffLoginForm] = useState({
    hospitalId: hospitals[0]?.id || '',
    staffName: user?.displayName || '',
    department: 'Emergency & Trauma Triage',
  });
  const [staffSubmitting, setStaffSubmitting] = useState(false);
  const [staffMsg, setStaffMsg] = useState<string | null>(null);

  const hasLiveHospitalAccess = Boolean(
    user && (isAdmin || (hospitalStaff && hospitalStaff.status === 'active'))
  );

  // Allow demo exploration immediately when signed out or explicitly in demo mode
  const canViewDesk = hasLiveHospitalAccess || isDemoMode || !user;

  const getAlertState = (alert: HospitalAlert): HospitalNotificationState =>
    mapAlertToNotificationState(alert);

  const counts = useMemo(() => {
    let awaiting = 0;
    let ack = 0;
    let cancelled = 0;
    let rerouted = 0;
    let closed = 0;

    for (const a of alerts) {
      const state = getAlertState(a);
      if (state === 'CANCELLED_FALSE_ALARM') {
        cancelled += 1;
      } else if (state === 'REROUTED') {
        rerouted += 1;
        awaiting += 1;
      } else if (a.status === 'received' && state !== 'DECLINED') {
        awaiting += 1;
      } else if (a.status === 'acknowledged' || a.status === 'response_confirmed') {
        ack += 1;
      } else {
        closed += 1;
      }
    }
    return { awaiting, ack, cancelled, rerouted, closed };
  }, [alerts]);

  const filteredAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return alerts
      .filter((alert) => {
        const state = getAlertState(alert);
        if (statusFilter === 'active_queue') {
          if (state === 'CANCELLED_FALSE_ALARM') return false;
          if (!['received', 'acknowledged', 'response_confirmed'].includes(alert.status)) {
            return false;
          }
        } else if (statusFilter === 'sent') {
          if (state !== 'SENT' && state !== 'REROUTED') return false;
        } else if (statusFilter === 'acknowledged') {
          if (
            state !== 'ACKNOWLEDGED' &&
            alert.status !== 'acknowledged' &&
            alert.status !== 'response_confirmed'
          ) {
            return false;
          }
        } else if (statusFilter === 'cancelled') {
          if (state !== 'CANCELLED_FALSE_ALARM') return false;
        } else if (statusFilter === 'history') {
          if (
            !['resolved', 'declined'].includes(alert.status) &&
            state !== 'CANCELLED_FALSE_ALARM'
          ) {
            return false;
          }
        }

        if (!q) return true;
        return (
          alert.riderName.toLowerCase().includes(q) ||
          alert.hospitalName.toLowerCase().includes(q) ||
          (alert.vehicleSummary || '').toLowerCase().includes(q) ||
          alert.incidentId.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rank = (alert: HospitalAlert) => {
          const st = getAlertState(alert);
          if (st === 'CANCELLED_FALSE_ALARM') return 4;
          if (st === 'REROUTED' || st === 'SENT') return 0;
          if (alert.status === 'acknowledged') return 1;
          if (alert.status === 'response_confirmed') return 2;
          return 3;
        };
        return rank(a) - rank(b);
      });
  }, [alerts, statusFilter, searchQuery]);

  const selectedAlert = useMemo(() => {
    return (
      filteredAlerts.find((a) => a.id === selectedAlertId) ||
      alerts.find((a) => a.id === selectedAlertId) ||
      filteredAlerts[0] ||
      alerts[0] ||
      null
    );
  }, [alerts, filteredAlerts, selectedAlertId]);

  const selectedAlertState = selectedAlert ? getAlertState(selectedAlert) : null;
  const isSelectedCancelled = selectedAlertState === 'CANCELLED_FALSE_ALARM';

  const selectedAlertHospital = useMemo(() => {
    if (!selectedAlert) return null;
    return hospitals.find((h) => h.id === selectedAlert.hospitalId) || null;
  }, [selectedAlert, hospitals]);

  const handleStaffPortalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffMsg(null);
    if (!user) {
      await signIn();
      return;
    }
    const targetHospital =
      hospitals.find((h) => h.id === staffLoginForm.hospitalId) || hospitals[0];
    if (!targetHospital) {
      setStaffMsg('Select a participating hospital first (or ask an Admin to register one).');
      return;
    }
    if (staffLoginForm.staffName.trim().length < 2) {
      setStaffMsg('Enter your staff full name (minimum 2 characters).');
      return;
    }

    setStaffSubmitting(true);
    try {
      const created = await submitHospitalStaffAccessRequest({
        uid: user.uid,
        hospitalId: targetHospital.id,
        hospitalName: targetHospital.name,
        staffName: staffLoginForm.staffName,
        email: user.email || '',
        department: staffLoginForm.department,
        activateImmediatelyAsAdmin: isAdmin,
      });
      await refreshProfile();
      setStaffMsg(
        created.status === 'active'
          ? `Verified hospital session active for ${targetHospital.name}.`
          : `Access request submitted for ${targetHospital.name}. An Admin must approve your staff record.`
      );
    } catch (err) {
      setStaffMsg(err instanceof Error ? err.message : 'Unable to submit staff verification.');
    } finally {
      setStaffSubmitting(false);
    }
  };

  const handleTransition = async (alert: HospitalAlert, nextStatus: HospitalAlertStatus) => {
    setUpdatingId(alert.id);
    setError(null);
    setRerouteFeedback(null);
    try {
      await updateAlertState(alert, nextStatus, responderNote || undefined);
      setResponderNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update alert status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeclineAndReroute = async (alert: HospitalAlert) => {
    setUpdatingId(alert.id);
    setError(null);
    setRerouteFeedback(null);
    try {
      const res = await declineAndRerouteAlert(
        alert,
        responderNote || 'Hospital diverted — rerouting to backup participating facility.'
      );
      setResponderNote('');
      setRerouteFeedback(
        res.reroutedHospitalName
          ? `Alert declined and rerouted to ${res.reroutedHospitalName}.`
          : 'Alert declined. No additional eligible participating hospital available.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to decline and reroute alert.');
    } finally {
      setUpdatingId(null);
    }
  };

  // Staff verification gate when signed in as a non-staff user outside demo mode
  if (!canViewDesk) {
    return (
      <div className="max-w-xl mx-auto py-4 space-y-4">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to safety app</span>
          </button>
        )}

        <div className="rr-card p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-teal-500/15 border border-teal-400/30 text-teal-300 flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <p className="rr-kicker text-teal-400">Hospital Triage Access</p>
              <h2 className="mt-1 font-display text-xl font-semibold text-white">
                Hospital coordination desk
              </h2>
              <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                Verified triage staff receive real-time crash coordinates, rider blood group,
                cancellation notices, and driving routes.
              </p>
            </div>
          </div>

          {hospitalStaff && hospitalStaff.status === 'pending' && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200">
              <span className="font-semibold">Pending verification:</span> Your request for{' '}
              <strong>{hospitalStaff.hospitalName}</strong> ({hospitalStaff.department}) is awaiting
              Admin approval.
            </div>
          )}

          {staffMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-teal-500/10 border border-teal-400/30 text-xs text-teal-100">
              {staffMsg}
            </div>
          )}

          <form onSubmit={(e) => void handleStaffPortalSubmit(e)} className="space-y-4">
            <div>
              <label className="rr-label">Participating hospital</label>
              <select
                value={staffLoginForm.hospitalId || hospitals[0]?.id || ''}
                onChange={(e) =>
                  setStaffLoginForm({ ...staffLoginForm, hospitalId: e.target.value })
                }
                className="rr-input"
              >
                {hospitals.length === 0 ? (
                  <option value="">No registered hospitals yet</option>
                ) : (
                  hospitals.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.traumaLevel})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="rr-label">Staff full name</label>
                <input
                  type="text"
                  value={staffLoginForm.staffName}
                  onChange={(e) =>
                    setStaffLoginForm({ ...staffLoginForm, staffName: e.target.value })
                  }
                  placeholder="Dr. / Coordinator Name"
                  className="rr-input"
                />
              </div>
              <div>
                <label className="rr-label">Department</label>
                <input
                  type="text"
                  value={staffLoginForm.department}
                  onChange={(e) =>
                    setStaffLoginForm({ ...staffLoginForm, department: e.target.value })
                  }
                  className="rr-input"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {!user ? (
                <button type="button" onClick={() => void signIn()} className="rr-btn-primary">
                  <LogIn className="w-4 h-4" />
                  <span>Sign in with Google</span>
                </button>
              ) : (
                <button type="submit" disabled={staffSubmitting} className="rr-btn-primary">
                  {staffSubmitting ? 'Submitting...' : 'Request staff verification'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="rr-btn-secondary"
              >
                Preview with demo alerts
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const currentStageIndex = selectedAlert
    ? selectedAlert.status === 'declined' || isSelectedCancelled
      ? -1
      : TIMELINE_STEPS.findIndex((s) => s.id === selectedAlert.status)
    : -1;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Return & Portal Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#1b283b] pb-4">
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
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-white">
            {hospitalStaff?.hospitalName ||
              (isAdmin ? 'All Participating Hospitals' : 'Hospital Desk')}
          </h1>
          <p className="text-xs text-slate-400">
            Incoming emergency alerts and rider responses
          </p>
        </div>

        <div className="grid grid-cols-4 gap-3 sm:gap-5 text-xs">
          <div>
            <p className="text-red-300 font-medium inline-flex items-center gap-1">
              <Siren className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Sent</span>
            </p>
            <p className="mt-0.5 font-mono text-xl font-semibold text-white tabular-nums">
              {counts.awaiting}
            </p>
          </div>
          <div>
            <p className="text-amber-200 font-medium inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Ack</span>
            </p>
            <p className="mt-0.5 font-mono text-xl font-semibold text-white tabular-nums">
              {counts.ack}
            </p>
          </div>
          <div>
            <p className="text-amber-300 font-medium inline-flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">False</span>
            </p>
            <p className="mt-0.5 font-mono text-xl font-semibold text-amber-200 tabular-nums">
              {counts.cancelled}
            </p>
          </div>
          <div>
            <p className="text-emerald-300 font-medium inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Closed</span>
            </p>
            <p className="mt-0.5 font-mono text-xl font-semibold text-white tabular-nums">
              {counts.closed}
            </p>
          </div>
        </div>
      </div>

      {!hasLiveHospitalAccess && user && (
        <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/25 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
          <span>Preview mode — sign in as verified staff for live alerts.</span>
          <button
            type="button"
            onClick={() => setDemoMode(false)}
            className="font-semibold underline text-amber-100"
          >
            Staff login
          </button>
        </div>
      )}

      {error && <ErrorBanner message={error} />}
      {rerouteFeedback && (
        <div className="px-3.5 py-2.5 rounded-xl bg-teal-500/15 border border-teal-400/30 text-xs text-teal-100 flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-teal-300 shrink-0" />
          <span>{rerouteFeedback}</span>
        </div>
      )}

      {/* Split Workspace: Queue + Dossier */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Alert Queue */}
        <div className="lg:col-span-5 rr-card overflow-hidden">
          <div className="p-3.5 border-b border-[#1b283b] space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search rider, hospital, incident ID..."
                className="rr-input !pl-9 !py-2 !text-xs"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'active_queue', label: 'Active' },
                  { id: 'sent', label: `Sent (${counts.awaiting})` },
                  { id: 'acknowledged', label: 'Ack' },
                  { id: 'cancelled', label: `False Alarm (${counts.cancelled})` },
                  { id: 'history', label: 'All History' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-teal-500/20 text-teal-200 border border-teal-400/40'
                      : 'text-slate-400 border border-transparent hover:bg-[#182538] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredAlerts.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Building2 className="w-4 h-4" />}
                title="Queue clear"
                description="No alerts match this filter right now."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#1b283b] max-h-[540px] overflow-y-auto">
              {filteredAlerts.map((alert) => {
                const state = getAlertState(alert);
                const isSelected = selectedAlert?.id === alert.id;
                const isCancelled = state === 'CANCELLED_FALSE_ALARM';
                const isUrgent = state === 'SENT' || state === 'REROUTED';

                return (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => setSelectedAlertId(alert.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors border-l-2 ${
                      isSelected
                        ? isCancelled
                          ? 'bg-amber-500/10 border-l-amber-400'
                          : 'bg-[#182538] border-l-teal-400'
                        : isCancelled
                        ? 'bg-amber-950/20 border-l-amber-500/60 hover:bg-amber-950/35'
                        : isUrgent
                        ? 'bg-red-950/20 border-l-red-500 hover:bg-red-950/35'
                        : 'border-l-transparent hover:bg-[#182538]/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <HospitalNotificationStateTag state={state} />
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                        {alert.distanceKm > 0 ? `${alert.distanceKm} km` : '—'}
                      </span>
                    </div>

                    <p
                      className={`mt-2 text-sm font-semibold ${
                        isCancelled ? 'text-amber-100 line-through decoration-amber-400/60' : 'text-white'
                      }`}
                    >
                      {alert.riderName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400 truncate">
                      {alert.hospitalName}
                      {alert.riderBloodGroup ? ` · ${alert.riderBloodGroup}` : ''}
                    </p>
                    {isCancelled && (
                      <p className="mt-1.5 text-[11px] text-amber-200/90 font-medium">
                        Cancelled — Rider confirmed safe. Disregard alert.
                      </p>
                    )}
                    {state === 'REROUTED' && alert.reroutedFromHospitalId && (
                      <p className="mt-1.5 text-[11px] text-teal-300 font-medium">
                        Rerouted backup dispatch
                      </p>
                    )}
                    <p className="mt-1.5 text-[10px] text-slate-500 tabular-nums">
                      {formatTimestamp(alert.createdAt)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Alert Dossier */}
        <div className="lg:col-span-7 rr-card overflow-hidden">
          {!selectedAlert || !selectedAlertState ? (
            <div className="p-6">
              <EmptyState
                icon={<Siren className="w-5 h-5" />}
                title="Select an alert"
                description="Choose an emergency alert to inspect coordinates, blood group, and driving route."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#1b283b]">
              {/* Distinct Amber Notice Banner when CANCELLED_FALSE_ALARM */}
              {isSelectedCancelled && (
                <div className="p-4 bg-amber-500/15 border-b border-amber-400/40 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-200">
                      False Alarm · Do Not Dispatch
                    </p>
                    <p className="text-xs text-amber-100 leading-relaxed">
                      {selectedAlert.cancellationMessage || FALSE_ALARM_CANCELLATION_MESSAGE}
                    </p>
                    {selectedAlert.cancelledAtIso && (
                      <p className="text-[10px] font-mono text-amber-200/80">
                        Cancelled at {formatTimestamp(selectedAlert.cancelledAtIso)}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Dossier Header */}
              <div className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <HospitalNotificationStateTag state={selectedAlertState} />
                    </div>
                    <h2 className="mt-2 font-display text-lg sm:text-xl font-semibold text-white">
                      {selectedAlert.riderName}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400 truncate">
                      {selectedAlert.hospitalName} · Incident{' '}
                      <span className="font-mono text-slate-300">{selectedAlert.incidentId}</span>
                    </p>
                  </div>

                  <a
                    href={getGoogleMapsDirectionsUrl(selectedAlert.lat, selectedAlert.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rr-btn-secondary !py-2 !px-3 !text-xs"
                  >
                    <Navigation className="w-3.5 h-3.5 text-teal-400" />
                    <span>Directions</span>
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </a>
                </div>

                {/* Progress Timeline (hidden for declined / false alarms) */}
                {!isSelectedCancelled && selectedAlert.status !== 'declined' && (
                  <div className="grid grid-cols-4 gap-2 pt-1">
                    {TIMELINE_STEPS.map((step, idx) => {
                      const completed = currentStageIndex >= idx;
                      const active = currentStageIndex === idx;
                      return (
                        <div key={step.id} className="space-y-1.5">
                          <div
                            className={`h-1 rounded-full ${
                              active
                                ? step.id === 'received'
                                  ? 'bg-red-500'
                                  : step.id === 'acknowledged'
                                  ? 'bg-amber-400'
                                  : step.id === 'response_confirmed'
                                  ? 'bg-teal-400'
                                  : 'bg-emerald-400'
                                : completed
                                ? 'bg-teal-500/60'
                                : 'bg-[#233249]'
                            }`}
                          />
                          <p
                            className={`text-[10px] ${
                              completed ? 'font-semibold text-white' : 'text-slate-500'
                            }`}
                          >
                            {step.label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Rider / Dispatch Metadata */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#1b283b] text-xs">
                  <div>
                    <p className="text-slate-500">Blood group</p>
                    <p className="mt-0.5 font-semibold text-white">
                      {selectedAlert.riderBloodGroup || 'Not recorded'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Vehicle</p>
                    <p className="mt-0.5 font-medium text-slate-200 truncate">
                      {selectedAlert.vehicleSummary || 'Two-wheeler'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Coordinates</p>
                    <p className="mt-0.5 font-mono text-slate-200 tabular-nums">
                      {selectedAlert.lat.toFixed(4)}, {selectedAlert.lng.toFixed(4)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Trigger</p>
                    <p className="mt-0.5 font-medium text-slate-200 capitalize">
                      {selectedAlert.triggerSource.replace(/_/g, ' ')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Embedded Driving Route Map */}
              <div className="p-3 bg-[#0e1726]">
                <IncidentMap
                  center={{ lat: selectedAlert.lat, lng: selectedAlert.lng }}
                  incidentPins={[
                    {
                      id: selectedAlert.id,
                      label: `${selectedAlert.riderName} (${selectedAlertState})`,
                      lat: selectedAlert.lat,
                      lng: selectedAlert.lng,
                      subtitle: selectedAlert.vehicleSummary,
                      status: isSelectedCancelled
                        ? 'false_alarm'
                        : selectedAlert.status === 'declined'
                        ? 'false_alarm'
                        : selectedAlert.status === 'received'
                        ? 'active'
                        : selectedAlert.status,
                    },
                  ]}
                  nearbyHospitals={
                    selectedAlertHospital
                      ? [
                          {
                            placeId: selectedAlertHospital.id,
                            name: selectedAlertHospital.name,
                            address: selectedAlertHospital.address,
                            phone: selectedAlertHospital.emergencyDeskPhone,
                            lat: selectedAlertHospital.lat,
                            lng: selectedAlertHospital.lng,
                            distanceKm: selectedAlert.distanceKm,
                            source: 'registered_firestore',
                            traumaLevel: selectedAlertHospital.traumaLevel,
                            isDemoRecord: selectedAlertHospital.isDemoRecord,
                          },
                        ]
                      : []
                  }
                  selectedHospitalId={selectedAlertHospital?.id || null}
                  routeOrigin={
                    selectedAlertHospital
                      ? { lat: selectedAlertHospital.lat, lng: selectedAlertHospital.lng }
                      : null
                  }
                  routeDestination={{ lat: selectedAlert.lat, lng: selectedAlert.lng }}
                  routeLabel="Hospital to incident route"
                  heightClass="h-[250px]"
                />
              </div>

              {/* Responder Actions */}
              <div className="p-4 sm:p-5 space-y-3.5">
                {selectedAlert.responderNotes && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#0e1726] border border-[#233249] text-xs text-slate-300">
                    <span className="font-semibold text-white">Triage note:</span>{' '}
                    {selectedAlert.responderNotes}
                    {selectedAlert.reroutedToHospitalName && (
                      <span className="block mt-1 text-teal-300">
                        Rerouted to: {selectedAlert.reroutedToHospitalName}
                      </span>
                    )}
                  </div>
                )}

                {!isSelectedCancelled &&
                  selectedAlert.status !== 'resolved' &&
                  selectedAlert.status !== 'declined' && (
                    <>
                      <div>
                        <label className="rr-label">Responder / reroute note (optional)</label>
                        <input
                          type="text"
                          value={responderNote}
                          onChange={(e) => setResponderNote(e.target.value)}
                          placeholder="e.g. Trauma bay 2 ready, or ambulance unavailable..."
                          className="rr-input !py-2 !text-xs"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {selectedAlert.status === 'received' && (
                          <button
                            type="button"
                            disabled={updatingId === selectedAlert.id}
                            onClick={() => void handleTransition(selectedAlert, 'acknowledged')}
                            className="rr-btn-primary !py-2.5 !px-3.5 !text-xs"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Acknowledge</span>
                          </button>
                        )}

                        {(selectedAlert.status === 'received' ||
                          selectedAlert.status === 'acknowledged') && (
                          <button
                            type="button"
                            disabled={updatingId === selectedAlert.id}
                            onClick={() =>
                              void handleTransition(selectedAlert, 'response_confirmed')
                            }
                            className="rr-btn-secondary !py-2.5 !px-3.5 !text-xs !border-teal-400/40 !text-teal-200"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Confirm Response</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={updatingId === selectedAlert.id}
                          onClick={() => void handleTransition(selectedAlert, 'resolved')}
                          className="rr-btn-secondary !py-2.5 !px-3.5 !text-xs"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Resolve</span>
                        </button>

                        <button
                          type="button"
                          disabled={updatingId === selectedAlert.id}
                          onClick={() => void handleDeclineAndReroute(selectedAlert)}
                          className="rr-btn-secondary !py-2.5 !px-3.5 !text-xs !border-amber-400/30 !text-amber-200 hover:!bg-amber-500/15"
                        >
                          <GitBranch className="w-3.5 h-3.5" />
                          <span>Decline &amp; Reroute</span>
                        </button>
                      </div>
                    </>
                  )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
