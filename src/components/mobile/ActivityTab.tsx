import React, { useMemo, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  History,
} from 'lucide-react';
import { useRideSafety } from '../../context/RideSafetyContext';
import { getGoogleMapsDirectionsUrl } from '../../services/locationService';
import type { Incident } from '../../types/models';
import { EmptyState } from '../common/StateViews';
import { IncidentStatusTag, SemanticStatusTag } from '../common/StatusBadge';

type ActivityFilter = 'all' | 'emergencies' | 'alerts';

function formatTime(ts: unknown): string {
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

function getIncidentTitle(inc: Incident): string {
  if (inc.workflowStatus === 'CANCELLED_FALSE_ALARM') return 'Cancelled — False Alarm';
  if (inc.workflowStatus === 'RIDER_CANCELLED_PENDING') return 'Cancelled before sending';
  if (inc.workflowStatus === 'MOTION_REVALIDATED_CANCELLED') return 'Filtered bump';
  if (inc.status === 'false_alarm') return 'False Alarm';
  if (inc.status === 'resolved') return 'Resolved Emergency';
  if (inc.status === 'response_confirmed') return 'Help Dispatched';
  if (inc.status === 'hospital_acknowledged') return 'Hospital Acknowledged';
  return inc.triggerSource === 'manual_sos' ? 'Emergency SOS' : 'Fall Detected';
}

function getDeliveryLabel(status: string, isCancellation?: boolean): string {
  if (isCancellation) return 'False Alarm';
  if (status === 'delivered_in_app' || status === 'acknowledged') return 'Delivered';
  if (status === 'failed') return 'Failed';
  return 'Pending';
}

export function ActivityTab() {
  const { incidents, notifications, setOpenFalseAlarmModalFor } = useRideSafety();
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filteredIncidents = useMemo(() => {
    if (filter === 'alerts') return [];
    return incidents.filter((inc) => {
      if (filter === 'emergencies') {
        return ['active', 'hospital_acknowledged', 'response_confirmed', 'resolved'].includes(
          inc.status
        );
      }
      return true;
    });
  }, [incidents, filter]);

  const showNotifications = filter === 'all' || filter === 'alerts';

  return (
    <div className="px-4 pt-5 pb-6 space-y-4">
      <h1 className="font-display text-xl font-bold text-white">Activity</h1>

      <div className="flex items-center gap-2">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'emergencies', label: 'Emergencies' },
            { id: 'alerts', label: `Alerts (${notifications.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
              filter === item.id
                ? 'bg-teal-500/20 border-teal-400/40 text-teal-200'
                : 'bg-[#0e1726] border-[#1b283b] text-slate-400 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Incident List */}
      {filter !== 'alerts' && (
        <div className="space-y-2.5">
          {filteredIncidents.length === 0 ? (
            <EmptyState
              icon={<History className="w-5 h-5" />}
              title="No activity yet"
              description="Your emergency alerts and cancellations will appear here."
            />
          ) : (
            filteredIncidents.map((inc) => {
              const isExpanded = expandedId === inc.id;
              const isActive = ['active', 'hospital_acknowledged', 'response_confirmed'].includes(
                inc.status
              );

              return (
                <div
                  key={inc.id}
                  className={`rounded-2xl border overflow-hidden transition-colors ${
                    inc.status === 'false_alarm'
                      ? 'bg-[#0e1726] border-amber-400/25'
                      : isActive
                      ? 'bg-[#1a131b] border-red-400/35'
                      : 'bg-[#131d2d] border-[#233249]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : inc.id)}
                    className="w-full p-4 text-left space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <IncidentStatusTag status={inc.status} />
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                    <p className="text-sm font-semibold text-white">{getIncidentTitle(inc)}</p>
                    <p className="text-xs text-slate-400 tabular-nums">
                      {formatTime(inc.createdAt)}
                      {inc.acknowledgedByHospitalName
                        ? ` · ${inc.acknowledgedByHospitalName}`
                        : ''}
                    </p>
                  </button>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-3 border-t border-white/10 space-y-3">
                      {inc.notes && (
                        <p className="text-xs text-slate-300 leading-relaxed">{inc.notes}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={getGoogleMapsDirectionsUrl(inc.lat, inc.lng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rr-btn-secondary !py-2 !px-3 !text-xs"
                        >
                          <span>Open in Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        {isActive && (
                          <button
                            type="button"
                            onClick={() => setOpenFalseAlarmModalFor(inc)}
                            className="py-2 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-xs font-semibold"
                          >
                            Mark False Alarm
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Alerts List */}
      {showNotifications && (
        <div className="space-y-2.5 pt-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-teal-400" />
            <h2 className="text-sm font-semibold text-white">Sent Alerts</h2>
          </div>

          {notifications.length === 0 ? (
            <EmptyState
              icon={<Bell className="w-4 h-4" />}
              title="No alerts sent"
              description="Notifications sent to your contacts and hospitals appear here."
            />
          ) : (
            <div className="space-y-2">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-3.5 rounded-xl border space-y-1 ${
                    n.isCancellation
                      ? 'bg-amber-500/10 border-amber-400/30'
                      : 'bg-[#0e1726] border-[#1b283b]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-white leading-snug">{n.title}</p>
                    <SemanticStatusTag
                      compact
                      label={getDeliveryLabel(n.deliveryStatus, n.isCancellation)}
                      tone={
                        n.isCancellation
                          ? 'warning'
                          : n.deliveryStatus === 'delivered_in_app' ||
                            n.deliveryStatus === 'acknowledged'
                          ? 'success'
                          : 'info'
                      }
                    />
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{n.body}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {n.recipientLabel} · {formatTime(n.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
