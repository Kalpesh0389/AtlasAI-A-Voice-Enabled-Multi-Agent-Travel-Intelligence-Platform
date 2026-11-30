import type { DayDetailedPlan, TravelerRegretScore } from "@/data/kashmirPlan";

export type IndividualBudgetStatus = "Within limit" | "Exceeds limit" | "Pending";

export type CostSharingMode = "proportional_to_budget" | "equal" | "custom";

export interface MemberBudgetEntry {
  name: string;
  isJoined: boolean;
  individualBudget: number | null;
  allocatedShare: number;
  sharedExpensePortion: number;
  personalExpensePortion: number;
  status: IndividualBudgetStatus;
}

export interface TripBudgetSummary {
  groupBudget: number;
  estimatedTripCost: number;
  remainingBudget: number;
  averageAllocationPerTraveller: number;
  allocatedSharePerMember: number;
  costSharingMode: CostSharingMode;
  pendingBudgetCount: number;
  setBudgetCount: number;
  overallIndividualStatus: IndividualBudgetStatus;
  memberBudgets: MemberBudgetEntry[];
}

const SHARED_CATEGORIES = new Set(["accommodation", "transport"]);

/**
 * Sums the AI-calculated / planned activity expenses across all itinerary days
 * scaled to the group scope (`memberCount`).
 */
export function calculateEstimatedTripCost(
  detailedDays: DayDetailedPlan[] | undefined,
  fallbackTotalCost: number = 0,
  memberCount: number = 1
): number {
  if (!detailedDays || detailedDays.length === 0) {
    return Math.max(0, Math.round(fallbackTotalCost));
  }
  const perPersonSum = detailedDays.reduce(
    (dayAcc, day) =>
      dayAcc +
      (day.activities || []).reduce((actAcc, act) => actAcc + (Number(act.cost) || 0), 0),
    0
  );
  if (perPersonSum <= 0) {
    return Math.max(0, Math.round(fallbackTotalCost));
  }
  return Math.round(perPersonSum * Math.max(1, memberCount));
}

/**
 * Splits itinerary expenses into shared (accommodation, transport) and personal
 * (food, attraction, shopping, other) totals at group scale.
 */
export function splitSharedAndPersonalExpenses(
  detailedDays: DayDetailedPlan[] | undefined,
  estimatedTripCost: number,
  memberCount: number
): { sharedTotal: number; personalTotal: number } {
  if (!detailedDays || detailedDays.length === 0) {
    return {
      sharedTotal: Math.round(estimatedTripCost * 0.5),
      personalTotal: estimatedTripCost - Math.round(estimatedTripCost * 0.5),
    };
  }

  let sharedRaw = 0;
  let personalRaw = 0;
  for (const day of detailedDays) {
    for (const act of day.activities || []) {
      const cost = Number(act.cost) || 0;
      if (SHARED_CATEGORIES.has(act.category)) {
        sharedRaw += cost;
      } else {
        personalRaw += cost;
      }
    }
  }

  const rawTotal = sharedRaw + personalRaw;
  if (rawTotal <= 0) {
    return {
      sharedTotal: Math.round(estimatedTripCost * 0.5),
      personalTotal: estimatedTripCost - Math.round(estimatedTripCost * 0.5),
    };
  }

  const scale = Math.max(1, memberCount);
  const sharedTotal = Math.round((sharedRaw * scale * estimatedTripCost) / (rawTotal * scale));
  return {
    sharedTotal,
    personalTotal: Math.max(0, estimatedTripCost - sharedTotal),
  };
}

/**
 * Computes group budget indicators and per-member individual budget statuses
 * using explicit cost-sharing rules (`proportional_to_budget` by default; `equal`
 * only when explicitly selected).
 */
