import type { GroupMemberProfile } from "@/services/aiPlanner";
import type {
  ActivitySwapOption,
  DayDetailedPlan,
  DetailedActivity,
  TravelerRegretScore,
} from "@/data/kashmirPlan";
import {
  calculateJoinedMemberRegret,
  computeGroupRegretMetrics,
  type HardConstraintViolation,
} from "./regretCalculator";
import {
  calculateEstimatedTripCost,
  computeTripBudgetSummary,
  type CostSharingMode,
  type TripBudgetSummary,
} from "./budgetMetrics";
import {
  validateItineraryFeasibility,
  validateOpeningHoursAndRoute,
} from "./leastMiserySelector";

export { validateOpeningHoursAndRoute };

export interface SwapRevalidationResult {
  timingValid: boolean;
  timingIssues: string[];
  openingHoursValid: boolean;
  openingHoursIssues: string[];
  routeFeasible: boolean;
  routeIssues: string[];
  hardConstraintsValid: boolean;
  hardViolations: HardConstraintViolation[];
  groupBudgetValid: boolean;
  exceedsGroupBudget: boolean;
  individualBudgetWarnings: string[];
  hardFailures: string[];
  advisoryWarnings: string[];
  isFeasible: boolean;
}

export interface MemberSwapDelta {
  name: string;
  beforeRegret: number;
  afterRegret: number;
  deltaPct: number;
}

export interface SwapEvaluationResult {
  dayIdx: number;
  dayNumber: number;
  targetActivityId: string;
  oldActivityName: string;
  newActivityName: string;
  swapOption: ActivitySwapOption;
  swappedDays: DayDetailedPlan[];
  beforeAvgRegret: number;
  afterAvgRegret: number;
  beforeMaxRegret: number;
  afterMaxRegret: number;
  beforeFairnessGap: number;
  afterFairnessGap: number;
  beforeEstimatedCost: number;
  afterEstimatedCost: number;
  groupCostDelta: number;
  perPersonCostDelta: number;
  memberDeltas: MemberSwapDelta[];
  updatedTravelerScores: TravelerRegretScore[];
  updatedBudgetSummary: TripBudgetSummary;
  revalidation: SwapRevalidationResult;
}

