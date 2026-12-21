"use client";

import React from "react";
import { RefreshCw } from "lucide-react";
import { useBackendWarmup } from "@/hooks/useBackendWarmup";

interface BackendWakeupBannerProps {
  enabled?: boolean;
}

/**
 * Subtle dark-mode notification banner shown only when the backend cold start
 * takes longer than 2.5 seconds or fails, auto-dismissing once healthy.
 */
export function BackendWakeupBanner({ enabled = true }: BackendWakeupBannerProps) {
  const { showSlowBanner, hasError, retry } = useBackendWarmup(enabled);

  if (!showSlowBanner && !hasError) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 px-4 max-w-[92vw]"
    >
      {showSlowBanner ? (
        <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-[#111726]/95 border border-indigo-500/35 backdrop-blur-xl shadow-lg text-xs text-slate-100">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-indigo-400 animate-pulse shrink-0"
          />
          <span>Waking up the server… First request after idle can take ~30s.</span>
        </div>
      ) : (
        <div className="inline-flex items-center gap-3 px-4 py-2 rounded-full bg-[#111726]/95 border border-amber-500/35 backdrop-blur-xl shadow-lg text-xs text-slate-100">
          <span>Server is still waking up or unreachable.</span>
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-colors font-medium cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

export default BackendWakeupBanner;
