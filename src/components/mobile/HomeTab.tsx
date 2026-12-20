import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cpu,
  Navigation,
  Satellite,
  ShieldCheck,
  Siren,
  Users,
  Zap,
} from 'lucide-react';
import { useRideSafety } from '../../context/RideSafetyContext';
import type { MobileTab } from '../../types/models';

export function HomeTab({ onNavigate }: { onNavigate: (tab: MobileTab) => void }) {
  const {
    contacts,
    locationState,
    acquireGps,
    deviceState,
    serialConnected,
    toggleEsp32Serial,
    countdownSeconds,
    activeConfirmedIncident,
    startManualSos,
    runSimulationScenario,
    setOpenFalseAlarmModalFor,
    combinedHospitals,
  } = useRideSafety();

  const [showDemoMenu, setShowDemoMenu] = useState(false);
  const nearestHospital = combinedHospitals[0] || null;

  return (
    <div className="px-4 pt-5 pb-6 space-y-4">
      {/* Active Emergency Banner */}
      {activeConfirmedIncident && (
        <div className="rounded-2xl bg-red-600/18 border border-red-400/40 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-red-300">
                Active Emergency
              </p>
              <p className="mt-1 text-sm font-semibold text-white">
                {activeConfirmedIncident.acknowledgedByHospitalName
                  ? `${activeConfirmedIncident.acknowledgedByHospitalName} responding`
                  : 'Waiting for hospital response'}
              </p>
            </div>
            <Siren className="w-5 h-5 text-red-400 shrink-0" />
          </div>

          <button
            type="button"
            onClick={() => setOpenFalseAlarmModalFor(activeConfirmedIncident)}
            className="w-full py-2.5 px-3 rounded-xl bg-teal-500 hover:bg-teal-400 text-[#07111a] text-xs font-bold transition-colors"
          >
            I&apos;m Safe · Cancel Alert
          </button>
        </div>
      )}

      {/* Main Safety Card + Large SOS Button */}
      <div className="rr-card p-5 space-y-5">
        <div className="flex items-center gap-3.5">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
              activeConfirmedIncident
                ? 'bg-red-500/15 border-red-400/35 text-red-300'
                : 'bg-teal-500/12 border-teal-400/30 text-teal-300'
            }`}
          >
            {activeConfirmedIncident ? (
              <AlertTriangle className="w-6 h-6" />
            ) : (
              <ShieldCheck className="w-6 h-6" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-white truncate">
              {activeConfirmedIncident ? 'Alert Sent' : 'You’re Protected'}
            </h1>
            <p className="text-xs text-slate-400 tabular-nums">
              {countdownSeconds}s safety timer ready
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={startManualSos}
          className="w-full py-4 rounded-2xl bg-[#dc2626] hover:bg-[#ef4444] active:scale-[0.985] text-white font-display font-bold text-base flex items-center justify-center gap-3 transition-all shadow-lg shadow-red-950/50"
        >
          <Siren className="w-5 h-5" />
          <span>Emergency SOS</span>
        </button>
      </div>

      {/* Simple GPS & Sensor Status Row */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => void acquireGps()}
          className="rr-card-subtle p-4 text-left flex items-center gap-3 hover:border-teal-400/40 transition-colors"
        >
          <Satellite
            className={`w-4 h-4 shrink-0 ${
              locationState.status === 'available' ? 'text-emerald-400' : 'text-amber-300'
            }`}
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">GPS</p>
            <p className="text-[11px] text-slate-400 truncate">
              {locationState.status === 'available'
                ? 'Ready'
                : locationState.status === 'acquiring'
                ? 'Finding...'
                : 'Tap to enable'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => void toggleEsp32Serial()}
          className="rr-card-subtle p-4 text-left flex items-center gap-3 hover:border-teal-400/40 transition-colors"
        >
          <Cpu
            className={`w-4 h-4 shrink-0 ${
              serialConnected ? 'text-emerald-400' : 'text-slate-400'
            }`}
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">Sensor</p>
            <p className="text-[11px] text-slate-400 truncate">
              {serialConnected ? 'Connected' : deviceState.deviceId ? 'Standby' : 'Pair'}
            </p>
          </div>
        </button>
      </div>

      {/* Emergency Contacts Quick Link */}
      <button
        type="button"
        onClick={() => onNavigate('profile')}
        className="w-full rr-card-subtle p-4 flex items-center justify-between gap-3 text-left hover:border-teal-400/40 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#182538] text-teal-300 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">
              Emergency Contacts ({contacts.length})
            </p>
            <p className="text-xs text-slate-400 truncate">
              {contacts.length > 0
                ? contacts.map((c) => c.name.split(' ')[0]).join(', ')
                : 'Add trusted contacts'}
            </p>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
      </button>

      {/* Nearest Hospital Quick Link */}
      {nearestHospital && (
        <button
          type="button"
          onClick={() => onNavigate('map')}
          className="w-full rr-card-subtle p-4 flex items-center justify-between gap-3 text-left hover:border-teal-400/40 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-500/12 text-teal-300 flex items-center justify-center shrink-0">
              <Navigation className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {nearestHospital.name}
              </p>
              <p className="text-xs text-slate-400 tabular-nums">
                {nearestHospital.distanceKm} km away
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
        </button>
      )}

      {/* Subtle Collapsed Demo Trigger (hidden by default so main view stays calm & clean) */}
      <div className="pt-2">
        <button
          type="button"
          onClick={() => setShowDemoMenu((v) => !v)}
          className="mx-auto flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-300 transition-colors"
        >
          <span>Test alert simulation</span>
          {showDemoMenu ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {showDemoMenu && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => runSimulationScenario('potential_fall')}
              className="p-3 rounded-xl bg-[#0e1726] border border-amber-400/25 hover:border-amber-400/50 text-left transition-colors"
            >
              <p className="text-xs font-semibold text-amber-200">Simulate Fall</p>
              <p className="mt-0.5 text-[11px] text-slate-400">{countdownSeconds}s timer</p>
            </button>
            <button
              type="button"
              onClick={() => runSimulationScenario('severe_crash')}
              className="p-3 rounded-xl bg-[#0e1726] border border-red-400/25 hover:border-red-400/50 text-left transition-colors"
            >
              <p className="text-xs font-semibold text-red-200 inline-flex items-center gap-1">
                <Zap className="w-3 h-3" />
                Severe Crash
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">Instant alert</p>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