function extractSubtitleTime(subtitle: string): string | null {
  const match = subtitle.match(/(\d{1,2}:\d{2}\s*(?:am|pm))/i);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Evaluates a candidate activity swap deterministically across all joined members,
 * revalidating timing, opening hours, route feasibility, hard constraints, and budgets.
 */
export function evaluateActivitySwap(params: {
  detailedDays: DayDetailedPlan[];
  dayIdx: number;
  targetActivityId: string;
  swapOption: ActivitySwapOption;
  travelerRoster: TravelerRegretScore[];
  memberProfiles: GroupMemberProfile[];
  groupBudget: number;
  vegVsNonVeg: number;
  relaxVsAdventure: number;
  cultureVsScenery: number;
  preset?: "budget" | "balanced" | "premium";
  individualBudgets?: Record<string, number | null>;
  costSharingMode?: CostSharingMode;
  voiceWeights?: Record<string, number>;
  dimensionWeightsByMember?: Record<
    string,
    { food?: number; theme?: number; pace?: number; budget?: number }
  >;
  groupPriorities?: {
    foodPriority?: string;
    travelStyle?: string;
    tripPace?: string;
  };
}): SwapEvaluationResult | null {
  const day = params.detailedDays[params.dayIdx];
  if (!day) return null;
  const actIdx = (day.activities || []).findIndex((a) => a.id === params.targetActivityId);
  if (actIdx === -1) return null;

  const oldAct = day.activities[actIdx];
  const totalCount = Math.max(1, params.travelerRoster.length);

  // Baseline evaluation
  const beforeEstimatedCost = calculateEstimatedTripCost(
    params.detailedDays,
    params.groupBudget,
    totalCount
  );
  const beforeBudgetSummary = computeTripBudgetSummary({
    groupBudget: params.groupBudget,
    estimatedTripCost: beforeEstimatedCost,
    travelerScores: params.travelerRoster,
    individualBudgets: params.individualBudgets,
    detailedDays: params.detailedDays,
    costSharingMode: params.costSharingMode,
  });

  const getProfile = (name: string) =>
    params.memberProfiles.find(
      (m) =>
        m.name.toLowerCase() === name.toLowerCase() ||
        m.name.toLowerCase().split(" ")[0] === name.toLowerCase().split(" ")[0]
    );

  const scoreRosterOnDays = (
    days: DayDetailedPlan[],
    budgetSummary: TripBudgetSummary
  ): TravelerRegretScore[] =>
    params.travelerRoster.map((roster) => {
      if (roster.isJoined === false) {
        return {
          ...roster,
          utility: null,
          regretScore: null,
          hasPreferences: false,
          individualBudget: null,
        };
      }
      const profile = getProfile(roster.name);
      const budgetEntry = budgetSummary.memberBudgets.find(
        (mb) => mb.name.toLowerCase() === roster.name.toLowerCase()
      );
      const dimWeights =
        params.dimensionWeightsByMember?.[roster.name] ??
        params.dimensionWeightsByMember?.[roster.name.toLowerCase()];
      const res = calculateJoinedMemberRegret(profile, {
        vegVsNonVeg: params.vegVsNonVeg,
        relaxVsAdventure: params.relaxVsAdventure,
        cultureVsScenery: params.cultureVsScenery,
        preset: params.preset,
        allocatedSharePerMember: budgetEntry?.allocatedShare ?? budgetSummary.allocatedSharePerMember,
        individualBudget: budgetEntry?.individualBudget ?? roster.individualBudget,
        detailedDays: days,
        dimensionWeights: dimWeights,
        groupPriorities: params.groupPriorities,
      });
      return {
        ...roster,
        utility: res.utility,
        regretScore: res.regretScore,
        color: res.regretScore > 0.21 ? "bg-[#d97706]" : "bg-[#1b8354]",
        isJoined: true,
        hasPreferences: res.hasPreferences,
        preferenceSummary: res.preferenceSummary,
        individualBudget: budgetEntry?.individualBudget ?? roster.individualBudget,
      };
    });

  const beforeScores = scoreRosterOnDays(params.detailedDays, beforeBudgetSummary);
  const beforeMetrics = computeGroupRegretMetrics(beforeScores, params.voiceWeights);

  // Build swapped itinerary
  const extractedTime = extractSubtitleTime(params.swapOption.subtitle);
  const newAct: DetailedActivity = {
    ...oldAct,
    name: params.swapOption.name,
    description: params.swapOption.subtitle,
    time: extractedTime || oldAct.time,
    cost: Math.max(0, oldAct.cost + params.swapOption.costDelta),
    isExpanded: false,
    swapOptions: (oldAct.swapOptions || []).map((opt) => {
      if (opt.id !== params.swapOption.id) return opt;
      const revertedCostDelta = -params.swapOption.costDelta;
      return {
        id: `revert-${oldAct.id}-${Date.now()}`,
        name: oldAct.name,
        subtitle: `Revert to previous: ${oldAct.description.slice(0, 60)}`,
        costDelta: revertedCostDelta,
        costDeltaStr:
          revertedCostDelta === 0
            ? "₹0"
            : revertedCostDelta > 0
              ? `+₹${revertedCostDelta.toLocaleString("en-IN")}`
              : `−₹${Math.abs(revertedCostDelta).toLocaleString("en-IN")}`,
        groupDeltaStr: "Revert to original",
        travelerImpacts: opt.travelerImpacts,
      };
    }),
  };

  const swappedDays = params.detailedDays.map((d, idx) => {
    if (idx !== params.dayIdx) return d;
    const nextActs = [...d.activities];
    nextActs[actIdx] = newAct;
    return { ...d, hasChanges: true, activities: nextActs };
  });

  // Post-swap evaluation
  const afterEstimatedCost = calculateEstimatedTripCost(
    swappedDays,
    params.groupBudget,
    totalCount
  );
  const afterBudgetSummary = computeTripBudgetSummary({
    groupBudget: params.groupBudget,
    estimatedTripCost: afterEstimatedCost,
    travelerScores: params.travelerRoster,
    individualBudgets: params.individualBudgets,
    detailedDays: swappedDays,
    costSharingMode: params.costSharingMode,
  });

  const afterScores = scoreRosterOnDays(swappedDays, afterBudgetSummary);
  const afterMetrics = computeGroupRegretMetrics(afterScores, params.voiceWeights);

  // Member deltas (joined only)
  const memberDeltas: MemberSwapDelta[] = [];
  for (let i = 0; i < afterScores.length; i++) {
    const b = beforeScores[i];
    const a = afterScores[i];
    if (a.isJoined !== false && typeof a.regretScore === "number" && typeof b?.regretScore === "number") {
      const beforePct = Math.round(b.regretScore * 100);
      const afterPct = Math.round(a.regretScore * 100);
      memberDeltas.push({
        name: a.name,
        beforeRegret: beforePct,
        afterRegret: afterPct,
        deltaPct: afterPct - beforePct,
      });
    }
  }

  // Unified 6-point feasibility validation
  const joinedConstraintProfiles = params.travelerRoster
    .filter((r) => r.isJoined !== false)
    .map((r) => {
      const p = getProfile(r.name);
      return {
        name: r.name,
        diet: p?.diet || "unspecified",
        allergies: p?.allergies || [],
      };
    });

  const revalidation = validateItineraryFeasibility({
    detailedDays: swappedDays,
    joinedMembers: joinedConstraintProfiles,
    estimatedTripCost: afterEstimatedCost,
    groupBudget: params.groupBudget,
    budgetSummary: afterBudgetSummary,
  });

  return {
    dayIdx: params.dayIdx,
    dayNumber: day.dayNumber,
    targetActivityId: oldAct.id,
    oldActivityName: oldAct.name,
    newActivityName: newAct.name,
    swapOption: params.swapOption,
    swappedDays,
    beforeAvgRegret: beforeMetrics.groupRegret,
    afterAvgRegret: afterMetrics.groupRegret,
    beforeMaxRegret: beforeMetrics.maxRegret,
    afterMaxRegret: afterMetrics.maxRegret,
    beforeFairnessGap: beforeMetrics.fairnessGap,
    afterFairnessGap: afterMetrics.fairnessGap,
    beforeEstimatedCost,
    afterEstimatedCost,
    groupCostDelta: afterEstimatedCost - beforeEstimatedCost,
    perPersonCostDelta: params.swapOption.costDelta,
    memberDeltas,
    updatedTravelerScores: afterScores,
    updatedBudgetSummary: afterBudgetSummary,
    revalidation,
  };
}

/**
 * Scans all available swap options across the itinerary and returns the best
 * feasible swap under Least Misery (lowest afterMaxRegret, then lowest afterAvgRegret,
 * then lowest afterEstimatedCost).
 */
export function findBestFairnessSwap(
  params: Omit<Parameters<typeof evaluateActivitySwap>[0], "dayIdx" | "targetActivityId" | "swapOption">
): SwapEvaluationResult | null {
  const candidates: SwapEvaluationResult[] = [];

  for (let dayIdx = 0; dayIdx < params.detailedDays.length; dayIdx++) {
    const day = params.detailedDays[dayIdx];
    for (const act of day.activities || []) {
      for (const opt of act.swapOptions || []) {
        if (opt.id.startsWith("revert-")) continue;
        const evalRes = evaluateActivitySwap({
          ...params,
          dayIdx,
          targetActivityId: act.id,
          swapOption: opt,
        });
        if (evalRes && evalRes.revalidation.isFeasible) {
          const improvesMax = evalRes.afterMaxRegret < evalRes.beforeMaxRegret;
          const improvesAvg =
            evalRes.afterMaxRegret === evalRes.beforeMaxRegret &&
            evalRes.afterAvgRegret < evalRes.beforeAvgRegret;
          const savesCostAtSameRegret =
            evalRes.afterMaxRegret === evalRes.beforeMaxRegret &&
            evalRes.afterAvgRegret === evalRes.beforeAvgRegret &&
            evalRes.groupCostDelta < 0;

          if (improvesMax || improvesAvg || savesCostAtSameRegret) {
            candidates.push(evalRes);
          }
        }
      }
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.afterMaxRegret !== b.afterMaxRegret) return a.afterMaxRegret - b.afterMaxRegret;
    if (a.afterAvgRegret !== b.afterAvgRegret) return a.afterAvgRegret - b.afterAvgRegret;
    return a.afterEstimatedCost - b.afterEstimatedCost;
  });

  return candidates[0];
}
