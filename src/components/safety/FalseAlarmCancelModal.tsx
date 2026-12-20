import React, { useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { FALSE_ALARM_CANCELLATION_MESSAGE } from '../../services/accidentVerificationService';
import { useRideSafety } from '../../context/RideSafetyContext';

export function FalseAlarmCancelModal() {
  const {
    openFalseAlarmModalFor,
    setOpenFalseAlarmModalFor,
    executePostNotificationFalseAlarm,
    contacts,
    hospitalAlerts,
  } = useRideSafety();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!openFalseAlarmModalFor) return null;

  const alertedHospitals = Array.from(
    new Set(
      hospitalAlerts
        .filter((a) => a.incidentId === openFalseAlarmModalFor.id)
        .map((a) => a.hospitalName)
    )
  );

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await executePostNotificationFalseAlarm(
        openFalseAlarmModalFor,
        reason.trim() || 'Rider confirmed safe.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="false-alarm-modal-title"
      onClick={() => setOpenFalseAlarmModalFor(null)}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-[#111a28] border border-amber-400/30 p-6 text-slate-100 space-y-5 safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="false-alarm-modal-title" className="font-display text-lg font-semibold text-white">
            Mark as False Alarm
          </h2>
          <button
            type="button"
            onClick={() => setOpenFalseAlarmModalFor(null)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs text-amber-100 leading-relaxed">
          &ldquo;{FALSE_ALARM_CANCELLATION_MESSAGE}&rdquo;
        </div>

        <p className="text-xs text-slate-300">
          This notice will be sent to{' '}
          <strong className="text-white">{contacts.length} contact(s)</strong>
          {alertedHospitals.length > 0 ? (
            <>
              {' '}
              and <strong className="text-white">{alertedHospitals.length} hospital(s)</strong>
            </>
          ) : null}
          .
        </p>

        <div>
          <label className="rr-label">Note (optional)</label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Bike fell while parked"
            className="rr-input text-xs"
          />
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirm()}
            className="w-full py-3.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-[#07111a] font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{submitting ? 'Sending...' : 'I Am Safe – Send Notice'}</span>
          </button>
          <button
            type="button"
            onClick={() => setOpenFalseAlarmModalFor(null)}
            className="w-full py-2.5 text-xs font-medium text-slate-400 hover:text-white"
          >
            Keep alert active
          </button>
        </div>
      </div>
    </div>
  );
}
