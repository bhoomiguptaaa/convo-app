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
        <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-[#0f1629]/95 border border-[#00d4ff]/30 backdrop-blur-xl shadow-lg text-xs text-gray-200">
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full bg-[#00d4ff] animate-pulse flex-shrink-0"
          />
          <span>Waking up the server… First request after idle can take ~30s.</span>
        </div>
      ) : (
        <div className="inline-flex items-center gap-3 px-4 py-2 rounded-full bg-[#0f1629]/95 border border-amber-400/35 backdrop-blur-xl shadow-lg text-xs text-gray-200">
          <span>Server is still waking up or unreachable.</span>
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30 hover:bg-amber-400/25 transition-colors font-medium"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
