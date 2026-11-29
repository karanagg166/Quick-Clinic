"use client";

import React from "react";
import { useBackendAvailability } from "@/context/backend-availability-context";
import { Loader2, RefreshCw, AlertTriangle, WifiOff } from "lucide-react";

export function BackendStatusBanner() {
  const {
    status,
    isWaking,
    isDegraded,
    isOffline,
    elapsedSeconds,
    errorMessage,
    retry,
  } = useBackendAvailability();

  if (status === "ready" || status === "checking") {
    return null;
  }

  return (
    <aside
      aria-label="Server connectivity status"
      className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border bg-popover p-4 shadow-lg animate-in fade-in slide-in-from-bottom-2"
    >
      <div className="flex items-start gap-3">
        {isWaking && (
          <div className="mt-0.5 rounded-full bg-warning-soft p-1 text-warning">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        )}
        {isDegraded && (
          <div className="mt-0.5 rounded-full bg-warning-soft p-1 text-warning">
            <AlertTriangle className="h-4 w-4" />
          </div>
        )}
        {isOffline && (
          <div className="mt-0.5 rounded-full bg-danger-soft p-1 text-danger">
            <WifiOff className="h-4 w-4" />
          </div>
        )}

        <div role="status" aria-live="polite" className="flex-1 text-sm">
          <div className="font-semibold text-foreground">
            {isWaking && `Connecting to server (${elapsedSeconds}s)...`}
            {isDegraded && "Connection delayed"}
            {isOffline && "Connection offline"}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {errorMessage ||
              (isWaking
                ? "The server sleeps when nobody has used it for a while. It usually wakes within a minute."
                : "We cannot reach the server. Check your connection, then retry.")}
          </p>

          {(isDegraded || isOffline || elapsedSeconds > 40) && (
            <button
              onClick={() => retry()}
              type="button"
              className="mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-md border border-input bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry Connection
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
