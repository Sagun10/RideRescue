import React from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  GitBranch,
  Send,
  ShieldAlert,
  Siren,
  Truck,
  XCircle,
} from 'lucide-react';
import type {
  HospitalAlertStatus,
  HospitalNotificationState,
  IncidentStatus,
} from '../../types/models';

export type SemanticTone = 'critical' | 'warning' | 'info' | 'success' | 'neutral' | 'teal';

const TONE_CLASSES: Record<SemanticTone, { wrap: string; dot: string }> = {
  critical: {
    wrap: 'text-red-300 bg-red-500/15 border-red-400/30',
    dot: 'bg-red-400',
  },
  warning: {
    wrap: 'text-amber-200 bg-amber-500/15 border-amber-400/30',
    dot: 'bg-amber-400',
  },
  info: {
    wrap: 'text-sky-200 bg-sky-500/15 border-sky-400/30',
    dot: 'bg-sky-400',
  },
  teal: {
    wrap: 'text-teal-200 bg-teal-500/15 border-teal-400/30',
    dot: 'bg-teal-400',
  },
  success: {
    wrap: 'text-emerald-200 bg-emerald-500/15 border-emerald-400/30',
    dot: 'bg-emerald-400',
  },
  neutral: {
    wrap: 'text-slate-300 bg-slate-500/15 border-slate-400/25',
    dot: 'bg-slate-400',
  },
};

export function SemanticStatusTag({
  label,
  tone,
  icon,
  compact = false,
}: {
  label: string;
  tone: SemanticTone;
  icon?: React.ReactNode;
  compact?: boolean;
}) {
  const styles = TONE_CLASSES[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-medium whitespace-nowrap shrink-0 ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${styles.wrap}`}
    >
      {icon ?? (
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${styles.dot}`} aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}

export function IncidentStatusTag({ status }: { status: IncidentStatus }) {
  switch (status) {
    case 'active':
      return (
        <SemanticStatusTag
          label="Emergency"
          tone="critical"
          icon={<Siren className="w-3.5 h-3.5 shrink-0" />}
        />
      );
    case 'hospital_acknowledged':
      return (
        <SemanticStatusTag
          label="Acknowledged"
          tone="warning"
          icon={<Clock className="w-3.5 h-3.5 shrink-0" />}
        />
      );
    case 'response_confirmed':
      return (
        <SemanticStatusTag
          label="Help En Route"
          tone="teal"
          icon={<Truck className="w-3.5 h-3.5 shrink-0" />}
        />
      );
    case 'resolved':
      return (
        <SemanticStatusTag
          label="Resolved"
          tone="success"
          icon={<CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
        />
      );
    case 'false_alarm':
      return (
        <SemanticStatusTag
          label="False Alarm"
          tone="warning"
          icon={<XCircle className="w-3.5 h-3.5 shrink-0" />}
        />
      );
  }
}

export function HospitalAlertStatusTag({ status }: { status: HospitalAlertStatus }) {
  switch (status) {
    case 'received':
      return (
        <SemanticStatusTag
          label="Awaiting response"
          tone="critical"
          icon={<AlertOctagon className="w-3.5 h-3.5 shrink-0" />}
        />
      );
    case 'acknowledged':
      return (
        <SemanticStatusTag
          label="Acknowledged"
          tone="warning"
          icon={<Clock className="w-3.5 h-3.5 shrink-0" />}
        />
      );
    case 'response_confirmed':
      return (
        <SemanticStatusTag
          label="Dispatched"
          tone="teal"
          icon={<Truck className="w-3.5 h-3.5 shrink-0" />}
        />
      );
    case 'resolved':
      return (
        <SemanticStatusTag
          label="Resolved"
          tone="success"
          icon={<CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
        />
      );
    case 'declined':
      return (
        <SemanticStatusTag
          label="Declined"
          tone="neutral"
          icon={<ShieldAlert className="w-3.5 h-3.5 shrink-0" />}
        />
      );
  }
}

export function HospitalNotificationStateTag({ state }: { state: HospitalNotificationState }) {
  switch (state) {
    case 'PENDING':
      return <SemanticStatusTag compact label="Pending" tone="neutral" icon={<Clock className="w-3 h-3" />} />;
    case 'SENT':
      return <SemanticStatusTag compact label="Sent" tone="critical" icon={<Send className="w-3 h-3" />} />;
    case 'DELIVERED':
      return <SemanticStatusTag compact label="Delivered" tone="info" icon={<CheckCircle2 className="w-3 h-3" />} />;
    case 'ACKNOWLEDGED':
      return <SemanticStatusTag compact label="Acknowledged" tone="warning" icon={<Clock className="w-3 h-3" />} />;
    case 'DECLINED':
      return <SemanticStatusTag compact label="Declined" tone="neutral" icon={<ShieldAlert className="w-3 h-3" />} />;
    case 'REROUTED':
      return <SemanticStatusTag compact label="Rerouted" tone="teal" icon={<GitBranch className="w-3 h-3" />} />;
    case 'CANCELLED_FALSE_ALARM':
      return (
        <SemanticStatusTag
          compact
          label="False Alarm"
          tone="warning"
          icon={<XCircle className="w-3 h-3" />}
        />
      );
  }
}
