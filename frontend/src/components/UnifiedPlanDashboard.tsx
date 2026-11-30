import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Scale,
  Sparkles,
  Check,
  ArrowRight,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Calendar,
  Utensils,
  Loader2,
  Home,
  Camera,
  Star,
  Clock,
  MapPin,
  X,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress";
import { formatCurrency } from "@/lib/currency";
import {
  type UnifiedItineraryState,
  type DayDetailedPlan,
  type DetailedActivity,
  type ActivitySwapOption,
  type TravelerRegretScore,
  getKashmirInitialPlan,
  generateUnifiedPlan,
  ensureAllActivitiesHaveSwapOptions,
} from "@/data/kashmirPlan";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { saveTripOffline } from "@/services/offlineTrip";
import {
  getTripGroupPreferences,
  type GroupPreferenceSummary,
  type GroupMemberProfile,
} from "@/services/aiPlanner";
import {
  calculateJoinedMemberRegret,
  computeGroupRegretMetrics,
} from "@/lib/regretCalculator";
import {
  calculateEstimatedTripCost,
  computeTripBudgetSummary,
  type CostSharingMode,
} from "@/lib/budgetMetrics";
import {
  generateThreeCandidateItineraries,
  evaluateAndSelectLeastMisery,
} from "@/lib/leastMiserySelector";
import {
  evaluateActivitySwap,
  findBestFairnessSwap,
  type SwapEvaluationResult,
} from "@/lib/swapEvaluator";

interface UnifiedPlanDashboardProps {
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
  groupSummary?: GroupPreferenceSummary | null;
  onPlanApplied?: (
    appliedPlan?: any,
    appliedActivities?: any[],
    updatedItinerary?: any,
  ) => void;
}

let dashboardDbSyncSeq = 0;

