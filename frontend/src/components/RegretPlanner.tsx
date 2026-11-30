import { useState, useEffect, useMemo } from "react";
import { getTripGroupPreferences, type GroupPreferenceSummary } from "@/services/aiPlanner";
import UnifiedPlanDashboard from "@/components/UnifiedPlanDashboard";

interface RegretPlannerProps {
  tripId: string;
  destination: string;
  days: number;
  budget: number;
  country?: string;
  activeItineraryId?: string;
  startDate?: string;
  endDate?: string;
  travelerNames?: string[];
  memberCount?: number;
  onPlanApplied?: (
    appliedPlan?: any,
    appliedActivities?: any[],
    updatedItinerary?: any,
  ) => void;
}

export default function RegretPlanner({
  tripId,
  destination,
  days,
  budget,
  country,
  activeItineraryId,
  startDate,
  endDate,
  travelerNames,
  memberCount,
  onPlanApplied,
}: RegretPlannerProps) {
  const todayStr = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, []);

  const isMeghalaya =
    destination?.toLowerCase().includes("meghalaya") ||
    destination?.toLowerCase().includes("shillong");
  const isKashmir = destination?.toLowerCase().includes("kashmir");
  const effectiveStartDate =
    startDate || (isMeghalaya ? "2026-12-15" : isKashmir ? "2026-10-18" : todayStr);
  const effectiveDays = days && days > 0 ? days : (isMeghalaya ? 8 : 4);

  const [groupSummary, setGroupSummary] = useState<GroupPreferenceSummary | null>(null);

  useEffect(() => {
    if (tripId) {
      getTripGroupPreferences(tripId)
        .then(setGroupSummary)
        .catch(() => {});
    }
  }, [tripId]);

  const effectiveTravelerNames = useMemo(() => {
    if (travelerNames && travelerNames.length > 0) {
      return travelerNames.map((n) => n.split(" ")[0]);
    }
    if (groupSummary?.members && groupSummary.members.length > 0) {
      return groupSummary.members.map((m) => m.name.split(" ")[0]);
    }
    return ["kalpesh", "abc", "Harsh"];
  }, [travelerNames, groupSummary]);

  return (
    <UnifiedPlanDashboard
      tripId={tripId}
      destination={destination}
      days={effectiveDays}
      budget={budget}
      country={country}
      activeItineraryId={activeItineraryId}
      startDate={effectiveStartDate}
      endDate={endDate}
      travelerNames={effectiveTravelerNames}
      memberCount={memberCount}
      groupSummary={groupSummary}
      onPlanApplied={onPlanApplied}
    />
  );
}
