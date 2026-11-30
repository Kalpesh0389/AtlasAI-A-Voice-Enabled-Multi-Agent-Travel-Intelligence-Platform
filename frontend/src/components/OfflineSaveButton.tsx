import { Download, Trash2, Loader2, CheckCircle2, WifiOff, RefreshCw } from "lucide-react";
import { useOfflineTrip } from "@/hooks/useOfflineTrip";

interface OfflineSaveButtonProps {
  trip: Record<string, unknown>;
  compact?: boolean;
  className?: string;
}

export default function OfflineSaveButton({
  trip,
  compact = false,
  className = "",
}: OfflineSaveButtonProps) {
  const {
    isSaved,
    saving,
    tileProgress,
    savedAt,
    tilesCached,
    tileCacheCount,
    saveOffline,
    removeOffline,
  } = useOfflineTrip(trip?.id as string);

  if (!trip?.id) return null;

  const progressPct =
    tileProgress && tileProgress.total > 0
      ? Math.round((tileProgress.done / tileProgress.total) * 100)
      : null;

  const savedDate = savedAt
    ? new Date(savedAt).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  const tooltipInfo = savedDate
    ? `Offline Ready (Saved ${savedDate}${tilesCached && tileCacheCount > 0 ? ` · ${tileCacheCount} map tiles cached` : ""})`
    : "Trip saved for offline viewing";

  /* ── Saving in progress ── */
  if (saving) {
    return (
      <div
        className={`flex items-center gap-2 px-3 h-9 rounded-xl bg-primary/10 border border-primary/20 text-primary text-xs font-semibold shrink-0 ${className}`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span className="truncate">
          {progressPct !== null
            ? `Caching maps… ${progressPct}%`
            : "Saving trip…"}
        </span>
        {tileProgress && (
          <div className="w-12 h-1 rounded-full bg-primary/20 overflow-hidden shrink-0">
            <div
              className="h-full bg-primary rounded-full transition-all duration-200"
              style={{ width: `${progressPct ?? 0}%` }}
            />
          </div>
        )}
      </div>
    );
  }

  /* ── Already saved ── */
  if (isSaved) {
    return (
      <div className={`flex items-center shrink-0 ${className}`}>
        {/* Unified Status Badge & Actions Pill */}
        <div
          className="flex items-center h-9 rounded-xl bg-success/10 border border-success/20 overflow-hidden shadow-xs"
          title={tooltipInfo}
        >
          <div className="flex items-center gap-1.5 px-2.5 py-1 text-success text-xs font-semibold cursor-default">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="flex items-center gap-1">
              <WifiOff className="w-3 h-3 opacity-70" />
              Offline Ready
            </span>
          </div>

          {/* Re-sync button */}
          <button
            onClick={() => saveOffline(trip)}
            title="Refresh offline copy"
            className="h-full px-2 text-success/70 hover:text-success hover:bg-success/20 border-l border-success/20 transition-colors flex items-center justify-center"
            aria-label="Re-sync offline copy"
          >
            <RefreshCw className="w-3 h-3" />
          </button>

          {/* Remove button */}
          <button
            onClick={removeOffline}
            title="Remove offline copy"
            className="h-full px-2 text-success/70 hover:text-destructive hover:bg-destructive/10 border-l border-success/20 transition-colors flex items-center justify-center"
            aria-label="Remove offline copy"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  }

  /* ── Not saved ── */
  return (
    <button
      onClick={() => saveOffline(trip)}
      title="Save trip offline — stores itinerary + map tiles so you can view without internet"
      className={`flex items-center gap-1.5 px-3 h-9 rounded-xl bg-card border border-border text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors shadow-xs text-xs font-semibold shrink-0 ${className}`}
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span>Save Offline</span>
    </button>
  );
}