export function computeTripBudgetSummary(params: {
  groupBudget: number;
  estimatedTripCost: number;
  travelerScores: TravelerRegretScore[];
  individualBudgets?: Record<string, number | null>;
  detailedDays?: DayDetailedPlan[];
  costSharingMode?: CostSharingMode;
  customMemberShares?: Record<string, number>;
}): TripBudgetSummary {
  const groupBudget = Math.max(0, Math.round(params.groupBudget));
  const estimatedTripCost = Math.max(0, Math.round(params.estimatedTripCost));
  const remainingBudget = groupBudget - estimatedTripCost;
  const totalCount = Math.max(1, params.travelerScores.length);
  const averageAllocationPerTraveller = Math.round(groupBudget / totalCount);
  const equalSharePerMember = Math.round(estimatedTripCost / totalCount);
  const costSharingMode: CostSharingMode = params.costSharingMode || "proportional_to_budget";

  const { sharedTotal, personalTotal } = splitSharedAndPersonalExpenses(
    params.detailedDays,
    estimatedTripCost,
    totalCount
  );

  // Resolve each member's personal spending limit
  const resolvedLimits = params.travelerScores.map((member) => {
    const isJoined = member.isJoined !== false;
    if (!isJoined) return null;
    const key = member.name.toLowerCase();
    const override =
      params.individualBudgets?.[member.name] ?? params.individualBudgets?.[key];
    const resolved =
      override !== undefined
        ? override
        : typeof member.individualBudget === "number"
          ? member.individualBudget
          : null;
    return typeof resolved === "number" && resolved > 0 ? Math.round(resolved) : null;
  });

  const setLimitsSum = resolvedLimits.reduce<number>(
    (acc, lim) => (lim !== null ? acc + lim : acc),
    0
  );
  const unsetCount = resolvedLimits.filter((lim) => lim === null).length;
  const setPool = Math.max(0, estimatedTripCost - equalSharePerMember * unsetCount);

  const memberShares: number[] = params.travelerScores.map((member, idx) => {
    const individualBudget = resolvedLimits[idx];

    if (costSharingMode === "custom") {
      const custom =
        params.customMemberShares?.[member.name] ??
        params.customMemberShares?.[member.name.toLowerCase()];
      if (typeof custom === "number" && custom >= 0) {
        return Math.round(custom);
      }
      return equalSharePerMember;
    }

    if (costSharingMode === "proportional_to_budget") {
      if (individualBudget !== null && setLimitsSum > 0) {
        return Math.round((individualBudget / setLimitsSum) * setPool);
      }
      return equalSharePerMember;
    }

    return equalSharePerMember;
  });

  // Reconcile rounding drift so the sum of all allocated shares equals estimatedTripCost exactly
  if (costSharingMode !== "custom" && memberShares.length > 0) {
    const currentSum = memberShares.reduce((acc, v) => acc + v, 0);
    const diff = estimatedTripCost - currentSum;
    if (diff !== 0) {
      // Adjust the largest share (or last member) so total equals estimatedTripCost
      let targetIdx = memberShares.length - 1;
      if (costSharingMode === "proportional_to_budget") {
        let maxIdx = -1;
        let maxShare = -1;
        memberShares.forEach((share, idx) => {
          if (resolvedLimits[idx] !== null && share > maxShare) {
            maxShare = share;
            maxIdx = idx;
          }
        });
        if (maxIdx !== -1) targetIdx = maxIdx;
      }
      memberShares[targetIdx] = Math.max(0, memberShares[targetIdx] + diff);
    }
  }

  const memberBudgets: MemberBudgetEntry[] = params.travelerScores.map((member, idx) => {
    const isJoined = member.isJoined !== false;
    const individualBudget = resolvedLimits[idx];
    const allocatedShare = memberShares[idx];

    const sharedRatio = estimatedTripCost > 0 ? sharedTotal / estimatedTripCost : 0.5;
    const sharedExpensePortion = Math.round(allocatedShare * sharedRatio);
    const personalExpensePortion = Math.max(0, allocatedShare - sharedExpensePortion);

    if (!isJoined || individualBudget === null) {
      return {
        name: member.name,
        isJoined,
        individualBudget: isJoined ? individualBudget : null,
        allocatedShare,
        sharedExpensePortion,
        personalExpensePortion,
        status: "Pending",
      };
    }

    const status: IndividualBudgetStatus =
      allocatedShare <= individualBudget ? "Within limit" : "Exceeds limit";

    return {
      name: member.name,
      isJoined: true,
      individualBudget,
      allocatedShare,
      sharedExpensePortion,
      personalExpensePortion,
      status,
    };
  });

  const setBudgetCount = memberBudgets.filter((m) => m.individualBudget !== null).length;
  const pendingBudgetCount = memberBudgets.length - setBudgetCount;

  const hasExceeds = memberBudgets.some((m) => m.status === "Exceeds limit");
  const hasWithin = memberBudgets.some((m) => m.status === "Within limit");

  let overallIndividualStatus: IndividualBudgetStatus = "Pending";
  if (hasExceeds) {
    overallIndividualStatus = "Exceeds limit";
  } else if (hasWithin) {
    overallIndividualStatus = "Within limit";
  }

  return {
    groupBudget,
    estimatedTripCost,
    remainingBudget,
    averageAllocationPerTraveller,
    allocatedSharePerMember: equalSharePerMember,
    costSharingMode,
    pendingBudgetCount,
    setBudgetCount,
    overallIndividualStatus,
    memberBudgets,
  };
}
