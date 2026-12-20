import React from 'react';
import { AlertCircle } from 'lucide-react';

export function LoadingRows({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-2.5" role="status" aria-label="Loading records">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-14 rounded-xl bg-[#182538]/70 animate-pulse border border-[#233249]/50"
        />
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="border border-dashed border-[#2b3c56] rounded-2xl px-6 py-9 text-center bg-[#0e1726]/70">
      <div className="mx-auto w-10 h-10 rounded-xl bg-[#182538] border border-[#2a3b54] flex items-center justify-center text-teal-300">
        {icon}
      </div>
      <h4 className="mt-3 text-sm font-semibold text-slate-100">{title}</h4>
      <p className="mt-1 text-xs leading-relaxed text-slate-400 max-w-sm mx-auto">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl bg-red-500/12 border border-red-400/30 text-red-200 text-xs leading-relaxed"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-2.5 py-1 rounded-lg border border-red-400/30 bg-red-500/20 text-xs font-medium text-red-100 hover:bg-red-500/30 transition-colors shrink-0"
        >
          Retry
        </button>
      )}
    </div>
  );
}
