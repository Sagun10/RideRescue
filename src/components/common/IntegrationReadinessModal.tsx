import React, { useEffect, useState } from 'react';
import { CheckCircle2, Settings2, X } from 'lucide-react';
import { getIntegrationReadiness } from '../../services/firebase';
import type { IntegrationCapabilityStatus } from '../../types/models';

export function IntegrationReadinessModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [items, setItems] = useState<IntegrationCapabilityStatus[]>([]);

  useEffect(() => {
    if (!open) return;
    void getIntegrationReadiness().then(setItems);
  }, [open]);

  if (!open) return null;

  const liveCount = items.filter((i) => i.status === 'active').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="integration-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#111a28] border border-[#233249] rounded-t-3xl sm:rounded-2xl max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#233249]">
          <div>
            <p className="rr-kicker text-teal-400">System Readiness</p>
            <h2
              id="integration-modal-title"
              className="mt-1 text-base font-semibold text-white"
            >
              Live services vs. config required
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
              {items.length > 0
                ? `${liveCount} active · ${items.length - liveCount} awaiting config/hardware`
                : 'Checking connected services...'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto divide-y divide-[#1b283b]">
          {items.map((item) => {
            const isActive = item.status === 'active';
            return (
              <div key={item.name} className="px-5 py-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {isActive ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <Settings2 className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                    <h3 className="text-sm font-medium text-white">{item.name}</h3>
                  </div>
                  <p className="mt-1 text-xs text-slate-400 leading-relaxed pl-6">
                    {item.detail}
                  </p>
                </div>
                <span
                  className={`text-[11px] font-medium whitespace-nowrap shrink-0 mt-0.5 ${
                    isActive ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {isActive ? 'Active' : 'Config req.'}
                </span>
              </div>
            );
          })}
        </div>

        <div className="px-5 py-4 border-t border-[#233249] bg-[#0e1726] flex flex-col gap-3 safe-bottom">
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Browser PWAs cannot keep sensors running like native Android Foreground Services when
            the browser is closed. Always contact 112 / 911 in life-threatening emergencies.
          </p>
          <button type="button" onClick={onClose} className="rr-btn-primary w-full">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
