import React from 'react';
import { ShieldAlert, ShieldCheck, Siren } from 'lucide-react';
import { useRideSafety } from '../../context/RideSafetyContext';

export function AccidentVerificationOverlay() {
  const {
    pendingVerification,
    cancelPendingVerification,
    confirmPendingEmergencyNow,
  } = useRideSafety();

  if (!pendingVerification) return null;

  const { remainingSec, totalSec, source } = pendingVerification;
  const isDemo = source === 'demo_simulation';
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - remainingSec / Math.max(1, totalSec));

  return (
    <div
      className="fixed inset-0 z-50 bg-[#080d14] text-white flex flex-col justify-between px-5 pt-10 pb-8 safe-bottom overflow-y-auto"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="accident-verify-title"
    >
      <div className="max-w-md mx-auto w-full flex justify-center">
        <div
          className={`px-4 py-2 rounded-full border inline-flex items-center gap-2 text-xs font-semibold ${
            isDemo
              ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
              : 'bg-red-600/20 border-red-400/40 text-red-200'
          }`}
        >
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>
            {isDemo
              ? 'Simulated Alert'
              : source === 'manual_sos'
              ? 'Emergency SOS'
              : 'Fall Detected'}
          </span>
        </div>
      </div>

      <div className="max-w-md mx-auto w-full text-center py-6">
        <div className="relative mx-auto w-48 h-48 flex items-center justify-center">
          <svg className="w-48 h-48 -rotate-90" viewBox="0 0 160 160" aria-hidden="true">
            <circle cx="80" cy="80" r={radius} fill="none" stroke="#1b283b" strokeWidth="8" />
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke={isDemo ? '#f59e0b' : '#ef4444'}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              style={{ transition: 'stroke-dashoffset 0.9s linear' }}
            />
          </svg>
          <div className="absolute flex flex-col items-center">
            <span className="font-mono text-6xl font-bold tabular-nums leading-none">
              {remainingSec}
            </span>
            <span className="mt-1 text-xs text-slate-400">seconds</span>
          </div>
        </div>

        <h1
          id="accident-verify-title"
          className="mt-6 font-display text-2xl font-bold tracking-tight text-white"
        >
          Are you safe?
        </h1>
        <p className="mt-2 text-sm text-slate-300 leading-relaxed max-w-xs mx-auto">
          {isDemo
            ? 'No real hospitals will be contacted.'
            : 'Alerts will be sent to your emergency contacts and nearby hospitals when the timer ends.'}
        </p>
      </div>

      <div className="max-w-md mx-auto w-full space-y-3">
        <button
          type="button"
          onClick={() => cancelPendingVerification('rider_manual')}
          className="w-full py-4 rounded-2xl bg-teal-500 hover:bg-teal-400 text-[#07111a] font-display text-base font-bold flex items-center justify-center gap-2.5 transition-colors active:scale-[0.99]"
        >
          <ShieldCheck className="w-5 h-5" />
          <span>I AM SAFE – CANCEL ALERT</span>
        </button>

        <button
          type="button"
          onClick={() => void confirmPendingEmergencyNow()}
          className="w-full py-3.5 rounded-2xl bg-red-600/20 hover:bg-red-600/35 border border-red-400/40 text-red-100 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
        >
          <Siren className="w-4 h-4" />
          <span>Send Emergency Alert Now</span>
        </button>
      </div>
    </div>
  );
}