export default function UnifiedPlanDashboard({
  tripId,
  destination,
  days,
  budget,
  country: _country,
  activeItineraryId,
  startDate,
  endDate,
  travelerNames = ["kalpesh", "abc", "Harsh"],
  memberCount = 4,
  groupSummary: initialGroupSummary = null,
  onPlanApplied,
}: UnifiedPlanDashboardProps) {
  const { toast } = useToast();
  const country = "India";
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const cleanDestination =
    destination && destination.trim() !== "" && destination !== "Destination"
      ? destination.trim()
      : "Chennai";

  const isKashmir = cleanDestination.toLowerCase().includes("kashmir");

  const effectiveStartDate = (() => {
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) return startDate;
    if (isKashmir) return "2026-10-18";
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  })();

  const effectiveDays = days && days > 0 ? days : 4;

  // Initial State from Benchmark Data or Generator
  const [itineraryState, setItineraryState] = useState<UnifiedItineraryState>(() => {
    try {
      const saved = localStorage.getItem(`atlas_unified_plan_v2_${tripId}`);
      if (saved) {
        if (saved.includes("Riya") || saved.includes("Arjun")) {
          localStorage.removeItem(`atlas_unified_plan_v2_${tripId}`);
        } else {
          const parsed = JSON.parse(saved);
          const cachedDest = (parsed?.destination || "").toLowerCase();
          const targetDest = cleanDestination.toLowerCase();
          const destMatches =
            cachedDest === targetDest ||
            cachedDest.includes(targetDest) ||
            targetDest.includes(cachedDest);
          const daysMatch =
            !days || days <= 0 || (parsed?.detailedDays && parsed.detailedDays.length === days);

          if (parsed && parsed.detailedDays && parsed.detailedDays.length > 0 && destMatches && daysMatch) {
            return parsed;
          } else {
            localStorage.removeItem(`atlas_unified_plan_v2_${tripId}`);
          }
        }
      }
    } catch {
      /* ignore */
    }

    const generated = generateUnifiedPlan(
      cleanDestination,
      effectiveStartDate,
      travelerNames,
      budget || 112500,
      effectiveDays
    );
    const numT = Math.max(1, generated.travelerScores.length);
    const estCost = calculateEstimatedTripCost(
      generated.detailedDays,
      generated.totalCost || budget || 112500,
      numT
    );
    const initBudgetSummary = computeTripBudgetSummary({
      groupBudget: generated.budget,
      estimatedTripCost: estCost,
      travelerScores: generated.travelerScores,
      detailedDays: generated.detailedDays,
      costSharingMode: "proportional_to_budget",
    });
    const deterministicScores = generated.travelerScores.map((s) => {
      if (s.isJoined === false) {
        return { ...s, regretScore: null, hasPreferences: false, individualBudget: null };
      }
      const mb = initBudgetSummary.memberBudgets.find(
        (m) => m.name.toLowerCase() === s.name.toLowerCase()
      );
      const res = calculateJoinedMemberRegret(undefined, {
        vegVsNonVeg: generated.vegVsNonVeg,
        relaxVsAdventure: generated.relaxVsAdventure,
        cultureVsScenery: generated.cultureVsScenery,
        preset: generated.preset,
        allocatedSharePerMember: mb?.allocatedShare ?? initBudgetSummary.allocatedSharePerMember,
        individualBudget: mb?.individualBudget ?? s.individualBudget,
        detailedDays: generated.detailedDays,
      });
      return {
        ...s,
        utility: res.utility,
        regretScore: res.regretScore,
        hasPreferences: res.hasPreferences,
        preferenceSummary: res.preferenceSummary,
      };
    });
    const initMetrics = computeGroupRegretMetrics(deterministicScores);
    return {
      ...generated,
      totalCost: estCost,
      travelerScores: deterministicScores,
      groupRegret: initMetrics.groupRegret,
      fairnessGap: initMetrics.fairnessGap,
      fairnessLabel: initMetrics.fairnessLabel,
    };
  });

  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [expandedActivityId, setExpandedActivityId] = useState<string | null>(null);
  const [openPanels, setOpenPanels] = useState({
    budgets: false,
    candidates: false,
    regretDetails: false,
    swaps: false,
  });
  const swapPreviewRef = useRef<HTMLDivElement | null>(null);
  const [applying, setApplying] = useState(false);
  const [isOrganizer, setIsOrganizer] = useState(true);
  const [currentUserName, setCurrentUserName] = useState<string | null>(
    () => travelerNames?.[0] || null
  );
  const [editingOwnBudget, setEditingOwnBudget] = useState(false);
  const [ownBudgetInput, setOwnBudgetInput] = useState("");
  const [costSharingMode, setCostSharingMode] = useState<CostSharingMode>("proportional_to_budget");
  const [memberVoiceWeights, setMemberVoiceWeights] = useState<Record<string, number>>({});
  const [memberDimensionWeights, setMemberDimensionWeights] = useState<
    Record<string, { food?: number; theme?: number; pace?: number; budget?: number }>
  >({});
  const [baseDetailedDays, setBaseDetailedDays] = useState<DayDetailedPlan[]>(
    () => itineraryState.detailedDays
  );
  const [pendingSwapConfirmation, setPendingSwapConfirmation] =
    useState<SwapEvaluationResult | null>(null);
  const [individualBudgets, setIndividualBudgets] = useState<Record<string, number | null>>(() => {
    try {
      const saved = localStorage.getItem(`atlas_individual_budgets_${tripId}`);
      if (saved) return JSON.parse(saved);
    } catch {
      /* ignore */
    }
    return {};
  });
  const [resolvedGroupSummary, setResolvedGroupSummary] = useState<GroupPreferenceSummary | null>(
    initialGroupSummary
  );

  useEffect(() => {
    if (initialGroupSummary) {
      setResolvedGroupSummary(initialGroupSummary);
    }
  }, [initialGroupSummary]);

  // Sync state if destination, dates, or days change
  useEffect(() => {
    if (!destination || destination === "Destination") return;
    const currentDest = (itineraryState.destination || "").toLowerCase();
    const targetDest = destination.toLowerCase().trim();
    const destDiff = !currentDest.includes(targetDest) && !targetDest.includes(currentDest);
    const daysDiff = days && days > 0 && itineraryState.detailedDays.length !== days;

    if (destDiff || daysDiff) {
      const newPlan = generateUnifiedPlan(
        destination,
        effectiveStartDate,
        travelerNames,
        budget || itineraryState.budget,
        days || itineraryState.detailedDays.length || 4
      );
      setItineraryState(newPlan);
      setBaseDetailedDays(newPlan.detailedDays);
      setSelectedDayIndex(0);
      setExpandedActivityId(newPlan.detailedDays?.[0]?.activities?.[1]?.id || null);
      try {
        localStorage.setItem(`atlas_unified_plan_v2_${tripId}`, JSON.stringify(newPlan));
      } catch {
        /* ignore */
      }
    }
  }, [destination, effectiveStartDate, days, budget, tripId]);

  // Active synchronization of trip members who joined with sign-in
  useEffect(() => {
    let isMounted = true;
    async function syncTripMembers() {
      if (!tripId) return;
      try {
        const [tripRes, membershipsRes, groupPrefs] = await Promise.all([
          supabase
            .from("trips")
            .select("organizer_id, budget_total, destination")
            .eq("id", tripId)
            .maybeSingle(),
          supabase
            .from("trip_memberships")
            .select("user_id, role")
            .eq("trip_id", tripId),
          getTripGroupPreferences(tripId).catch(() => null),
        ]);

        const tripData = tripRes.data;
        const memberships = membershipsRes.data;
        const activeGroupSummary = groupPrefs || initialGroupSummary;

        const userIds = new Set<string>();
        if (tripData?.organizer_id) userIds.add(tripData.organizer_id);
        (memberships || []).forEach((m: any) => {
          if (m.user_id) userIds.add(m.user_id);
        });

        let joinedProfiles: { id: string; name: string }[] = [];
        if (userIds.size > 0) {
          const { data: profiles } = await supabase
            .from("profiles")
            .select("id, name")
            .in("id", Array.from(userIds));
          if (profiles) {
            const organizer = profiles.find((p) => p.id === tripData?.organizer_id);
            const others = profiles.filter((p) => p.id !== tripData?.organizer_id);
            joinedProfiles = [
              ...(organizer ? [organizer] : []),
              ...others,
            ];
          }
        }

        const joinedNames = joinedProfiles.map((p) => p.name).filter(Boolean);
        const effectiveJoined = joinedNames.length > 0
          ? joinedNames
          : (travelerNames && travelerNames.length > 0 ? travelerNames : ["kalpesh", "Harsh Tambade", "abc"]);

        // Strictly keep real trip members, removing legacy Riya or Arjun
        const targetNames = effectiveJoined.filter(
          (n) =>
            !n.toLowerCase().includes("riya") &&
            !n.toLowerCase().includes("arjun")
        );
        const finalTravelers = targetNames.length > 0 ? targetNames : ["kalpesh", "Harsh Tambade", "abc"];
        const targetMemberCount = memberCount && memberCount > 0
          ? memberCount
          : Math.max(4, finalTravelers.length);

        if (!isMounted) return;
        if (activeGroupSummary) {
          setResolvedGroupSummary(activeGroupSummary);
        }

        const organiserMatch =
          tripData?.organizer_id && user?.id ? tripData.organizer_id === user.id : true;
        setIsOrganizer(organiserMatch);

        const matchedUserProfile = user?.id
          ? joinedProfiles.find((p) => p.id === user.id)
          : joinedProfiles[0];
        setCurrentUserName(matchedUserProfile?.name || finalTravelers[0] || null);

        setItineraryState((prev) => {
          // 1. Sanitize detailedDays: Ensure every activity has swapOptions and clean impact badges
          const populatedDays = ensureAllActivitiesHaveSwapOptions(
            prev.detailedDays,
            finalTravelers,
            prev.destination
          );
          const sanitizedDetailedDays = populatedDays.map((d) => ({
            ...d,
            activities: d.activities.map((act) => ({
              ...act,
              swapOptions: (act.swapOptions || []).map((opt) => ({
                ...opt,
                travelerImpacts: opt.travelerImpacts.filter(
                  (imp) =>
                    !imp.traveler.toLowerCase().includes("riya") &&
                    !imp.traveler.toLowerCase().includes("arjun")
                ),
              })),
            })),
          }));

          // 2. Build updated traveler scores using actual profile preferences & trip priorities for joined members
          const effectiveGroupBudget =
            (tripData?.budget_total ? Number(tripData.budget_total) : 0) ||
            prev.budget ||
            budget ||
            112500;
          const totalMembersForSplit = Math.max(targetMemberCount, finalTravelers.length, 1);
          const defaultEqualAllocation = Math.round(effectiveGroupBudget / totalMembersForSplit);
          const estimatedCost = calculateEstimatedTripCost(
            sanitizedDetailedDays,
            prev.totalCost || effectiveGroupBudget,
            totalMembersForSplit
          );

          const rosterEntries: TravelerRegretScore[] = [];
          const memberProfilesList: GroupMemberProfile[] = activeGroupSummary?.members || [];

          finalTravelers.forEach((name, idx) => {
            const matchedProfile = memberProfilesList.find(
              (m) =>
                m.name.toLowerCase() === name.toLowerCase() ||
                m.name.toLowerCase().split(" ")[0] === name.toLowerCase().split(" ")[0]
            );
            const savedLimit =
              individualBudgets[name] ?? individualBudgets[name.toLowerCase()];
            const resolvedIndividualBudget =
              savedLimit !== undefined
                ? savedLimit
                : matchedProfile?.individualBudget !== undefined &&
                    matchedProfile?.individualBudget !== null
                  ? matchedProfile.individualBudget
                  : idx === 0
                    ? defaultEqualAllocation
                    : null;

            rosterEntries.push({
              name,
              regretScore: 0,
              isJoined: true,
              hasPreferences: true,
              individualBudget: resolvedIndividualBudget,
            });
          });

          // Add unjoined/invited members with null regret & null individual budget (Pending)
          if (targetMemberCount > finalTravelers.length) {
            for (let i = finalTravelers.length + 1; i <= targetMemberCount; i++) {
              rosterEntries.push({
                name: `Member ${i}`,
                regretScore: null,
                color: "bg-[#d97706]",
                isJoined: false,
                hasPreferences: false,
                individualBudget: null,
              });
            }
          }

          const syncBudgetSummary = computeTripBudgetSummary({
            groupBudget: effectiveGroupBudget,
            estimatedTripCost: estimatedCost,
            travelerScores: rosterEntries,
            individualBudgets,
            detailedDays: sanitizedDetailedDays,
            costSharingMode,
          });

          const updatedScores: TravelerRegretScore[] = rosterEntries.map((entry) => {
            if (entry.isJoined === false) return entry;
            const matchedProfile = memberProfilesList.find(
              (m) =>
                m.name.toLowerCase() === entry.name.toLowerCase() ||
                m.name.toLowerCase().split(" ")[0] === entry.name.toLowerCase().split(" ")[0]
            );
            const mbEntry = syncBudgetSummary.memberBudgets.find(
              (mb) => mb.name.toLowerCase() === entry.name.toLowerCase()
            );
            const dimWeights =
              memberDimensionWeights[entry.name] ??
              memberDimensionWeights[entry.name.toLowerCase()];

            const result = calculateJoinedMemberRegret(matchedProfile, {
              vegVsNonVeg: prev.vegVsNonVeg,
              relaxVsAdventure: prev.relaxVsAdventure,
              cultureVsScenery: prev.cultureVsScenery,
              preset: prev.preset,
              allocatedSharePerMember:
                mbEntry?.allocatedShare ?? syncBudgetSummary.allocatedSharePerMember,
              individualBudget: mbEntry?.individualBudget ?? entry.individualBudget,
              detailedDays: sanitizedDetailedDays,
              dimensionWeights: dimWeights,
              groupPriorities: activeGroupSummary?.savedPriorities,
            });

            return {
              ...entry,
              utility: result.utility,
              regretScore: result.regretScore,
              color: result.regretScore > 0.21 ? "bg-[#d97706]" : "bg-[#1b8354]",
              hasPreferences: result.hasPreferences,
              preferenceSummary: result.preferenceSummary,
              individualBudget: mbEntry?.individualBudget ?? entry.individualBudget,
            };
          });

          const metrics = computeGroupRegretMetrics(updatedScores, memberVoiceWeights);
          const costPerPerson = Math.round(
            effectiveGroupBudget / Math.max(1, updatedScores.length)
          );

          const joinedListStr = finalTravelers.join(", ");
          const updatedSubtitle = `${joinedListStr} · ${updatedScores.length} members trip · ${formatCurrency(effectiveGroupBudget, country)} group budget · Move a slider or swap an activity and everything updates live.`;
          const destName = prev.destination || cleanDestination;

          const updatedState: UnifiedItineraryState = {
            ...prev,
            destination: destName,
            title: `One ${destName} Plan for All ${updatedScores.length}`,
            subtitle: updatedSubtitle,
            budget: effectiveGroupBudget,
            totalCost: estimatedCost,
            costPerPerson,
            travelerScores: updatedScores,
            groupRegret: metrics.groupRegret,
            fairnessGap: metrics.fairnessGap,
            fairnessLabel: metrics.fairnessLabel,
            detailedDays: sanitizedDetailedDays,
          };

          try {
            localStorage.setItem(`atlas_unified_plan_v2_${tripId}`, JSON.stringify(updatedState));
          } catch {
            /* ignore */
          }

          return updatedState;
        });
      } catch (e) {
        console.warn("Failed to sync trip members in UnifiedPlanDashboard:", e);
      }
    }

    syncTripMembers();

    // Real-time individual budget & membership sync (no page refresh required)
    const applyIncomingBudget = (memberName: string, limit: number | null) => {
      if (!memberName) return;
      setIndividualBudgets((prev) => {
        const next = {
          ...prev,
          [memberName]: limit,
          [memberName.toLowerCase()]: limit,
        };
        try {
          localStorage.setItem(`atlas_individual_budgets_${tripId}`, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
      setItineraryState((prev) => ({
        ...prev,
        travelerScores: prev.travelerScores.map((s) =>
          s.name.toLowerCase() === memberName.toLowerCase() ||
          s.name.toLowerCase().split(" ")[0] === memberName.toLowerCase().split(" ")[0]
            ? { ...s, individualBudget: limit }
            : s
        ),
      }));
    };

    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === `atlas_individual_budgets_${tripId}` && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as Record<string, number | null>;
          setIndividualBudgets(parsed);
          setItineraryState((prev) => ({
            ...prev,
            travelerScores: prev.travelerScores.map((s) => {
              const incoming = parsed[s.name] ?? parsed[s.name.toLowerCase()];
              return incoming !== undefined ? { ...s, individualBudget: incoming } : s;
            }),
          }));
        } catch {
          /* ignore */
        }
      }
    };

    window.addEventListener("storage", handleStorageSync);

    const broadcastChannel = supabase
      .channel(`trip-budgets-${tripId}`)
      .on("broadcast", { event: "budget_updated" }, ({ payload }) => {
        if (payload?.memberName !== undefined) {
          applyIncomingBudget(String(payload.memberName), payload.limit ?? null);
        }
      })
      .subscribe();

    const dbSyncChannel = supabase
      .channel(`trip-db-sync-${tripId}-${++dashboardDbSyncSeq}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "itineraries",
          filter: `trip_id=eq.${tripId}`,
        },
        (payload: any) => {
          const memberBudgets = payload?.new?.cost_breakdown?.member_budgets;
          if (memberBudgets && typeof memberBudgets === "object") {
            setIndividualBudgets((prev) => ({ ...prev, ...memberBudgets }));
            setItineraryState((prev) => ({
              ...prev,
              travelerScores: prev.travelerScores.map((s) => {
                const match =
                  memberBudgets[s.name] ?? memberBudgets[s.name.toLowerCase()];
                return match !== undefined ? { ...s, individualBudget: match } : s;
              }),
            }));
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "trip_memberships",
          filter: `trip_id=eq.${tripId}`,
        },
        () => {
          syncTripMembers();
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      window.removeEventListener("storage", handleStorageSync);
      supabase.removeChannel(broadcastChannel);
      supabase.removeChannel(dbSyncChannel);
    };
  }, [tripId, travelerNames, memberCount, cleanDestination, country, budget]);

  // Current active day
  const currentDay = useMemo(() => {
    if (!itineraryState.detailedDays || itineraryState.detailedDays.length === 0) {
      return null;
    }
    const idx = Math.max(0, Math.min(selectedDayIndex, itineraryState.detailedDays.length - 1));
    return itineraryState.detailedDays[idx];
  }, [itineraryState.detailedDays, selectedDayIndex]);

  // Helper to recalculate joined members' regret scores using actual allocated costs & preferences
  const recalculateJoinedScores = useCallback(
    (
      scores: TravelerRegretScore[],
      planCtx: {
        vegVsNonVeg: number;
        relaxVsAdventure: number;
        cultureVsScenery: number;
        preset?: "budget" | "balanced" | "premium";
        detailedDays: DayDetailedPlan[];
        groupBudget: number;
        fallbackTotalCost?: number;
        budgetsOverride?: Record<string, number | null>;
        costSharingModeOverride?: CostSharingMode;
        dimensionWeightsOverride?: Record<
          string,
          { food?: number; theme?: number; pace?: number; budget?: number }
        >;
      }
    ): TravelerRegretScore[] => {
      const numTravelers = Math.max(1, scores.length);
      const estCost = calculateEstimatedTripCost(
        planCtx.detailedDays,
        planCtx.fallbackTotalCost ?? planCtx.groupBudget,
        numTravelers
      );
      const activeBudgets = planCtx.budgetsOverride ?? individualBudgets;
      const activeMode = planCtx.costSharingModeOverride ?? costSharingMode;
      const activeDimWeights = planCtx.dimensionWeightsOverride ?? memberDimensionWeights;

      const currentBudgetSummary = computeTripBudgetSummary({
        groupBudget: planCtx.groupBudget,
        estimatedTripCost: estCost,
        travelerScores: scores,
        individualBudgets: activeBudgets,
        detailedDays: planCtx.detailedDays,
        costSharingMode: activeMode,
      });

      const memberProfilesList = resolvedGroupSummary?.members || [];
      return scores.map((s) => {
        if (s.isJoined === false) {
          return { ...s, regretScore: null, hasPreferences: false, individualBudget: null };
        }
        const matchedProfile = memberProfilesList.find(
          (m) =>
            m.name.toLowerCase() === s.name.toLowerCase() ||
            m.name.toLowerCase().split(" ")[0] === s.name.toLowerCase().split(" ")[0]
        );
        const memberBudgetEntry = currentBudgetSummary.memberBudgets.find(
          (mb) => mb.name.toLowerCase() === s.name.toLowerCase()
        );
        const dimWeights =
          activeDimWeights[s.name] ?? activeDimWeights[s.name.toLowerCase()];

        const result = calculateJoinedMemberRegret(matchedProfile, {
          vegVsNonVeg: planCtx.vegVsNonVeg,
          relaxVsAdventure: planCtx.relaxVsAdventure,
          cultureVsScenery: planCtx.cultureVsScenery,
          preset: planCtx.preset,
          allocatedSharePerMember:
            memberBudgetEntry?.allocatedShare ?? currentBudgetSummary.allocatedSharePerMember,
          individualBudget: memberBudgetEntry?.individualBudget ?? s.individualBudget,
          detailedDays: planCtx.detailedDays,
          dimensionWeights: dimWeights,
          groupPriorities: resolvedGroupSummary?.savedPriorities,
        });
        return {
          ...s,
          individualBudget: memberBudgetEntry?.individualBudget ?? s.individualBudget,
          utility: result.utility,
          regretScore: result.regretScore,
          color: result.regretScore > 0.21 ? "bg-[#d97706]" : "bg-[#1b8354]",
          hasPreferences: result.hasPreferences,
          preferenceSummary: result.preferenceSummary,
        };
      });
    },
    [resolvedGroupSummary, individualBudgets, costSharingMode, memberDimensionWeights]
  );

  // ── Preset Selection (Switches between 3 distinct candidate itineraries) ─────
  const handlePresetChange = (preset: "budget" | "balanced" | "premium") => {
    setItineraryState((prev) => {
      const prevRegret = prev.groupRegret;
      const candidates = generateThreeCandidateItineraries(baseDetailedDays, prev.relaxVsAdventure);
      const evaluation = evaluateAndSelectLeastMisery({
        candidates,
        travelerRoster: prev.travelerScores,
        memberProfiles: resolvedGroupSummary?.members || [],
        groupBudget: prev.budget,
        vegVsNonVeg: prev.vegVsNonVeg,
        cultureVsScenery: prev.cultureVsScenery,
        relaxVsAdventure: prev.relaxVsAdventure,
        individualBudgets,
        costSharingMode,
        voiceWeights: memberVoiceWeights,
        dimensionWeightsByMember: memberDimensionWeights,
        groupPriorities: resolvedGroupSummary?.savedPriorities,
      });

      const chosen =
        evaluation.evaluations.find((e) => e.variant === preset) || evaluation.winner;
      const metrics = computeGroupRegretMetrics(chosen.travelerScores, memberVoiceWeights);
      const numTravelers = Math.max(1, chosen.travelerScores.length);

      const updated: UnifiedItineraryState = {
        ...prev,
        preset,
        detailedDays: chosen.detailedDays,
        totalCost: chosen.estimatedTripCost,
        costPerPerson: Math.round(prev.budget / numTravelers),
        groupRegret: metrics.groupRegret,
        previousGroupRegret: prevRegret,
        fairnessGap: metrics.fairnessGap,
        fairnessLabel: metrics.fairnessLabel,
        travelerScores: chosen.travelerScores,
      };

      try {
        localStorage.setItem(`atlas_unified_plan_v2_${tripId}`, JSON.stringify(updated));
      } catch {
        /* ignore */
      }

      return updated;
    });

    toast({
      title: `Candidate Applied: ${preset === "premium" ? "Experience" : preset.charAt(0).toUpperCase() + preset.slice(1)} Plan`,
      description: `Switched itinerary activities and recalculated Least Misery & regret metrics.`,
    });
  };

  // ── Slider Preference Handlers ──────────────────────────────────────────────
  const handleBudgetSlider = (newBudget: number) => {
    if (!isOrganizer) return;
    setItineraryState((prev) => {
      const numTravelers = Math.max(1, prev.travelerScores.length);
      const newScores = recalculateJoinedScores(prev.travelerScores, {
        vegVsNonVeg: prev.vegVsNonVeg,
        relaxVsAdventure: prev.relaxVsAdventure,
        cultureVsScenery: prev.cultureVsScenery,
        preset: prev.preset,
        detailedDays: prev.detailedDays,
        groupBudget: newBudget,
        fallbackTotalCost: prev.totalCost,
      });
      const metrics = computeGroupRegretMetrics(newScores, memberVoiceWeights);
      return {
        ...prev,
        budget: newBudget,
        costPerPerson: Math.round(newBudget / numTravelers),
        travelerScores: newScores,
        groupRegret: metrics.groupRegret,
        fairnessGap: metrics.fairnessGap,
        fairnessLabel: metrics.fairnessLabel,
      };
    });
  };

  const handleSetOwnBudget = async (memberName: string, limit: number | null) => {
    const nextBudgets = {
      ...individualBudgets,
      [memberName]: limit,
      [memberName.toLowerCase()]: limit,
    };
    setIndividualBudgets(nextBudgets);
    try {
      localStorage.setItem(`atlas_individual_budgets_${tripId}`, JSON.stringify(nextBudgets));
    } catch {
      /* ignore */
    }
    setItineraryState((prev) => {
      const updatedScores = recalculateJoinedScores(prev.travelerScores, {
        vegVsNonVeg: prev.vegVsNonVeg,
        relaxVsAdventure: prev.relaxVsAdventure,
        cultureVsScenery: prev.cultureVsScenery,
        preset: prev.preset,
        detailedDays: prev.detailedDays,
        groupBudget: prev.budget,
        fallbackTotalCost: prev.totalCost,
        budgetsOverride: nextBudgets,
      });
      const metrics = computeGroupRegretMetrics(updatedScores, memberVoiceWeights);
      return {
        ...prev,
        travelerScores: updatedScores,
        groupRegret: metrics.groupRegret,
        fairnessGap: metrics.fairnessGap,
        fairnessLabel: metrics.fairnessLabel,
      };
    });

    // Persist to Supabase & broadcast immediately to all connected members
    try {
      const channel = supabase.channel(`trip-budgets-${tripId}`);
      await channel.send({
        type: "broadcast",
        event: "budget_updated",
        payload: { tripId, memberName, userId: user?.id, limit },
      });

      const targetItinId = activeItineraryId;
      const itinQuery = targetItinId
        ? supabase.from("itineraries").select("id, cost_breakdown").eq("id", targetItinId).maybeSingle()
        : supabase
            .from("itineraries")
            .select("id, cost_breakdown")
            .eq("trip_id", tripId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

      const { data: activeItin } = await itinQuery;
      if (activeItin?.id) {
        const cb = (activeItin.cost_breakdown as Record<string, any>) || {};
        const nextMemberBudgets = {
          ...(cb.member_budgets || {}),
          [memberName]: limit,
          [memberName.toLowerCase()]: limit,
          ...(user?.id ? { [user.id]: limit } : {}),
        };
        await supabase
          .from("itineraries")
          .update({ cost_breakdown: { ...cb, member_budgets: nextMemberBudgets } as any })
          .eq("id", activeItin.id);
      }
    } catch {
      /* ignore */
    }

    toast({
      title: limit !== null ? "Personal budget limit saved" : "Personal budget cleared",
      description:
        limit !== null
          ? `${memberName}'s individual spending limit set to ${formatCurrency(limit, country)}.`
          : `${memberName}'s individual spending limit marked as Pending.`,
    });
  };

  const handleRelaxSlider = (val: number) => {
    setItineraryState((prev) => {
      const newScores = recalculateJoinedScores(prev.travelerScores, {
        vegVsNonVeg: prev.vegVsNonVeg,
        relaxVsAdventure: val,
        cultureVsScenery: prev.cultureVsScenery,
        preset: prev.preset,
        detailedDays: prev.detailedDays,
        groupBudget: prev.budget,
        fallbackTotalCost: prev.totalCost,
      });
      const metrics = computeGroupRegretMetrics(newScores, memberVoiceWeights);
      return {
        ...prev,
        relaxVsAdventure: val,
        travelerScores: newScores,
        groupRegret: metrics.groupRegret,
        previousGroupRegret: prev.groupRegret,
        fairnessGap: metrics.fairnessGap,
        fairnessLabel: metrics.fairnessLabel,
      };
    });
  };

  const handleVegSlider = (val: number) => {
    setItineraryState((prev) => {
      const newScores = recalculateJoinedScores(prev.travelerScores, {
        vegVsNonVeg: val,
        relaxVsAdventure: prev.relaxVsAdventure,
        cultureVsScenery: prev.cultureVsScenery,
        preset: prev.preset,
        detailedDays: prev.detailedDays,
        groupBudget: prev.budget,
        fallbackTotalCost: prev.totalCost,
      });
      const metrics = computeGroupRegretMetrics(newScores, memberVoiceWeights);
      return {
        ...prev,
        vegVsNonVeg: val,
        travelerScores: newScores,
        groupRegret: metrics.groupRegret,
        previousGroupRegret: prev.groupRegret,
        fairnessGap: metrics.fairnessGap,
        fairnessLabel: metrics.fairnessLabel,
      };
    });
  };

  const handleCultureSlider = (val: number) => {
    setItineraryState((prev) => {
      const newScores = recalculateJoinedScores(prev.travelerScores, {
        vegVsNonVeg: prev.vegVsNonVeg,
        relaxVsAdventure: prev.relaxVsAdventure,
        cultureVsScenery: val,
        preset: prev.preset,
        detailedDays: prev.detailedDays,
        groupBudget: prev.budget,
        fallbackTotalCost: prev.totalCost,
      });
      const metrics = computeGroupRegretMetrics(newScores, memberVoiceWeights);
      return {
        ...prev,
        cultureVsScenery: val,
        travelerScores: newScores,
        groupRegret: metrics.groupRegret,
        previousGroupRegret: prev.groupRegret,
        fairnessGap: metrics.fairnessGap,
        fairnessLabel: metrics.fairnessLabel,
      };
    });
  };

  // ── Individual Traveler Voice & Preference Weight Customizer ────────────────
  const handleIndividualWeightChange = (travelerName: string, deltaWeight: number) => {
    const key = travelerName.toLowerCase();
    const currentVoice = memberVoiceWeights[travelerName] ?? memberVoiceWeights[key] ?? 1.0;
    const nextVoice = Math.max(0.5, Math.min(2.0, Number((currentVoice + deltaWeight * 0.25).toFixed(2))));
    const nextVoiceWeights = {
      ...memberVoiceWeights,
      [travelerName]: nextVoice,
      [key]: nextVoice,
    };
    setMemberVoiceWeights(nextVoiceWeights);

    const prevDim = memberDimensionWeights[travelerName] ?? memberDimensionWeights[key] ?? {};
    const currentFoodW = prevDim.food ?? 0.25;
    const currentThemeW = prevDim.theme ?? 0.25;
    const nextDim = {
      food: Math.max(0.1, Math.min(0.55, Number((currentFoodW + deltaWeight * 0.05).toFixed(2)))),
      theme: Math.max(0.1, Math.min(0.55, Number((currentThemeW + deltaWeight * 0.05).toFixed(2)))),
      pace: prevDim.pace ?? 0.25,
      budget: prevDim.budget ?? 0.25,
    };
    const nextDimWeights = {
      ...memberDimensionWeights,
      [travelerName]: nextDim,
      [key]: nextDim,
    };
    setMemberDimensionWeights(nextDimWeights);

    setItineraryState((prev) => {
      const updatedScores = recalculateJoinedScores(prev.travelerScores, {
        vegVsNonVeg: prev.vegVsNonVeg,
        relaxVsAdventure: prev.relaxVsAdventure,
        cultureVsScenery: prev.cultureVsScenery,
        preset: prev.preset,
        detailedDays: prev.detailedDays,
        groupBudget: prev.budget,
        fallbackTotalCost: prev.totalCost,
        dimensionWeightsOverride: nextDimWeights,
      });

      const metrics = computeGroupRegretMetrics(updatedScores, nextVoiceWeights);

      return {
        ...prev,
        voiceWeightMode: "custom",
        travelerScores: updatedScores,
        groupRegret: metrics.groupRegret,
        fairnessGap: metrics.fairnessGap,
        fairnessLabel: metrics.fairnessLabel,
      };
    });
  };

  const handleResetVoiceWeights = () => {
    setMemberVoiceWeights({});
    setMemberDimensionWeights({});
    setItineraryState((prev) => {
      const updatedScores = recalculateJoinedScores(prev.travelerScores, {
        vegVsNonVeg: prev.vegVsNonVeg,
        relaxVsAdventure: prev.relaxVsAdventure,
        cultureVsScenery: prev.cultureVsScenery,
        preset: prev.preset,
        detailedDays: prev.detailedDays,
        groupBudget: prev.budget,
        fallbackTotalCost: prev.totalCost,
        dimensionWeightsOverride: {},
      });
      const metrics = computeGroupRegretMetrics(updatedScores, {});
      return {
        ...prev,
        voiceWeightMode: "equal",
        travelerScores: updatedScores,
        groupRegret: metrics.groupRegret,
        fairnessGap: metrics.fairnessGap,
        fairnessLabel: metrics.fairnessLabel,
      };
    });
  };

  // ── Activity Swap Preview, Revalidation & Organiser Confirmation ────────────
  const handleRequestSwap = (
    dayIdx: number,
    targetActId: string,
    swapOption: ActivitySwapOption
  ) => {
    const evalRes = evaluateActivitySwap({
      detailedDays: itineraryState.detailedDays,
      dayIdx,
      targetActivityId: targetActId,
      swapOption,
      travelerRoster: visibleTravelerScores,
      memberProfiles: resolvedGroupSummary?.members || [],
      groupBudget: itineraryState.budget,
      vegVsNonVeg: itineraryState.vegVsNonVeg,
      relaxVsAdventure: itineraryState.relaxVsAdventure,
      cultureVsScenery: itineraryState.cultureVsScenery,
      preset: itineraryState.preset,
      individualBudgets,
      costSharingMode,
      voiceWeights: memberVoiceWeights,
      dimensionWeightsByMember: memberDimensionWeights,
      groupPriorities: resolvedGroupSummary?.savedPriorities,
    });
    if (evalRes) {
      setPendingSwapConfirmation(evalRes);
      setOpenPanels((prev) => ({ ...prev, swaps: true }));
      setTimeout(() => {
        swapPreviewRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      }, 50);
    }
  };

  const handleConfirmPendingSwap = () => {
    if (!pendingSwapConfirmation) return;
    if (!isOrganizer) {
      toast({
        title: "Organiser approval required",
        description: "Only the trip organiser can confirm and modify the itinerary.",
        variant: "destructive",
      });
      return;
    }
    if (!pendingSwapConfirmation.revalidation.isFeasible) {
      toast({
        title: "Swap blocked by hard feasibility constraint",
        description:
          pendingSwapConfirmation.revalidation.hardFailures[0] ||
          "This swap violates a hard dietary, timing, opening-hour, or group budget constraint.",
        variant: "destructive",
      });
      return;
    }

    const evalRes = pendingSwapConfirmation;
    setItineraryState((prev) => {
      const metrics = computeGroupRegretMetrics(
        evalRes.updatedTravelerScores,
        memberVoiceWeights
      );
      const numTravelers = Math.max(1, evalRes.updatedTravelerScores.length);
      const updated: UnifiedItineraryState = {
        ...prev,
        detailedDays: evalRes.swappedDays,
        travelerScores: evalRes.updatedTravelerScores,
        totalCost: evalRes.afterEstimatedCost,
        costPerPerson: Math.round(prev.budget / numTravelers),
        groupRegret: metrics.groupRegret,
        previousGroupRegret: prev.groupRegret,
        fairnessGap: metrics.fairnessGap,
        fairnessLabel: metrics.fairnessLabel,
      };
      try {
        localStorage.setItem(`atlas_unified_plan_v2_${tripId}`, JSON.stringify(updated));
      } catch {
        /* ignore */
      }
      return updated;
    });
    setBaseDetailedDays(evalRes.swappedDays);
    setPendingSwapConfirmation(null);
    setExpandedActivityId(null);

    toast({
      title: "Activity Swapped & Revalidated! 🔄",
      description: `${evalRes.newActivityName} confirmed on Day ${evalRes.dayNumber}. Max regret: ${evalRes.afterMaxRegret}%, Avg regret: ${evalRes.afterAvgRegret}%.`,
    });
  };

  // ── Apply Fix Fairness Suggestion (Opens preview for organiser confirmation) ─
  const handleApplyFairnessSuggestion = () => {
    if (bestFairnessSwap) {
      setPendingSwapConfirmation(bestFairnessSwap);
      setOpenPanels((prev) => ({ ...prev, swaps: true }));
      setTimeout(() => {
        swapPreviewRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      }, 50);
      return;
    }
    toast({
      title: "No feasible fairness improvement found",
      description: "Current itinerary already satisfies constraints with lowest available regret.",
    });
  };

  // ── Apply Complete Unified Plan (Confirm to Database & Timeline) ────────────
  const handleApplyThisPlan = async () => {
    setApplying(true);
    try {
      let itId = activeItineraryId;

      if (!itId && user) {
        try {
          const { data: newIt } = await supabase
            .from("itineraries")
            .insert({
              trip_id: tripId,
              created_by: user.id,
              version: 1,
              variant_id: "unified",
            })
            .select("id")
            .single();
          if (newIt?.id) itId = newIt.id;
        } catch (e) {
          console.warn("Supabase itinerary fallback:", e);
        }
      }

      if (!itId) {
        itId = `itinerary-${tripId}-${Date.now()}`;
      }

      // Flatten all activities across days
      const allActivitiesToSave: any[] = [];
      itineraryState.detailedDays.forEach((d) => {
        d.activities.forEach((act, actIdx) => {
          allActivitiesToSave.push({
            id: act.id || `act-d${d.dayNumber}-${actIdx}-${Date.now()}`,
            itinerary_id: itId as string,
            name: act.name,
            description: act.description ?? null,
            location_name: act.location_name ?? null,
            start_time: act.start_time,
            end_time: act.end_time,
            category: act.category ?? "attraction",
            cost: act.cost ?? 0,
            estimated_steps: 2500,
            review_score: act.rating ?? 4.5,
            priority: actIdx + 1,
            notes: act.tipNote ?? null,
            status: "pending",
          });
        });
      });

      const updatedItinerary = {
        id: itId,
        trip_id: tripId,
        variant_id: "unified",
        regret_score: itineraryState.groupRegret / 100,
        cost_breakdown: {
          total: itineraryState.totalCost,
          variant: "unified",
          travelers: itineraryState.travelerScores.length,
          member_count: itineraryState.travelerScores.length,
        },
      };

      // 1. Update React Query Cache
      queryClient.setQueryData(["activities", itId], allActivitiesToSave);
      if (activeItineraryId && activeItineraryId !== itId) {
        queryClient.setQueryData(["activities", activeItineraryId], allActivitiesToSave);
      }
      queryClient.setQueryData(["itineraries", tripId], (old: any) => {
        if (!Array.isArray(old) || old.length === 0) return [updatedItinerary];
        return [{ ...old[0], ...updatedItinerary }, ...old.slice(1)];
      });

      // 2. Persist to localStorage
      try {
        localStorage.setItem(`atlas_applied_activities_${tripId}`, JSON.stringify(allActivitiesToSave));
        localStorage.setItem(`atlas_applied_itinerary_${tripId}`, JSON.stringify(updatedItinerary));
        localStorage.setItem(`atlas_unified_plan_v2_${tripId}`, JSON.stringify(itineraryState));
      } catch {
        /* ignore */
      }

      // 3. Persist to IndexedDB offline storage
      try {
        await saveTripOffline({
          tripId,
          trip: { id: tripId, destination },
          itineraries: [updatedItinerary],
          activities: allActivitiesToSave,
          savedAt: Date.now(),
          tilesCached: false,
        });
      } catch {
        /* ignore */
      }

      // 4. Notify parent component
      onPlanApplied?.(
        {
          variant: "unified",
          label: itineraryState.title,
          total_cost: itineraryState.totalCost,
          regret_score: itineraryState.groupRegret / 100,
          activities: allActivitiesToSave,
        },
        allActivitiesToSave,
        updatedItinerary
      );

      // 5. Background Supabase sync
      if (user) {
        (async () => {
          try {
            await supabase.from("activities").delete().eq("itinerary_id", itId);
            await supabase.from("activities").insert(allActivitiesToSave);
            await supabase
              .from("itineraries")
              .update({
                variant_id: "unified",
                regret_score: itineraryState.groupRegret / 100,
                cost_breakdown: updatedItinerary.cost_breakdown,
              })
              .eq("id", itId);
            queryClient.invalidateQueries({ queryKey: ["itineraries", tripId] });
            queryClient.invalidateQueries({ queryKey: ["activities"] });
          } catch (err) {
            console.warn("Background Supabase sync:", err);
          }
        })();
      }

      // Smooth scroll to timeline
      setTimeout(() => {
        const el = document.getElementById("itinerary-timeline");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);

      toast({
        title: "Plan Applied! 🎉",
        description: `Confirmed unified plan with ${allActivitiesToSave.length} curated activities across ${itineraryState.detailedDays.length} days.`,
      });
    } catch (err: any) {
      toast({
        title: "Failed to apply plan",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setApplying(false);
    }
  };

  // Helper text labels
  const relaxLabel =
    itineraryState.relaxVsAdventure === 1
      ? "Mostly relax"
      : itineraryState.relaxVsAdventure === 2
        ? "Balanced"
        : "Adventure-led";

  const vegLabel =
    itineraryState.vegVsNonVeg === 1
      ? "Strict Veg/Jain"
      : itineraryState.vegVsNonVeg === 2
        ? "Balanced"
        : "Non-veg & Meat";

  const cultureLabel =
    itineraryState.cultureVsScenery === 1
      ? "Culture-led"
      : itineraryState.cultureVsScenery === 2
        ? "Balanced"
        : "Scenic & Nature";

  const visibleTravelerScores = useMemo(
    () =>
      itineraryState.travelerScores.filter(
        (score) =>
          !score.name.toLowerCase().includes("riya") &&
          !score.name.toLowerCase().includes("arjun")
      ),
    [itineraryState.travelerScores]
  );

  const groupMetrics = useMemo(
    () => computeGroupRegretMetrics(visibleTravelerScores, memberVoiceWeights),
    [visibleTravelerScores, memberVoiceWeights]
  );

  const estimatedTripCost = useMemo(
    () =>
      calculateEstimatedTripCost(
        itineraryState.detailedDays,
        itineraryState.totalCost,
        Math.max(1, visibleTravelerScores.length)
      ),
    [itineraryState.detailedDays, itineraryState.totalCost, visibleTravelerScores.length]
  );

  const budgetSummary = useMemo(
    () =>
      computeTripBudgetSummary({
        groupBudget: itineraryState.budget,
        estimatedTripCost,
        travelerScores: visibleTravelerScores,
        individualBudgets,
        detailedDays: itineraryState.detailedDays,
        costSharingMode,
      }),
    [
      itineraryState.budget,
      estimatedTripCost,
      visibleTravelerScores,
      individualBudgets,
      itineraryState.detailedDays,
      costSharingMode,
    ]
  );

  const leastMiseryResult = useMemo(() => {
    const candidates = generateThreeCandidateItineraries(
      baseDetailedDays,
      itineraryState.relaxVsAdventure
    );
    return evaluateAndSelectLeastMisery({
      candidates,
      travelerRoster: visibleTravelerScores,
      memberProfiles: resolvedGroupSummary?.members || [],
      groupBudget: itineraryState.budget,
      vegVsNonVeg: itineraryState.vegVsNonVeg,
      cultureVsScenery: itineraryState.cultureVsScenery,
      relaxVsAdventure: itineraryState.relaxVsAdventure,
      individualBudgets,
      costSharingMode,
      voiceWeights: memberVoiceWeights,
      dimensionWeightsByMember: memberDimensionWeights,
      groupPriorities: resolvedGroupSummary?.savedPriorities,
    });
  }, [
    baseDetailedDays,
    visibleTravelerScores,
    resolvedGroupSummary,
    itineraryState.budget,
    itineraryState.vegVsNonVeg,
    itineraryState.cultureVsScenery,
    itineraryState.relaxVsAdventure,
    individualBudgets,
    costSharingMode,
    memberVoiceWeights,
    memberDimensionWeights,
  ]);

  const bestFairnessSwap = useMemo(
    () =>
      findBestFairnessSwap({
        detailedDays: itineraryState.detailedDays,
        travelerRoster: visibleTravelerScores,
        memberProfiles: resolvedGroupSummary?.members || [],
        groupBudget: itineraryState.budget,
        vegVsNonVeg: itineraryState.vegVsNonVeg,
        relaxVsAdventure: itineraryState.relaxVsAdventure,
        cultureVsScenery: itineraryState.cultureVsScenery,
        preset: itineraryState.preset,
        individualBudgets,
        costSharingMode,
        voiceWeights: memberVoiceWeights,
        dimensionWeightsByMember: memberDimensionWeights,
        groupPriorities: resolvedGroupSummary?.savedPriorities,
      }),
    [
      itineraryState.detailedDays,
      visibleTravelerScores,
      resolvedGroupSummary,
      itineraryState.budget,
      itineraryState.vegVsNonVeg,
      itineraryState.relaxVsAdventure,
      itineraryState.cultureVsScenery,
      itineraryState.preset,
      individualBudgets,
      costSharingMode,
      memberVoiceWeights,
      memberDimensionWeights,
    ]
  );

  const groupBudgetSliderMax = Math.max(
    500000,
    Math.ceil((itineraryState.budget * 1.5) / 10000) * 10000
  );

  const budgetUsagePct =
    budgetSummary.groupBudget > 0
      ? Math.min(100, Math.round((budgetSummary.estimatedTripCost / budgetSummary.groupBudget) * 100))
      : 0;

  const memberRegretBreakdowns = useMemo(() => {
    const memberProfilesList = resolvedGroupSummary?.members || [];
    return visibleTravelerScores
      .filter((s) => s.isJoined !== false && typeof s.regretScore === "number")
      .map((s) => {
        const matchedProfile = memberProfilesList.find(
          (m) =>
            m.name.toLowerCase() === s.name.toLowerCase() ||
            m.name.toLowerCase().split(" ")[0] === s.name.toLowerCase().split(" ")[0]
        );
        const mb = budgetSummary.memberBudgets.find(
          (m) => m.name.toLowerCase() === s.name.toLowerCase()
        );
        const dimWeights =
          memberDimensionWeights[s.name] ?? memberDimensionWeights[s.name.toLowerCase()];
        const breakdown = calculateJoinedMemberRegret(matchedProfile, {
          vegVsNonVeg: itineraryState.vegVsNonVeg,
          relaxVsAdventure: itineraryState.relaxVsAdventure,
          cultureVsScenery: itineraryState.cultureVsScenery,
          preset: itineraryState.preset,
          allocatedSharePerMember:
            mb?.allocatedShare ?? budgetSummary.allocatedSharePerMember,
          individualBudget: mb?.individualBudget ?? s.individualBudget,
          detailedDays: itineraryState.detailedDays,
          dimensionWeights: dimWeights,
          groupPriorities: resolvedGroupSummary?.savedPriorities,
        });
        return {
          name: s.name,
          allocatedShare: mb?.allocatedShare ?? budgetSummary.allocatedSharePerMember,
          individualBudget: mb?.individualBudget ?? s.individualBudget,
          voiceWeight:
            memberVoiceWeights[s.name] ?? memberVoiceWeights[s.name.toLowerCase()] ?? 1.0,
          breakdown,
        };
      });
  }, [
    visibleTravelerScores,
    resolvedGroupSummary,
    budgetSummary,
    memberDimensionWeights,
    memberVoiceWeights,
    itineraryState.vegVsNonVeg,
    itineraryState.relaxVsAdventure,
    itineraryState.cultureVsScenery,
    itineraryState.preset,
    itineraryState.detailedDays,
  ]);

  const handleCostSharingModeChange = (nextMode: CostSharingMode) => {
    setCostSharingMode(nextMode);
    setItineraryState((prev) => {
      const newScores = recalculateJoinedScores(prev.travelerScores, {
        vegVsNonVeg: prev.vegVsNonVeg,
        relaxVsAdventure: prev.relaxVsAdventure,
        cultureVsScenery: prev.cultureVsScenery,
        preset: prev.preset,
        detailedDays: prev.detailedDays,
        groupBudget: prev.budget,
        fallbackTotalCost: prev.totalCost,
        costSharingModeOverride: nextMode,
      });
      const metrics = computeGroupRegretMetrics(newScores, memberVoiceWeights);
      return {
        ...prev,
        travelerScores: newScores,
        groupRegret: metrics.groupRegret,
        fairnessGap: metrics.fairnessGap,
        fairnessLabel: metrics.fairnessLabel,
      };
    });
  };

  const pendingMemberCount = Math.max(0, groupMetrics.totalCount - groupMetrics.joinedCount);
  const recommendedWinner = leastMiseryResult.winner;
  const isRecommendedActive = itineraryState.preset === recommendedWinner.variant;
  const pendingMemberNames = visibleTravelerScores
    .filter((s) => s.isJoined === false || typeof s.regretScore !== "number")
    .map((s) => s.name);

  return (
    <div className="bg-[#fbf7f4] text-[#1a1715] rounded-3xl p-4 sm:p-6 md:p-7 border border-[#ede3dc] shadow-sm mb-8 transition-all">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-[#ede3dc]">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1a1715]">
            {itineraryState.title}
          </h2>
          <p className="text-xs sm:text-sm text-[#736b63] mt-0.5 font-medium">
            {cleanDestination} · {itineraryState.detailedDays.length} days · Interactive Group Fairness Planner
          </p>
        </div>

        <span className="self-start sm:self-center inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white border border-[#ede3dc] text-[#1a1715]">
          <span className="w-2 h-2 rounded-full bg-[#15803d]" />
          Active: {itineraryState.preset === "premium" ? "Experience" : itineraryState.preset.charAt(0).toUpperCase() + itineraryState.preset.slice(1)} Plan
        </span>
      </div>

      {/* ── Primary 4-Section Dashboard ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* A. TRIP OVERVIEW */}
        <section
          aria-label="Trip Overview"
          className="lg:col-span-6 bg-white rounded-2xl p-5 border border-[#ede3dc] flex flex-col justify-between space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#736b63]">
              A. Trip Overview
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  budgetSummary.remainingBudget >= 0
                    ? "bg-emerald-50 text-[#15803d]"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {budgetSummary.remainingBudget >= 0 ? "Under group ceiling" : "Over group ceiling"}
              </span>
              {budgetSummary.overallIndividualStatus === "Exceeds limit" && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-[#b45309]">
                  Individual limit exceeded
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-[#fbf7f4] min-w-0">
              <span className="text-[11px] font-medium text-[#736b63] block">
                Group budget
              </span>
              <span className="text-lg font-bold text-[#1a1715] mt-0.5 block break-words">
                {formatCurrency(budgetSummary.groupBudget, country, { hideDecimals: true })}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#fbf7f4] min-w-0">
              <span className="text-[11px] font-medium text-[#736b63] block">
                Estimated trip cost
              </span>
              <span className="text-lg font-bold text-[#1a1715] mt-0.5 block break-words">
                {formatCurrency(budgetSummary.estimatedTripCost, country, { hideDecimals: true })}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#fbf7f4] min-w-0">
              <span className="text-[11px] font-medium text-[#736b63] block">
                Remaining budget
              </span>
              <span
                className={`text-lg font-bold mt-0.5 block break-words ${
                  budgetSummary.remainingBudget >= 0 ? "text-[#15803d]" : "text-[#c84424]"
                }`}
              >
                {budgetSummary.remainingBudget >= 0
                  ? formatCurrency(budgetSummary.remainingBudget, country, { hideDecimals: true })
                  : `−${formatCurrency(Math.abs(budgetSummary.remainingBudget), country, { hideDecimals: true })}`}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-[#736b63]">Budget usage</span>
              <span className="font-semibold text-[#1a1715]">{budgetUsagePct}% used</span>
            </div>
            <Progress
              aria-label="Budget usage"
              value={budgetUsagePct}
              className={`h-2 bg-[#f0dfd5] ${
                budgetSummary.remainingBudget < 0
                  ? "[&>div]:bg-[#c84424]"
                  : budgetUsagePct >= 85
                    ? "[&>div]:bg-[#d97706]"
                    : "[&>div]:bg-[#15803d]"
              }`}
            />
          </div>

          <div className="pt-2 border-t border-[#f3ece7] space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="group-budget-slider" className="font-medium text-[#736b63]">
                Organiser budget ceiling
              </label>
              {!isOrganizer && (
                <button
                  type="button"
                  onClick={() =>
                    toast({
                      title: "Budget suggestion sent",
                      description: "Only the trip organiser can directly change the group budget.",
                    })
                  }
                  className="text-[11px] font-semibold text-[#c84424] hover:underline"
                >
                  Suggest change
                </button>
              )}
            </div>
            <input
              id="group-budget-slider"
              aria-label="Group budget"
              type="range"
              min={30000}
              max={groupBudgetSliderMax}
              step={5000}
              disabled={!isOrganizer}
              value={itineraryState.budget}
              onChange={(e) => handleBudgetSlider(Number(e.target.value))}
              className={`w-full h-2 bg-[#f0ded5] rounded-lg appearance-none accent-[#c84424] ${
                isOrganizer ? "cursor-pointer" : "cursor-not-allowed opacity-60"
              }`}
            />
          </div>
        </section>

        {/* B. GROUP PREFERENCES */}
        <section
          aria-label="Group Preferences"
          className="lg:col-span-6 bg-white rounded-2xl p-5 border border-[#ede3dc] flex flex-col justify-between space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#736b63]">
              B. Group Preferences
            </h3>
            <span className="text-[11px] font-medium text-[#736b63]">
              Live Preference Updates
            </span>
          </div>

          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="relax-slider" className="font-semibold text-[#1a1715]">
                  Relax vs Adventure
                </label>
                <span className="text-[#736b63] font-medium">{relaxLabel}</span>
              </div>
              <input
                id="relax-slider"
                aria-label="Relax vs Adventure"
                type="range"
                min={1}
                max={3}
                step={1}
                value={itineraryState.relaxVsAdventure}
                onChange={(e) => handleRelaxSlider(Number(e.target.value))}
                className="w-full h-2 bg-[#f0ded5] rounded-lg appearance-none cursor-pointer accent-[#c84424]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="veg-slider" className="font-semibold text-[#1a1715]">
                  Veg vs Non-veg
                </label>
                <span className="text-[#736b63] font-medium">{vegLabel}</span>
              </div>
              <input
                id="veg-slider"
                aria-label="Veg vs Non-veg"
                type="range"
                min={1}
                max={3}
                step={1}
                value={itineraryState.vegVsNonVeg}
                onChange={(e) => handleVegSlider(Number(e.target.value))}
                className="w-full h-2 bg-[#f0ded5] rounded-lg appearance-none cursor-pointer accent-[#c84424]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="culture-slider" className="font-semibold text-[#1a1715]">
                  Culture vs Scenery
                </label>
                <span className="text-[#736b63] font-medium">{cultureLabel}</span>
              </div>
              <input
                id="culture-slider"
                aria-label="Culture vs Scenery"
                type="range"
                min={1}
                max={3}
                step={1}
                value={itineraryState.cultureVsScenery}
                onChange={(e) => handleCultureSlider(Number(e.target.value))}
                className="w-full h-2 bg-[#f0ded5] rounded-lg appearance-none cursor-pointer accent-[#c84424]"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#f3ece7] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1a1715]">
                Group decision preference
              </span>
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#fbf7f4] border border-[#ede3dc]">
                <button
                  type="button"
                  onClick={handleResetVoiceWeights}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    itineraryState.voiceWeightMode === "equal"
                      ? "bg-white text-[#1a1715] shadow-2xs"
                      : "text-[#736b63] hover:text-[#1a1715]"
                  }`}
                >
                  Equal voice
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setItineraryState((prev) => ({ ...prev, voiceWeightMode: "custom" }));
                    setOpenPanels((prev) => ({ ...prev, regretDetails: true }));
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    itineraryState.voiceWeightMode === "custom"
                      ? "bg-white text-[#c84424] shadow-2xs"
                      : "text-[#736b63] hover:text-[#1a1715]"
                  }`}
                >
                  Custom priority
                </button>
              </div>
            </div>

            {itineraryState.voiceWeightMode === "custom" && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {visibleTravelerScores
                  .filter((ts) => ts.isJoined !== false && typeof ts.regretScore === "number")
                  .map((ts) => {
                    const weightVal =
                      memberVoiceWeights[ts.name] ?? memberVoiceWeights[ts.name.toLowerCase()] ?? 1.0;
                    return (
                      <div
                        key={ts.name}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#fbf7f4] border border-[#ede3dc] text-[11px]"
                      >
                        <span className="font-semibold text-[#1a1715]">{ts.name.split(" ")[0]}</span>
                        <span className="text-[#736b63]">{weightVal.toFixed(2)}x</span>
                        <button
                          type="button"
                          onClick={() => handleIndividualWeightChange(ts.name, 1)}
                          aria-label={`Prioritize ${ts.name}`}
                          className="px-1 rounded bg-white border border-[#ede3dc] font-bold text-[#15803d] hover:bg-emerald-50 cursor-pointer"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => handleIndividualWeightChange(ts.name, -1)}
                          aria-label={`Soften ${ts.name}`}
                          className="px-1 rounded bg-white border border-[#ede3dc] font-bold text-[#736b63] hover:bg-neutral-100 cursor-pointer"
                        >
                          −
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </section>

        {/* C. GROUP SATISFACTION */}
        <section
          aria-label="Group Satisfaction"
          className="lg:col-span-7 bg-white rounded-2xl p-5 border border-[#ede3dc] flex flex-col justify-between space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#736b63]">
              C. Group Satisfaction
            </h3>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                groupMetrics.isProvisional
                  ? "bg-amber-50 text-[#b45309]"
                  : "bg-emerald-50 text-[#15803d]"
              }`}
            >
              {groupMetrics.joinedCount} joined · {pendingMemberCount} pending ·{" "}
              {groupMetrics.isProvisional ? "Provisional" : "Final"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-[#fbf7f4]">
              <span className="text-[11px] font-medium text-[#736b63] block">
                Average Satisfaction
              </span>
              <span className="text-2xl font-bold text-[#15803d] mt-0.5 block">
                {Math.max(0, 100 - groupMetrics.groupRegret)}%
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#fbf7f4]">
              <span className="text-[11px] font-medium text-[#736b63] block">
                Fairness Difference
              </span>
              <span className="text-2xl font-bold text-[#1a1715] mt-0.5 block">
                {groupMetrics.fairnessGap} {groupMetrics.fairnessGap === 1 ? "point" : "points"}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-[#fbf7f4]">
              <span className="text-[11px] font-medium text-[#736b63] block">
                Plan Status
              </span>
              <span
                className={`text-lg sm:text-xl font-bold mt-1 block ${
                  isRecommendedActive && recommendedWinner.isFeasible
                    ? "text-[#15803d]"
                    : recommendedWinner.isFeasible
                      ? "text-[#b45309]"
                      : "text-[#c84424]"
                }`}
              >
                {isRecommendedActive && recommendedWinner.isFeasible
                  ? "Fairest Plan"
                  : recommendedWinner.isFeasible
                    ? "Alternative Plan"
                    : "Needs Review"}
              </span>
            </div>
          </div>

          <p className="text-xs text-[#736b63] leading-relaxed">
            This itinerary considers everyone&apos;s budget, food preferences, interests, and travel pace to create a balanced group experience.
          </p>

          <div className="space-y-2.5">
            {visibleTravelerScores.map((score) => {
              const isJoined = score.isJoined !== false && typeof score.regretScore === "number";
              const regretPct = isJoined ? Math.round((score.regretScore as number) * 100) : null;
              const satisfactionPct = isJoined
                ? typeof score.utility === "number"
                  ? Math.round(score.utility * 100)
                  : Math.max(0, 100 - (regretPct ?? 0))
                : null;

              return (
                <div key={score.name} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isJoined ? "bg-[#15803d]" : "bg-[#d97706]"
                        }`}
                      />
                      <span className="font-semibold text-[#1a1715] truncate">{score.name}</span>
                    </div>
                    {isJoined && satisfactionPct !== null ? (
                      <span className="font-semibold text-[#15803d] shrink-0">
                        {satisfactionPct}% satisfied
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-[#b45309] shrink-0">
                        Pending preferences
                      </span>
                    )}
                  </div>
                  <Progress
                    aria-label={`${score.name} satisfaction`}
                    value={satisfactionPct ?? 0}
                    className={`h-1.5 bg-[#f0dfd5] ${
                      !isJoined
                        ? "[&>div]:bg-[#d6cbc2]"
                        : (satisfactionPct ?? 0) >= 75
                          ? "[&>div]:bg-[#15803d]"
                          : "[&>div]:bg-[#d97706]"
                    }`}
                  />
                </div>
              );
            })}
          </div>
        </section>

        {/* D. RECOMMENDED ITINERARY */}
        <section
          aria-label="Recommended Itinerary"
          className="lg:col-span-5 bg-white rounded-2xl p-5 border border-[#ede3dc] flex flex-col justify-between space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#736b63]">
              D. Recommended Itinerary
            </h3>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                recommendedWinner.isFeasible
                  ? "bg-emerald-50 text-[#15803d]"
                  : "bg-red-50 text-red-700"
              }`}
            >
              {recommendedWinner.isFeasible
                ? "Within Budget · Fairest Plan"
                : recommendedWinner.exceedsGroupBudget
                  ? "Over Budget"
                  : "Needs Review"}
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <span className="text-lg font-bold text-[#1a1715] block">
                {recommendedWinner.label}
              </span>
              <p className="text-xs text-[#736b63] mt-1 leading-relaxed">
                {leastMiseryResult.allInfeasible
                  ? `${recommendedWinner.label} selected as closest fallback because all candidates currently violate a constraint.`
                  : `${recommendedWinner.label} creates the highest minimum satisfaction across all joined travelers.`}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-2.5 rounded-xl bg-[#fbf7f4]">
                <span className="text-[10px] font-medium text-[#736b63] block">
                  Estimated cost
                </span>
                <span className="text-sm font-bold text-[#1a1715] mt-0.5 block">
                  {formatCurrency(recommendedWinner.estimatedTripCost, country, { hideDecimals: true })}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#fbf7f4]">
                <span className="text-[10px] font-medium text-[#736b63] block">
                  Avg satisfaction
                </span>
                <span className="text-sm font-bold text-[#15803d] mt-0.5 block">
                  {Math.max(0, 100 - recommendedWinner.avgRegret)}%
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#fbf7f4]">
                <span className="text-[10px] font-medium text-[#736b63] block">
                  Fairness diff
                </span>
                <span className="text-sm font-bold text-[#1a1715] mt-0.5 block">
                  {recommendedWinner.fairnessGap} {recommendedWinner.fairnessGap === 1 ? "pt" : "pts"}
                </span>
              </div>
            </div>

            {!recommendedWinner.isFeasible && recommendedWinner.infeasibilityReasons[0] && (
              <div className="p-2.5 rounded-xl bg-red-50 text-xs font-medium text-red-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{recommendedWinner.infeasibilityReasons[0]}</span>
              </div>
            )}

            {leastMiseryResult.distinctCandidateNote && (
              <p className="text-[11px] font-medium text-[#b45309]">
                {leastMiseryResult.distinctCandidateNote}
              </p>
            )}
          </div>

          <div className="pt-2">
            {isRecommendedActive ? (
              <button
                type="button"
                disabled
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 text-[#15803d] border border-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Recommended plan active</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handlePresetChange(recommendedWinner.variant)}
                className="w-full py-2.5 px-4 rounded-xl bg-[#c84424] hover:bg-[#b03a1d] text-white text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>Apply recommended plan</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </section>
      </div>

      {/* ── Expandable Advanced Panels ── */}
      <div className="mt-5 space-y-2.5">
        {/* 1. Individual Budgets & Member Allocations */}
        <Collapsible
          open={openPanels.budgets}
          onOpenChange={(open) => setOpenPanels((prev) => ({ ...prev, budgets: open }))}
          className="bg-white rounded-2xl border border-[#ede3dc] overflow-hidden"
        >
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#fdfaf8] transition-colors cursor-pointer"
            >
              <div>
                <span className="text-sm font-bold text-[#1a1715] block">
                  Individual budgets &amp; member allocations
                </span>
                <span className="text-xs text-[#736b63]">
                  Personal spending limits, shared vs. personal splits, and limit editing
                </span>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span
                  className={`hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                    budgetSummary.overallIndividualStatus === "Exceeds limit"
                      ? "bg-red-50 text-red-700"
                      : budgetSummary.overallIndividualStatus === "Within limit"
                        ? "bg-emerald-50 text-[#15803d]"
                        : "bg-amber-50 text-[#b45309]"
                  }`}
                >
                  {costSharingMode === "equal" ? "Equal split" : "Proportional split"} ·{" "}
                  {budgetSummary.overallIndividualStatus}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-[#736b63] transition-transform duration-200 ${
                    openPanels.budgets ? "rotate-180" : ""
                  }`}
                />
              </div>
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent className="px-5 pb-5 pt-2 border-t border-[#f3ece7] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[#736b63]">
                Shared expenses:{" "}
                <strong className="text-[#1a1715]">
                  {formatCurrency(
                    budgetSummary.memberBudgets.reduce((acc, m) => acc + m.sharedExpensePortion, 0),
                    country,
                    { hideDecimals: true }
                  )}
                </strong>{" "}
                · Personal expenses:{" "}
                <strong className="text-[#1a1715]">
                  {formatCurrency(
                    budgetSummary.memberBudgets.reduce((acc, m) => acc + m.personalExpensePortion, 0),
                    country,
                    { hideDecimals: true }
                  )}
                </strong>
              </div>
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#fbf7f4] border border-[#ede3dc]">
                <button
                  type="button"
                  onClick={() => handleCostSharingModeChange("proportional_to_budget")}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    costSharingMode === "proportional_to_budget"
                      ? "bg-white text-[#1a1715] shadow-2xs"
                      : "text-[#736b63]"
                  }`}
                >
                  Proportional
                </button>
                <button
                  type="button"
                  onClick={() => handleCostSharingModeChange("equal")}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    costSharingMode === "equal"
                      ? "bg-white text-[#1a1715] shadow-2xs"
                      : "text-[#736b63]"
                  }`}
                >
                  Equal
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#ede3dc] overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#fbf7f4] text-[#736b63] text-[10px] uppercase tracking-wider">
                  <tr>
                    <th className="text-left font-bold px-3 py-2">Member</th>
                    <th className="text-right font-bold px-3 py-2">Personal Limit</th>
                    <th className="text-right font-bold px-3 py-2">Allocated Share</th>
                    <th className="text-right font-bold px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ede3dc]">
                  {budgetSummary.memberBudgets.map((mb) => {
                    const isOwnRow =
                      mb.isJoined &&
                      currentUserName &&
                      mb.name.toLowerCase().split(" ")[0] ===
                        currentUserName.toLowerCase().split(" ")[0];
                    return (
                      <tr key={mb.name} className="bg-white">
                        <td className="px-3 py-2.5 font-semibold text-[#1a1715]">
                          <div className="flex items-center gap-2">
                            <span>{mb.name}</span>
                            {isOwnRow && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOwnBudgetInput(
                                    mb.individualBudget !== null
                                      ? String(mb.individualBudget)
                                      : String(budgetSummary.averageAllocationPerTraveller)
                                  );
                                  setEditingOwnBudget(!editingOwnBudget);
                                }}
                                className="text-[11px] font-semibold text-[#c84424] hover:underline cursor-pointer"
                              >
                                {editingOwnBudget ? "Cancel" : "Edit limit"}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-[#1a1715] whitespace-nowrap">
                          {mb.individualBudget !== null
                            ? formatCurrency(mb.individualBudget, country, { hideDecimals: true })
                            : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium text-[#736b63] whitespace-nowrap">
                          {formatCurrency(mb.allocatedShare, country, { hideDecimals: true })}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {mb.individualBudget !== null ? (
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                mb.status === "Exceeds limit"
                                  ? "bg-red-100 text-red-700"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {mb.status}
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#fef3c7] text-[#b45309]">
                              Pending
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {editingOwnBudget && currentUserName && (
              <div className="p-3 rounded-xl bg-[#fbf7f4] border border-[#ede3dc] space-y-2">
                <label
                  htmlFor="own-budget-input"
                  className="text-xs font-semibold text-[#1a1715] block"
                >
                  Your spending limit ({currentUserName.split(" ")[0]})
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="own-budget-input"
                    aria-label="Personal budget limit"
                    type="number"
                    min={1000}
                    step={1000}
                    value={ownBudgetInput}
                    onChange={(e) => setOwnBudgetInput(e.target.value)}
                    className="flex-1 min-w-[140px] px-3 py-1.5 rounded-lg border border-[#ede3dc] bg-white text-xs font-bold text-[#1a1715]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = Number(ownBudgetInput);
                      if (val > 0) {
                        handleSetOwnBudget(currentUserName, val);
                        setEditingOwnBudget(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#c84424] text-white text-xs font-bold cursor-pointer"
                  >
                    Save budget
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSetOwnBudget(
                        currentUserName,
                        budgetSummary.averageAllocationPerTraveller
                      );
                      setEditingOwnBudget(false);
                    }}
                    className="text-[11px] font-semibold text-[#c84424] hover:underline cursor-pointer"
                  >
                    Use average ({formatCurrency(budgetSummary.averageAllocationPerTraveller, country, { hideDecimals: true })})
                  </button>
                </div>
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>

        {/* 2. Candidate Itinerary Comparison */}
        <Collapsible
          open={openPanels.candidates}
          onOpenChange={(open) => setOpenPanels((prev) => ({ ...prev, candidates: open }))}
          className="bg-white rounded-2xl border border-[#ede3dc] overflow-hidden"
        >
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#fdfaf8] transition-colors cursor-pointer"
            >
              <div>
                <span className="text-sm font-bold text-[#1a1715] block">
                  Compare candidate itineraries (Budget, Balanced &amp; Experience)
                </span>
                <span className="text-xs text-[#736b63]">
                  Side-by-side cost, budget fit, and group satisfaction comparison
                </span>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#fbf7f4] text-[#1a1715]">
                  Winner: {recommendedWinner.label}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-[#736b63] transition-transform duration-200 ${
                    openPanels.candidates ? "rotate-180" : ""
                  }`}
                />
              </div>
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent className="px-5 pb-5 pt-3 border-t border-[#f3ece7] space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {leastMiseryResult.evaluations.map((cand) => {
                const isWinner = cand.variant === recommendedWinner.variant;
                const isActive = cand.variant === itineraryState.preset;
                const avgSatisfaction = Math.max(0, 100 - cand.avgRegret);
                const candidateFairnessLabel =
                  cand.fairnessGap <= 5
                    ? "Balanced"
                    : cand.fairnessGap <= 10
                      ? "Slightly uneven"
                      : "Needs Improvement";
                return (
                  <div
                    key={cand.variant}
                    className={`p-4 rounded-xl border flex flex-col justify-between space-y-3 ${
                      isActive
                        ? "bg-[#fffdfb] border-[#c84424] ring-1 ring-[#c84424]"
                        : "bg-[#fbf7f4] border-[#ede3dc]"
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-sm font-bold text-[#1a1715]">{cand.label}</span>
                        <div className="flex items-center gap-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              cand.isFeasible
                                ? "bg-emerald-50 text-[#15803d]"
                                : "bg-red-50 text-red-700"
                            }`}
                          >
                            {cand.isFeasible
                              ? "Within Budget"
                              : cand.exceedsGroupBudget
                                ? "Over Budget"
                                : "Needs Review"}
                          </span>
                          {isWinner && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              Fairest
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-base font-bold text-[#1a1715]">
                        {formatCurrency(cand.estimatedTripCost, country, { hideDecimals: true })}
                      </div>

                      <div className="space-y-1.5 pt-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#736b63]">Average Group Satisfaction:</span>
                          <strong className="text-[#15803d]">{avgSatisfaction}%</strong>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#736b63]">Group Fairness:</span>
                          <strong
                            className={
                              candidateFairnessLabel === "Balanced"
                                ? "text-[#15803d]"
                                : candidateFairnessLabel === "Slightly uneven"
                                  ? "text-[#b45309]"
                                  : "text-[#c84424]"
                            }
                          >
                            {candidateFairnessLabel}
                          </strong>
                        </div>
                      </div>

                      {!cand.isFeasible && cand.infeasibilityReasons[0] && (
                        <p className="text-[11px] font-medium text-red-700">
                          {cand.infeasibilityReasons[0]}
                        </p>
                      )}
                      {cand.isFeasible && cand.advisoryWarnings[0] && (
                        <p className="text-[11px] font-medium text-[#b45309]">
                          {cand.advisoryWarnings[0]}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isActive}
                      onClick={() => handlePresetChange(cand.variant)}
                      className={`w-full py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                        isActive
                          ? "bg-white border border-[#ede3dc] text-[#736b63] cursor-default"
                          : "bg-[#c84424] hover:bg-[#b03a1d] text-white cursor-pointer"
                      }`}
                    >
                      {isActive ? "Active plan" : `Switch to ${cand.label}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </CollapsibleContent>
        </Collapsible>

        {/* 3. Advanced Fairness Details */}
        <Collapsible
          open={openPanels.regretDetails}
          onOpenChange={(open) => setOpenPanels((prev) => ({ ...prev, regretDetails: open }))}
          className="bg-white rounded-2xl border border-[#ede3dc] overflow-hidden"
        >
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#fdfaf8] transition-colors cursor-pointer"
            >
              <div>
                <span className="text-sm font-bold text-[#1a1715] block">
                  Advanced Fairness Details
                </span>
                <span className="text-xs text-[#736b63]">
                  Per-member satisfaction breakdown across food, theme, pace, and budget
                </span>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#fbf7f4] text-[#1a1715]">
                  {Math.max(0, 100 - groupMetrics.maxRegret)}% lowest sat · {memberRegretBreakdowns.length} joined
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-[#736b63] transition-transform duration-200 ${
                    openPanels.regretDetails ? "rotate-180" : ""
                  }`}
                />
              </div>
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent className="px-5 pb-5 pt-3 border-t border-[#f3ece7] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-[#fbf7f4] border border-[#ede3dc]">
                <span className="text-[11px] font-medium text-[#736b63] block">
                  Lowest Member Satisfaction
                </span>
                <span className="text-lg font-bold text-[#c84424] mt-0.5 block">
                  {Math.max(0, 100 - groupMetrics.maxRegret)}%
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#fbf7f4] border border-[#ede3dc]">
                <span className="text-[11px] font-medium text-[#736b63] block">
                  Average Satisfaction
                </span>
                <span className="text-lg font-bold text-[#15803d] mt-0.5 block">
                  {Math.max(0, 100 - groupMetrics.groupRegret)}%
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#fbf7f4] border border-[#ede3dc]">
                <span className="text-[11px] font-medium text-[#736b63] block">
                  Fairness Difference
                </span>
                <span className="text-lg font-bold text-[#1a1715] mt-0.5 block">
                  {groupMetrics.fairnessGap} pts ({groupMetrics.fairnessLabel})
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {memberRegretBreakdowns.map(({ name, breakdown, voiceWeight }) => {
                const { dimensions, utility, hardViolations, preferenceSummary } = breakdown;
                return (
                  <div
                    key={name}
                    className="p-3.5 rounded-xl bg-[#fbf7f4] border border-[#ede3dc] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-bold text-[#1a1715]">{name}</span>
                        <span className="text-[11px] text-[#736b63] block">{preferenceSummary}</span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-[#15803d]">
                        {Math.round(utility * 100)}% satisfied
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="p-2 rounded-lg bg-white border border-[#ede3dc]">
                        <span className="text-[#736b63] block">Food</span>
                        <strong className="text-[#1a1715]">{Math.round(dimensions.food * 100)}% match</strong>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-[#ede3dc]">
                        <span className="text-[#736b63] block">Theme</span>
                        <strong className="text-[#1a1715]">{Math.round(dimensions.theme * 100)}% match</strong>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-[#ede3dc]">
                        <span className="text-[#736b63] block">Pace</span>
                        <strong className="text-[#1a1715]">{Math.round(dimensions.pace * 100)}% match</strong>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-[#ede3dc]">
                        <span className="text-[#736b63] block">Budget</span>
                        <strong className="text-[#1a1715]">
                          {dimensions.budget !== null ? `${Math.round(dimensions.budget * 100)}% match` : "Not set"}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-[11px]">
                      <span className="text-[#736b63]">Priority level: {voiceWeight.toFixed(1)}x</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleIndividualWeightChange(name, 1)}
                          className="px-2 py-0.5 rounded bg-white border border-[#ede3dc] font-bold text-[#15803d] hover:bg-emerald-50 cursor-pointer"
                        >
                          + Prioritize
                        </button>
                        <button
                          type="button"
                          onClick={() => handleIndividualWeightChange(name, -1)}
                          className="px-2 py-0.5 rounded bg-white border border-[#ede3dc] font-bold text-[#736b63] hover:bg-neutral-100 cursor-pointer"
                        >
                          − Soften
                        </button>
                      </div>
                    </div>

                    {hardViolations.length > 0 && (
                      <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-[11px] font-medium text-red-700">
                        {hardViolations.map((v, i) => (
                          <div key={i}>✕ {v.activityName}: {v.detail}</div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {pendingMemberNames.length > 0 && (
              <p className="text-xs text-[#736b63]">
                Awaiting responses: <strong className="text-[#1a1715]">{pendingMemberNames.join(", ")}</strong>
              </p>
            )}
          </CollapsibleContent>
        </Collapsible>

        {/* 4. Activity Swap Recommendations & Previews */}
        <Collapsible
          open={openPanels.swaps}
          onOpenChange={(open) => setOpenPanels((prev) => ({ ...prev, swaps: open }))}
          className="bg-white rounded-2xl border border-[#ede3dc] overflow-hidden"
        >
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#fdfaf8] transition-colors cursor-pointer"
            >
              <div>
                <span className="text-sm font-bold text-[#1a1715] block">
                  Activity swap recommendations &amp; previews
                </span>
                <span className="text-xs text-[#736b63]">
                  Fairness-improving swaps, feasibility checks, and organiser confirmation
                </span>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                {pendingSwapConfirmation ? (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#fff1ed] text-[#c84424]">
                    Pending confirmation
                  </span>
                ) : bestFairnessSwap ? (
                  <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-[#15803d]">
                    Lowest sat {100 - bestFairnessSwap.beforeMaxRegret}% → {100 - bestFairnessSwap.afterMaxRegret}%
                  </span>
                ) : (
                  <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#fbf7f4] text-[#736b63]">
                    No pending swaps
                  </span>
                )}
                <ChevronDown
                  className={`w-4 h-4 text-[#736b63] transition-transform duration-200 ${
                    openPanels.swaps ? "rotate-180" : ""
                  }`}
                />
              </div>
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent className="px-5 pb-5 pt-3 border-t border-[#f3ece7] space-y-4">
            {bestFairnessSwap ? (
              <div className="p-4 rounded-xl bg-[#fbf7f4] border border-[#ede3dc] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Scale className="w-4 h-4 text-[#c84424]" />
                      <span className="text-xs font-bold uppercase tracking-wider text-[#c84424]">
                        Best Fairness Swap · Day {bestFairnessSwap.dayNumber}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-[#1a1715]">
                      {bestFairnessSwap.oldActivityName} → {bestFairnessSwap.newActivityName}
                    </p>
                    <p className="text-xs text-[#736b63]">
                      Lowest sat: <strong>{100 - bestFairnessSwap.beforeMaxRegret}% → {100 - bestFairnessSwap.afterMaxRegret}%</strong> ·
                      Avg sat: <strong>{100 - bestFairnessSwap.beforeAvgRegret}% → {100 - bestFairnessSwap.afterAvgRegret}%</strong> ·
                      Cost change:{" "}
                      <strong>
                        {bestFairnessSwap.groupCostDelta === 0
                          ? "₹0"
                          : bestFairnessSwap.groupCostDelta > 0
                            ? `+${formatCurrency(bestFairnessSwap.groupCostDelta, country, { hideDecimals: true })}`
                            : `−${formatCurrency(Math.abs(bestFairnessSwap.groupCostDelta), country, { hideDecimals: true })}`}
                      </strong>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleApplyFairnessSuggestion}
                    className="px-4 py-2 rounded-xl bg-[#c84424] hover:bg-[#b03a1d] text-white text-xs font-bold shrink-0 cursor-pointer self-start"
                  >
                    Preview &amp; confirm swap
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#736b63]">
                No higher-fairness feasible swap found right now. Expand any activity in the day-by-day schedule below to preview manual alternatives.
              </p>
            )}

            {pendingSwapConfirmation && (
              <div
                ref={swapPreviewRef}
                className="border border-[#c84424] bg-[#fffdfb] rounded-xl p-4 space-y-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#c84424] block">
                      Swap Revalidation &amp; Organiser Confirmation
                    </span>
                    <h4 className="text-sm sm:text-base font-bold text-[#1a1715] mt-0.5">
                      Day {pendingSwapConfirmation.dayNumber}: {pendingSwapConfirmation.oldActivityName} →{" "}
                      {pendingSwapConfirmation.newActivityName}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingSwapConfirmation(null)}
                    className="p-1 rounded-lg hover:bg-[#fbf7f4] text-[#736b63] cursor-pointer"
                    title="Close preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-[#fbf7f4]">
                    <span className="text-[10px] text-[#736b63] font-semibold uppercase block">Avg Satisfaction</span>
                    <span className="font-bold text-[#15803d]">
                      {100 - pendingSwapConfirmation.beforeAvgRegret}% → {100 - pendingSwapConfirmation.afterAvgRegret}%
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#fbf7f4]">
                    <span className="text-[10px] text-[#736b63] font-semibold uppercase block">Lowest Member Sat</span>
                    <span className="font-bold text-[#c84424]">
                      {100 - pendingSwapConfirmation.beforeMaxRegret}% → {100 - pendingSwapConfirmation.afterMaxRegret}%
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#fbf7f4]">
                    <span className="text-[10px] text-[#736b63] font-semibold uppercase block">Fairness Diff</span>
                    <span className="font-bold text-[#1a1715]">
                      {pendingSwapConfirmation.beforeFairnessGap} → {pendingSwapConfirmation.afterFairnessGap} pts
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#fbf7f4]">
                    <span className="text-[10px] text-[#736b63] font-semibold uppercase block">Group Cost</span>
                    <span className="font-bold text-[#1a1715]">
                      {formatCurrency(pendingSwapConfirmation.beforeEstimatedCost, country, { hideDecimals: true })} →{" "}
                      {formatCurrency(pendingSwapConfirmation.afterEstimatedCost, country, { hideDecimals: true })}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {pendingSwapConfirmation.memberDeltas.map((m) => (
                    <span
                      key={m.name}
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                        m.deltaPct < 0
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : m.deltaPct > 0
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-neutral-50 text-neutral-700 border-neutral-200"
                      }`}
                    >
                      {m.name}: {100 - m.beforeRegret}% → {100 - m.afterRegret}%
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-semibold">
                  <div className={pendingSwapConfirmation.revalidation.hardConstraintsValid ? "text-[#15803d]" : "text-red-600"}>
                    {pendingSwapConfirmation.revalidation.hardConstraintsValid ? "✓ Hard constraints OK" : "✕ Allergy/diet violation"}
                  </div>
                  <div className={pendingSwapConfirmation.revalidation.timingValid && pendingSwapConfirmation.revalidation.openingHoursValid ? "text-[#15803d]" : "text-red-600"}>
                    {pendingSwapConfirmation.revalidation.timingValid && pendingSwapConfirmation.revalidation.openingHoursValid ? "✓ Timing & hours OK" : "✕ Timing/hours failure"}
                  </div>
                  <div className={pendingSwapConfirmation.revalidation.routeFeasible ? "text-[#15803d]" : "text-[#b45309]"}>
                    {pendingSwapConfirmation.revalidation.routeFeasible ? "✓ Route continuous" : "⚠ Route advisory"}
                  </div>
                  <div className={pendingSwapConfirmation.revalidation.groupBudgetValid ? "text-[#15803d]" : "text-red-600"}>
                    {pendingSwapConfirmation.revalidation.groupBudgetValid ? "✓ Within group budget" : "✕ Exceeds group budget"}
                  </div>
                </div>

                {pendingSwapConfirmation.revalidation.hardFailures.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 space-y-0.5">
                    {pendingSwapConfirmation.revalidation.hardFailures.map((f, idx) => (
                      <div key={idx}>✕ {f}</div>
                    ))}
                  </div>
                )}

                {pendingSwapConfirmation.revalidation.advisoryWarnings.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800 space-y-0.5">
                    {pendingSwapConfirmation.revalidation.advisoryWarnings.map((w, idx) => (
                      <div key={idx}>⚠ {w}</div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#ede3dc]">
                  <button
                    type="button"
                    onClick={() => setPendingSwapConfirmation(null)}
                    className="px-3.5 py-1.5 rounded-lg border border-[#ede3dc] text-xs font-semibold text-[#736b63] hover:bg-[#fbf7f4] cursor-pointer"
                  >
                    Cancel
                  </button>
                  {isOrganizer ? (
                    <button
                      type="button"
                      disabled={!pendingSwapConfirmation.revalidation.isFeasible}
                      onClick={handleConfirmPendingSwap}
                      className="px-4 py-1.5 rounded-lg bg-[#c84424] hover:bg-[#b03a1d] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer"
                    >
                      Confirm &amp; Apply Swap (Organiser)
                    </button>
                  ) : (
                    <span className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                      Organiser confirmation required
                    </span>
                  )}
                </div>
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>
      </div>

      {/* ── Day-by-Day Schedule & Per-Activity Swap Controls ── */}
      <div className="mt-6 space-y-4">
          {/* ── Day Selector / Date Bubble Bar (Matching Uploaded UI) ── */}
          {currentDay && (
            <div className="bg-white rounded-3xl p-5 border border-[#ede3dc] shadow-xs space-y-3">
              {/* Header: Date + Activity Count */}
              <div className="flex items-center justify-between pb-3 border-b border-[#ede3dc]">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#e05638]" />
                  <span className="text-sm sm:text-base font-extrabold text-[#1a1715]">
                    {currentDay.fullDateStr} · Day {currentDay.dayNumber} of {itineraryState.detailedDays.length}
                  </span>
                </div>
                <span className="text-xs font-semibold text-[#736b63]">
                  {currentDay.activities.length} activities planned
                </span>
              </div>

              {/* Date Bubbles Carousel */}
              <div className="flex items-center justify-center gap-2 sm:gap-4 py-3">
                <button
                  onClick={() => setSelectedDayIndex((prev) => Math.max(0, prev - 1))}
                  disabled={selectedDayIndex === 0}
                  className="w-8 h-8 rounded-full bg-[#f2ebe5] hover:bg-[#e8ded6] disabled:opacity-30 flex items-center justify-center text-[#736b63] transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                {itineraryState.detailedDays.map((day, idx) => {
                  const isSelected = selectedDayIndex === idx;
                  return (
                    <button
                      key={`day-bubble-${day.dayNumber}`}
                      onClick={() => setSelectedDayIndex(idx)}
                      className="relative flex flex-col items-center justify-center transition-all cursor-pointer group"
                    >
                      {isSelected ? (
                        <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-[#c84424] text-white flex flex-col items-center justify-center ring-4 ring-[#e05638]/20 shadow-md">
                          <span className="text-[10px] font-extrabold tracking-wider leading-none">
                            {day.dayLabel}
                          </span>
                          <span className="text-base sm:text-lg font-black leading-none mt-0.5">
                            {day.dayDateNum}
                          </span>
                        </div>
                      ) : (
                        <div className="w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-[#f2ebe5] hover:bg-[#e8ded6] text-[#554d46] flex flex-col items-center justify-center transition-all">
                          <span className="text-[10px] font-bold tracking-wider leading-none">
                            {day.dayLabel}
                          </span>
                          <span className="text-sm sm:text-base font-extrabold leading-none mt-0.5">
                            {day.dayDateNum}
                          </span>
                        </div>
                      )}

                      {/* Small Yellow Changed Dot */}
                      {day.hasChanges && (
                        <span
                          className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white"
                          title="Day changed from original plan"
                        />
                      )}
                    </button>
                  );
                })}

                <button
                  onClick={() =>
                    setSelectedDayIndex((prev) =>
                      Math.min(itineraryState.detailedDays.length - 1, prev + 1)
                    )
                  }
                  disabled={selectedDayIndex === itineraryState.detailedDays.length - 1}
                  className="w-8 h-8 rounded-full bg-[#f2ebe5] hover:bg-[#e8ded6] disabled:opacity-30 flex items-center justify-center text-[#736b63] transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Caption Below Bubbles */}
              <div className="flex items-center justify-center gap-1.5 text-xs text-[#736b63] font-medium pt-1">
                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                <span>Day changed from original plan</span>
              </div>
            </div>
          )}

          {/* ── Timeline with Left Connecting Line & Activities ── */}
          {currentDay && (
            <div className="relative pl-10 sm:pl-12 space-y-4 pt-1">
              {/* Continuous Vertical Timeline Line */}
              <div className="absolute left-4 sm:left-5 top-5 bottom-5 w-0.5 bg-[#ede3dc]" />

              {currentDay.activities.map((act) => {
                const isExpanded =
                  expandedActivityId === act.id ||
                  (expandedActivityId === null && act.isExpanded);

                const hasSwapOptions = Boolean(act.swapOptions && act.swapOptions.length > 0);
                const numOptions = act.swapOptions?.length || 0;

                // Savings check:
                const maxSavings = hasSwapOptions
                  ? Math.max(0, ...act.swapOptions!.map((o) => -o.costDelta))
                  : 0;
                const hasSavings = maxSavings > 0;

                // Deterministic group match improvement check (via swapEvaluator, ignoring legacy travelerImpacts):
                const improvesMatch = hasSwapOptions
                  ? act.swapOptions!.some((o) => {
                      const ev = evaluateActivitySwap({
                        detailedDays: itineraryState.detailedDays,
                        dayIdx: selectedDayIndex,
                        targetActivityId: act.id,
                        swapOption: o,
                        travelerRoster: visibleTravelerScores,
                        memberProfiles: resolvedGroupSummary?.members || [],
                        groupBudget: itineraryState.budget,
                        vegVsNonVeg: itineraryState.vegVsNonVeg,
                        relaxVsAdventure: itineraryState.relaxVsAdventure,
                        cultureVsScenery: itineraryState.cultureVsScenery,
                        preset: itineraryState.preset,
                        individualBudgets,
                        costSharingMode,
                        voiceWeights: memberVoiceWeights,
                        dimensionWeightsByMember: memberDimensionWeights,
                        groupPriorities: resolvedGroupSummary?.savedPriorities,
                      });
                      return Boolean(
                        ev &&
                          ev.revalidation.isFeasible &&
                          (ev.afterMaxRegret < ev.beforeMaxRegret ||
                            ev.afterAvgRegret < ev.beforeAvgRegret)
                      );
                    })
                  : false;

                // Highlighted style condition: only when an alternative saves money or improves group match
                const isHighlighted = hasSavings || improvesMatch;

                return (
                  <div key={act.id} className="relative">
                    {/* Category Icon Pin on the Timeline */}
                    <div
                      className={`absolute -left-10 sm:-left-12 top-4 w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shadow-xs z-10 ${
                        act.category === "food"
                          ? "bg-[#fef3ee] text-[#ea580c] border border-[#fed7aa]"
                          : act.category === "accommodation"
                            ? "bg-[#eef2ff] text-[#4f46e5] border border-[#e0e7ff]"
                            : "bg-[#eef2ff] text-[#4f46e5] border border-[#e0e7ff]"
                      }`}
                    >
                      {act.category === "food" ? (
                        <Utensils className="w-4 h-4" />
                      ) : act.category === "accommodation" ? (
                        <Home className="w-4 h-4" />
                      ) : (
                        <Camera className="w-4 h-4" />
                      )}
                    </div>

                    {/* Activity Card */}
                    <div
                      className={`rounded-2xl transition-all shadow-xs ${
                        isExpanded
                          ? "border-2 border-[#e05638] bg-white p-4 sm:p-5"
                          : "border border-[#ede3dc] bg-white p-4 sm:p-5 hover:border-[#d9cec5]"
                      }`}
                    >
                      {/* Top Row: Title & Action Buttons */}
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-base sm:text-lg font-extrabold text-[#1a1715] tracking-tight">
                            {act.name}
                          </h3>
                          <p className="text-xs sm:text-sm text-[#736b63] font-medium mt-0.5">
                            {act.description}
                          </p>
                        </div>

                        {/* Action Buttons: Swap Trigger & Navigation */}
                        <div className="flex items-center gap-2 shrink-0">
                          {isExpanded ? (
                            /* When panel is open: button label changes to "Close" */
                            <button
                              onClick={() => setExpandedActivityId("")}
                              className="px-3 py-1.5 rounded-full text-xs font-bold text-[#554d46] hover:text-[#1a1715] bg-[#f2ebe5] hover:bg-[#e8ded6] flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                              title="Close swap options"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Close</span>
                            </button>
                          ) : !hasSwapOptions ? (
                            /* If there are no alternatives: show disabled with "No alternatives" */
                            <button
                              disabled
                              className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#f2ebe5] text-[#8c827a] border border-[#ede3dc] opacity-60 cursor-not-allowed"
                              title="No alternatives available"
                            >
                              No alternatives
                            </button>
                          ) : isHighlighted ? (
                            /* Highlighted style: only when an alternative saves money or improves group match */
                            <button
                              onClick={() => setExpandedActivityId(act.id)}
                              className="flex flex-col items-end group cursor-pointer text-right"
                              title="View money-saving & group-improving alternatives"
                            >
                              <div className="flex items-center gap-1.5">
                                {hasSavings ? (
                                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#059669] border border-[#a7f3d0] flex items-center gap-1 shadow-2xs transition-all group-hover:scale-102">
                                    <ArrowLeftRight className="w-3.5 h-3.5 text-[#059669]" />
                                    Save up to {formatCurrency(maxSavings, country)}
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#fff7ed] hover:bg-[#ffedd5] text-[#c2410c] border border-[#fed7aa] flex items-center gap-1 shadow-2xs transition-all group-hover:scale-102">
                                    <Sparkles className="w-3.5 h-3.5 text-[#ea580c]" />
                                    Improves match
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-[#736b63] font-medium mt-0.5 pr-1">
                                {numOptions} options
                              </span>
                            </button>
                          ) : (
                            /* Subtle neutral style when alternatives exist but don't save money or improve group match */
                            <button
                              onClick={() => setExpandedActivityId(act.id)}
                              className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#f2ebe5] hover:bg-[#e8ded6] text-[#554d46] border border-[#ede3dc] transition-all cursor-pointer flex items-center gap-1.5"
                              title="View alternatives"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                              <span>Swap ({numOptions})</span>
                            </button>
                          )}

                          <button
                            className="w-8 h-8 rounded-full bg-[#fde8e2] hover:bg-[#fbd3c8] text-[#e05638] flex items-center justify-center transition-all cursor-pointer shrink-0"
                            title="View location & details"
                          >
                            <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>
                        </div>
                      </div>

                      {/* Meta Row: Time, Location, Cost, Star Rating */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#736b63] font-medium mt-2.5">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-[#a89d93]" />
                          {act.time}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#e05638]" />
                          {act.location_name}
                        </span>
                        <span className="font-extrabold text-[#1a1715]">
                          {formatCurrency(act.cost, country)}
                        </span>
                        <span className="flex items-center gap-1 font-bold text-[#b45309]">
                          <Star className="w-3.5 h-3.5 fill-[#f59e0b] text-[#f59e0b]" />
                          {act.rating}
                        </span>
                      </div>

                      {/* Lightbulb Tip Pill */}
                      {act.tipNote && (
                        <div className="mt-3 px-3 py-1.5 rounded-xl bg-[#f5ede7]/80 text-[#5c534a] text-xs font-medium flex items-center gap-1.5">
                          <span>💡</span>
                          <span>{act.tipNote}</span>
                        </div>
                      )}

                      {/* ── Inner Dashed Container: SWAP THIS ACTIVITY (Exact match to user screenshot) ── */}
                      {isExpanded && act.swapOptions && act.swapOptions.length > 0 && (
                        <div className="mt-4 border border-dashed border-[#e05638] rounded-2xl p-4 bg-[#fffefe] animate-fade-in shadow-xs">
                          {/* Panel Top Header: Title + Better/Worse/Same Legend */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                            <h4 className="text-[11px] font-black uppercase tracking-wider text-[#c84424] flex items-center gap-1.5">
                              SWAP THIS ACTIVITY · IMPACT ON EACH TRAVELER
                            </h4>

                            {/* Legend: Better (green) Worse (orange) Same (grey) */}
                            <div className="flex items-center gap-3 text-xs text-[#736b63] font-medium">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-[#059669]" />
                                Better
                              </span>
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-[#c2410c]" />
                                Worse
                              </span>
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-[#9ca3af]" />
                                Same
                              </span>
                            </div>
                          </div>

                          {/* Current Activity Box (as shown in user photo) */}
                          <div className="bg-[#f5ede7] px-4 py-2.5 rounded-xl text-xs font-semibold text-[#5c534a] flex items-center justify-between mb-4">
                            <span>Current: {act.name}</span>
                            <span className="text-[#736b63]">
                              {formatCurrency(act.cost, country)} · {act.rating} ★ · {act.time}
                            </span>
                          </div>

                          {/* Alternatives List */}
                          <div className="space-y-4">
                            {act.swapOptions.map((opt, optIdx) => {
                              const savesMoney = opt.costDelta < 0;
                              const costsMore = opt.costDelta > 0;
                              const swapEval = evaluateActivitySwap({
                                detailedDays: itineraryState.detailedDays,
                                dayIdx: selectedDayIndex,
                                targetActivityId: act.id,
                                swapOption: opt,
                                travelerRoster: visibleTravelerScores,
                                memberProfiles: resolvedGroupSummary?.members || [],
                                groupBudget: itineraryState.budget,
                                vegVsNonVeg: itineraryState.vegVsNonVeg,
                                relaxVsAdventure: itineraryState.relaxVsAdventure,
                                cultureVsScenery: itineraryState.cultureVsScenery,
                                preset: itineraryState.preset,
                                individualBudgets,
                                costSharingMode,
                                voiceWeights: memberVoiceWeights,
                                dimensionWeightsByMember: memberDimensionWeights,
                                groupPriorities: resolvedGroupSummary?.savedPriorities,
                              });
                              const isBestForGroup =
                                Boolean(swapEval?.revalidation.isFeasible) &&
                                ((swapEval?.afterMaxRegret ?? 100) < (swapEval?.beforeMaxRegret ?? 100) ||
                                  (savesMoney && (swapEval?.afterMaxRegret ?? 100) <= (swapEval?.beforeMaxRegret ?? 100)));

                              return (
                                <div key={opt.id}>
                                  {optIdx > 0 && (
                                    <div className="border-t border-dashed border-[#ede3dc] my-4" />
                                  )}

                                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                                    {/* Left & Center Information */}
                                    <div className="flex-1 min-w-0">
                                      {/* Title & Best for Group / Feasibility badge */}
                                      <div className="flex flex-wrap items-center gap-2">
                                        <h5 className="text-sm font-extrabold text-[#1a1715] leading-snug">
                                          {opt.name}
                                        </h5>
                                        {isBestForGroup && (
                                          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#fef3c7] text-[#92400e]">
                                            Best for group
                                          </span>
                                        )}
                                        {swapEval && !swapEval.revalidation.isFeasible && (
                                          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                                            Constraint warning
                                          </span>
                                        )}
                                      </div>

                                      <p className="text-xs text-[#736b63] font-medium mt-1">
                                        {opt.subtitle}
                                      </p>

                                      {/* Chips Row: Cost Delta Chip & Real Joined Member Deltas */}
                                      <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                                        {savesMoney && (
                                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#ecfdf5] text-[#059669] border border-[#a7f3d0]">
                                            Saves {formatCurrency(Math.abs(opt.costDelta), country, { hideDecimals: true })}/person
                                          </span>
                                        )}
                                        {costsMore && (
                                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#fff1ed] text-[#c2410c] border border-[#fed7aa]">
                                            +{formatCurrency(opt.costDelta, country, { hideDecimals: true })}/person
                                          </span>
                                        )}
                                        {!savesMoney && !costsMore && (
                                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#f2ebe5] text-[#554d46]">
                                            Same cost
                                          </span>
                                        )}

                                        {(swapEval?.memberDeltas || []).map((md) => {
                                          const isBetter = md.deltaPct < 0;
                                          const isWorse = md.deltaPct > 0;
                                          return (
                                            <span
                                              key={md.name}
                                              className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                                isBetter
                                                  ? "bg-[#ecfdf5] text-[#059669] border border-[#a7f3d0]"
                                                  : isWorse
                                                  ? "bg-[#fff1ed] text-[#c2410c] border border-[#fed7aa]"
                                                  : "bg-[#f2ebe5] text-[#554d46]"
                                              }`}
                                            >
                                              {md.name}: {100 - md.beforeRegret}% → {100 - md.afterRegret}%
                                            </span>
                                          );
                                        })}
                                      </div>

                                      {/* Deterministic Revalidation Takeaway */}
                                      {swapEval && (
                                        <p className="text-xs font-medium flex flex-wrap items-center gap-1.5 mt-2 text-[#554d46]">
                                          <span>
                                            Lowest sat: <strong>{100 - swapEval.beforeMaxRegret}% → {100 - swapEval.afterMaxRegret}%</strong> · Avg sat: <strong>{100 - swapEval.beforeAvgRegret}% → {100 - swapEval.afterAvgRegret}%</strong> · Diff: <strong>{swapEval.beforeFairnessGap} → {swapEval.afterFairnessGap}</strong>
                                          </span>
                                        </p>
                                      )}
                                    </div>

                                    {/* Right Column: Group Cost Delta & Preview Swap Button */}
                                    <div className="flex md:flex-col items-center md:items-end justify-between md:justify-start gap-2 shrink-0 self-auto md:self-stretch">
                                      <div className="text-left md:text-right">
                                        <span
                                          className={`text-base font-black block leading-none ${
                                            savesMoney ? "text-[#059669]" : "text-[#c2410c]"
                                          }`}
                                        >
                                          {swapEval
                                            ? swapEval.groupCostDelta < 0
                                              ? `−${formatCurrency(Math.abs(swapEval.groupCostDelta), country, { hideDecimals: true })}`
                                              : swapEval.groupCostDelta > 0
                                                ? `+${formatCurrency(swapEval.groupCostDelta, country, { hideDecimals: true })}`
                                                : "₹0"
                                            : "₹0"}
                                        </span>
                                        <span className="text-[11px] text-[#736b63] font-medium block mt-0.5">
                                          Group impact
                                        </span>
                                      </div>

                                      <button
                                        onClick={() =>
                                          handleRequestSwap(
                                            selectedDayIndex,
                                            act.id,
                                            opt
                                          )
                                        }
                                        className="px-4 py-1.5 rounded-lg bg-[#c84424] hover:bg-[#b03a1d] text-white text-xs font-extrabold shadow-xs active:scale-95 transition-all cursor-pointer"
                                      >
                                        Preview swap
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
      </div>

      {/* ── Bottom Action Bar ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-6 pt-5 border-t border-[#ede3dc]">
        <p className="text-xs text-[#736b63] font-medium">
          Confirming saves this itinerary and updates the shared trip timeline.
        </p>

        {/* Primary Action Button */}
        <button
          onClick={handleApplyThisPlan}
          disabled={applying}
          className="px-6 py-3 rounded-xl bg-[#c84424] hover:bg-[#b03a1d] text-white text-sm font-bold shadow-sm active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
        >
          {applying ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Check className="w-4 h-4 stroke-[2.5]" />
          )}
          <span>Apply this plan · {formatCurrency(itineraryState.totalCost, country)}</span>
        </button>
      </div>
    </div>
  );
}
