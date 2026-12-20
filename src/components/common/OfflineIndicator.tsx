import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export function OfflineIndicator({ queuedCount = 0 }: { queuedCount?: number }) {
  const isOnline = useOnlineStatus();
  if (isOnline && queuedCount === 0) return null;

  return (
    <div
      role="status"
      className="px-4 py-2 bg-amber-500/15 border-b border-amber-400/25 text-amber-200 text-xs flex items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {!isOnline
          ? queuedCount > 0
            ? `Offline — ${queuedCount} action${queuedCount > 1 ? 's' : ''} queued for safe sync.`
            : 'Offline mode — Cached safety screen active. Actions queue automatically.'
          : `Reconnected — syncing ${queuedCount} queued event${queuedCount > 1 ? 's' : ''}...`}
      </span>
    </div>
  );
}
