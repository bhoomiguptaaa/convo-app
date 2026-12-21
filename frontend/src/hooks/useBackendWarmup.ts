"use client";

import { useEffect, useState, useCallback } from "react";
import { getApiBase } from "@/lib/api";

export type WarmupStatus = "idle" | "checking" | "ready" | "error";

interface SharedWarmupState {
  status: WarmupStatus;
  slow: boolean;
  attemptId: number;
}

const SLOW_THRESHOLD_MS = 2500;
const REQUEST_TIMEOUT_MS = 55000;

let sharedState: SharedWarmupState = {
  status: "idle",
  slow: false,
  attemptId: 0,
};
let activePromise: Promise<void> | null = null;
const listeners = new Set<(state: SharedWarmupState) => void>();

function notifyListeners() {
  const snapshot = { ...sharedState };
  listeners.forEach((fn) => fn(snapshot));
}

function runHealthWarmup(forceRetry = false) {
  if (!forceRetry) {
    if (sharedState.status === "ready") return;
    if (activePromise) return;
  }

  const attemptId = sharedState.attemptId + 1;
  sharedState = { status: "checking", slow: false, attemptId };
  notifyListeners();

  const slowTimer = setTimeout(() => {
    if (sharedState.attemptId === attemptId && sharedState.status === "checking") {
      sharedState = { ...sharedState, slow: true };
      notifyListeners();
    }
  }, SLOW_THRESHOLD_MS);

  const controller = new AbortController();
  const timeoutTimer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  activePromise = fetch(`${getApiBase()}/health`, {
    method: "GET",
    cache: "no-store",
    signal: controller.signal,
  })
    .then((res) => {
      if (!res.ok) {
        throw new Error(`Health check returned ${res.status}`);
      }
      if (sharedState.attemptId === attemptId) {
        sharedState = { status: "ready", slow: false, attemptId };
        notifyListeners();
      }
    })
    .catch(() => {
      if (sharedState.attemptId === attemptId) {
        sharedState = { status: "error", slow: false, attemptId };
        notifyListeners();
      }
    })
    .finally(() => {
      clearTimeout(slowTimer);
      clearTimeout(timeoutTimer);
      activePromise = null;
    });
}

/**
 * Deduplicated per-session warmup pre-ping for `/api/backend/health`.
 * Exposes `showSlowBanner` once a cold start exceeds 2500ms, auto-clears on 200 OK,
 * and offers a calm retry action if the check fails or times out.
 */
export function useBackendWarmup(enabled = true) {
  const [state, setState] = useState<SharedWarmupState>(() => ({ ...sharedState }));

  useEffect(() => {
    listeners.add(setState);
    if (enabled) {
      runHealthWarmup(false);
    }
    return () => {
      listeners.delete(setState);
    };
  }, [enabled]);

  const retry = useCallback(() => {
    runHealthWarmup(true);
  }, []);

  return {
    status: state.status,
    showSlowBanner: state.status === "checking" && state.slow,
    hasError: state.status === "error",
    retry,
  };
}
