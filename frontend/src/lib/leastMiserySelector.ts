import type { GroupMemberProfile } from "@/services/aiPlanner";
import type {
  DayDetailedPlan,
  DetailedActivity,
  TravelerRegretScore,
} from "@/data/kashmirPlan";
import {
  calculateJoinedMemberRegret,
  computeGroupRegretMetrics,
  validateHardConstraints,
  type HardConstraintViolation,
} from "./regretCalculator";
import {
  calculateEstimatedTripCost,
  computeTripBudgetSummary,
  type CostSharingMode,
  type TripBudgetSummary,
} from "./budgetMetrics";

export type CandidateVariant = "budget" | "balanced" | "premium";

export interface CandidateItineraryInput {
  variant: CandidateVariant;
  label: string;
  detailedDays: DayDetailedPlan[];
  relaxVsAdventure?: number;
}

export interface FeasibilityReport {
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

export interface CandidateEvaluation {
  variant: CandidateVariant;
  label: string;
  detailedDays: DayDetailedPlan[];
  estimatedTripCost: number;
  exceedsGroupBudget: boolean;
  hardViolations: HardConstraintViolation[];
  timingIssues: string[];
  openingHoursIssues: string[];
  routeIssues: string[];
  individualBudgetWarnings: string[];
  hardFailures: string[];
  advisoryWarnings: string[];
  isFeasible: boolean;
  infeasibilityReasons: string[];
  travelerScores: TravelerRegretScore[];
  avgRegret: number;
  maxRegret: number;
  minRegret: number;
  fairnessGap: number;
  avgUtility: number;
  budgetSummary: TripBudgetSummary;
}

export interface LeastMiseryResult {
  evaluations: CandidateEvaluation[];
  winner: CandidateEvaluation;
  allInfeasible: boolean;
  hasDistinctCandidates: boolean;
  distinctCandidateNote?: string;
  selectionSummary: string;
}

const KNOWN_ROUTE_CITIES = [
  "kochi",
  "munnar",
  "alleppey",
  "kovalam",
  "srinagar",
  "gulmarg",
  "pahalgam",
  "chennai",
  "mahabalipuram",
  "goa",
  "jaipur",
  "shillong",
  "cherrapunji",
];

function parseMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const isoMatch = timeStr.match(/T(\d{2}):(\d{2})/);
  if (isoMatch) {
    return Number(isoMatch[1]) * 60 + Number(isoMatch[2]);
  }
  const hhmmMatch = timeStr.match(/^(\d{1,2}):(\d{2})$/);
  if (hhmmMatch) {
    return Number(hhmmMatch[1]) * 60 + Number(hhmmMatch[2]);
  }
  return null;
}

function extractTimeHour(timeText?: string): number | null {
  if (!timeText) return null;
  const ampm = timeText.match(/(\d{1,2}):(\d{2})\s*(am|pm)/i);
  if (ampm) {
    let h = Number(ampm[1]);
    const m = Number(ampm[2]);
    const period = ampm[3].toLowerCase();
    if (period === "pm" && h < 12) h += 12;
    if (period === "am" && h === 12) h = 0;
    return h + m / 60;
  }
  const iso = timeText.match(/T(\d{2}):(\d{2})/);
  if (iso) {
    return Number(iso[1]) + Number(iso[2]) / 60;
  }
  return null;
}

/**
 * Checks opening-hours plausibility and intra-day route/city continuity for an activity within its day.
 */
export function validateOpeningHoursAndRoute(
  day: DayDetailedPlan,
  act: DetailedActivity
): { openingHoursIssues: string[]; routeIssues: string[] } {
  const openingHoursIssues: string[] = [];
  const routeIssues: string[] = [];

  if (act.category !== "accommodation") {
    const hour = extractTimeHour(act.time) ?? extractTimeHour(act.start_time);
    const text = `${act.name} ${act.description}`.toLowerCase();

    if (hour !== null) {
      if (hour < 6 || hour > 22.5) {
        openingHoursIssues.push(
          `Day ${day.dayNumber}: "${act.name}" scheduled outside typical operating hours (${act.time})`
        );
      }
      if ((text.includes("breakfast") || text.includes("sunrise")) && hour >= 14) {
        openingHoursIssues.push(
          `Day ${day.dayNumber}: "${act.name}" appears to be a morning activity placed at ${act.time}`
        );
      }
      if ((text.includes("sunset") || text.includes("night") || text.includes("dinner")) && hour < 15) {
        openingHoursIssues.push(
          `Day ${day.dayNumber}: "${act.name}" appears to be an evening/night activity placed at ${act.time}`
        );
      }
    }
  }

  const dayOtherCities = new Set<string>();
  for (const other of day.activities || []) {
    if (other.id === act.id) continue;
    const loc = `${other.location_name} ${other.name}`.toLowerCase();
    for (const c of KNOWN_ROUTE_CITIES) {
      if (loc.includes(c)) dayOtherCities.add(c);
    }
  }
  if (dayOtherCities.size === 1) {
    const anchorCity = Array.from(dayOtherCities)[0];
    const actLoc = `${act.location_name} ${act.name}`.toLowerCase();
    const conflictingCity = KNOWN_ROUTE_CITIES.find(
      (c) => c !== anchorCity && actLoc.includes(c)
    );
    if (conflictingCity) {
      routeIssues.push(
        `Day ${day.dayNumber}: "${act.name}" (${conflictingCity}) diverges from day route (${anchorCity})`
      );
    }
  }

  return { openingHoursIssues, routeIssues };
}

/**
 * Validates intra-day activity timing (start < end and no overlapping slots).
 */
export function validateScheduleTiming(detailedDays: DayDetailedPlan[]): string[] {
  const issues: string[] = [];
  for (const day of detailedDays) {
    const acts = day.activities || [];
    let prevEnd: number | null = null;
    let prevName = "";

    for (const act of acts) {
      const start = parseMinutes(act.start_time);
      const end = parseMinutes(act.end_time);

      if (start !== null && end !== null) {
        if (end <= start) {
          issues.push(`Day ${day.dayNumber}: "${act.name}" ends before or at start time`);
        }
        if (prevEnd !== null && start < prevEnd && act.category !== "accommodation") {
          issues.push(
            `Day ${day.dayNumber}: "${act.name}" overlaps with "${prevName}"`
          );
        }
        if (act.category !== "accommodation") {
          prevEnd = end;
          prevName = act.name;
        }
      }
    }
  }
  return issues;
}

/**
 * Unified 6-point feasibility validator shared by both candidate itinerary selection
 * and activity swap revalidation. Distinguishes blocking hardFailures from advisoryWarnings.
 */
export function validateItineraryFeasibility(params: {
  detailedDays: DayDetailedPlan[];
  joinedMembers: Array<Pick<GroupMemberProfile, "name" | "diet" | "allergies">>;
  estimatedTripCost: number;
  groupBudget: number;
  budgetSummary: TripBudgetSummary;
}): FeasibilityReport {
  const hardCheck = validateHardConstraints(params.detailedDays, params.joinedMembers);
  const timingIssues = validateScheduleTiming(params.detailedDays);

  const openingHoursIssues: string[] = [];
  const routeIssues: string[] = [];
  const seenRouteMsgs = new Set<string>();

  for (const day of params.detailedDays) {
    for (const act of day.activities || []) {
      const res = validateOpeningHoursAndRoute(day, act);
      openingHoursIssues.push(...res.openingHoursIssues);
      for (const r of res.routeIssues) {
        if (!seenRouteMsgs.has(r)) {
          seenRouteMsgs.add(r);
          routeIssues.push(r);
        }
      }
    }
  }

  const exceedsGroupBudget = params.estimatedTripCost > params.groupBudget;
  const individualBudgetWarnings = params.budgetSummary.memberBudgets
    .filter((mb) => mb.status === "Exceeds limit")
    .map((mb) => `${mb.name} exceeds personal limit`);

  const hardFailures: string[] = [];
  if (!hardCheck.isFeasible) {
    hardCheck.violations.forEach((v) =>
      hardFailures.push(`${v.memberName}: ${v.detail}`)
    );
  }
  timingIssues.forEach((t) => hardFailures.push(t));
  openingHoursIssues.forEach((o) => hardFailures.push(o));
  if (exceedsGroupBudget) {
    hardFailures.push(
      `Exceeds group budget (₹${params.estimatedTripCost.toLocaleString("en-IN")} > ₹${params.groupBudget.toLocaleString("en-IN")})`
    );
  }

  const advisoryWarnings: string[] = [...routeIssues, ...individualBudgetWarnings];
  const isFeasible = hardFailures.length === 0;

  return {
    timingValid: timingIssues.length === 0,
    timingIssues,
    openingHoursValid: openingHoursIssues.length === 0,
    openingHoursIssues,
    routeFeasible: routeIssues.length === 0,
    routeIssues,
    hardConstraintsValid: hardCheck.isFeasible,
    hardViolations: hardCheck.violations,
    groupBudgetValid: !exceedsGroupBudget,
    exceedsGroupBudget,
    individualBudgetWarnings,
    hardFailures,
    advisoryWarnings,
    isFeasible,
  };
}

/**
 * Derives 3 distinct candidate itineraries ("budget", "balanced", "premium")
 * from a base detailedDays plan by selecting cost-minimizing or experience-maximizing
 * swap options per activity where available.
 */
export function generateThreeCandidateItineraries(
  baseDays: DayDetailedPlan[],
  baseRelaxVsAdventure: number = 2
): CandidateItineraryInput[] {
  const pickVariantDays = (mode: "budget" | "premium"): DayDetailedPlan[] =>
    baseDays.map((day) => ({
      ...day,
      activities: (day.activities || []).map((act) => {
        const opts = (act.swapOptions || []).filter(
          (o) => !o.id.startsWith("revert-") && o.name !== act.name
        );
        if (opts.length === 0) return act;

        const asc = [...opts].sort((a, b) => a.costDelta - b.costDelta);
        const desc = [...opts].sort((a, b) => b.costDelta - a.costDelta);

        let chosen = mode === "budget" ? asc[0] : desc[0];
        if (mode === "premium" && chosen.id === asc[0].id && desc.length > 1) {
          chosen = desc[1];
        }

        const replaced: DetailedActivity = {
          ...act,
          name: chosen.name,
          description: chosen.subtitle,
          cost: Math.max(0, act.cost + chosen.costDelta),
        };
        return replaced;
      }),
    }));

  return [
    {
      variant: "budget",
      label: "Budget Plan",
      detailedDays: pickVariantDays("budget"),
      relaxVsAdventure: 1,
    },
    {
      variant: "balanced",
      label: "Balanced Plan",
      detailedDays: baseDays,
      relaxVsAdventure: baseRelaxVsAdventure || 2,
    },
    {
      variant: "premium",
      label: "Experience Plan",
      detailedDays: pickVariantDays("premium"),
      relaxVsAdventure: 3,
    },
  ];
}

function candidateActivitySignature(days: DayDetailedPlan[]): string {
  return days
    .map((d) =>
      (d.activities || [])
        .map((a) => `${a.name}:${a.cost}`)
        .join("|")
    )
    .join("||");
}

/**
 * Evaluates a list of candidate itineraries deterministically for all joined members
 * and selects the fairest feasible itinerary using the Least Misery objective:
 *   P* = argmin over feasible P of max_i R(i, P)
 * Tie-breakers:
 *   1. Lowest average regret
 *   2. Lowest total group cost
 *   3. Highest average preference utility
 */
export function evaluateAndSelectLeastMisery(params: {
  candidates: CandidateItineraryInput[];
  travelerRoster: TravelerRegretScore[];
  memberProfiles: GroupMemberProfile[];
  groupBudget: number;
  vegVsNonVeg: number;
  cultureVsScenery: number;
  relaxVsAdventure?: number;
  individualBudgets?: Record<string, number | null>;
  costSharingMode?: CostSharingMode;
  customMemberShares?: Record<string, number>;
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
}): LeastMiseryResult {
  const totalCount = Math.max(1, params.travelerRoster.length);
  const joinedMembersMeta = params.travelerRoster
    .filter((t) => t.isJoined !== false)
    .map((t) => {
      const matched = params.memberProfiles.find(
        (m) =>
          m.name.toLowerCase() === t.name.toLowerCase() ||
          m.name.toLowerCase().split(" ")[0] === t.name.toLowerCase().split(" ")[0]
      );
      return {
        rosterEntry: t,
        profile: matched,
        constraintProfile: {
          name: t.name,
          diet: matched?.diet || "unspecified",
          allergies: matched?.allergies || [],
        },
      };
    });

  const evaluations: CandidateEvaluation[] = params.candidates.map((cand) => {
    const estimatedTripCost = calculateEstimatedTripCost(
      cand.detailedDays,
      params.groupBudget,
      totalCount
    );

    const budgetSummary = computeTripBudgetSummary({
      groupBudget: params.groupBudget,
      estimatedTripCost,
      travelerScores: params.travelerRoster,
      individualBudgets: params.individualBudgets,
      detailedDays: cand.detailedDays,
      costSharingMode: params.costSharingMode,
      customMemberShares: params.customMemberShares,
    });

    const utilities: number[] = [];
    const travelerScores: TravelerRegretScore[] = params.travelerRoster.map((roster) => {
      if (roster.isJoined === false) {
        return {
          ...roster,
          utility: null,
          regretScore: null,
          hasPreferences: false,
          individualBudget: null,
        };
      }

      const meta = joinedMembersMeta.find(
        (m) => m.rosterEntry.name.toLowerCase() === roster.name.toLowerCase()
      );
      const budgetEntry = budgetSummary.memberBudgets.find(
        (mb) => mb.name.toLowerCase() === roster.name.toLowerCase()
      );

      const dimWeights =
        params.dimensionWeightsByMember?.[roster.name] ??
        params.dimensionWeightsByMember?.[roster.name.toLowerCase()];

      const res = calculateJoinedMemberRegret(meta?.profile, {
        vegVsNonVeg: params.vegVsNonVeg,
        relaxVsAdventure: cand.relaxVsAdventure ?? params.relaxVsAdventure ?? 2,
        cultureVsScenery: params.cultureVsScenery,
        preset: cand.variant,
        allocatedSharePerMember: budgetEntry?.allocatedShare ?? budgetSummary.allocatedSharePerMember,
        individualBudget: budgetEntry?.individualBudget ?? roster.individualBudget,
        detailedDays: cand.detailedDays,
        dimensionWeights: dimWeights,
        groupPriorities: params.groupPriorities,
      });

      utilities.push(res.utility);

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

    const metrics = computeGroupRegretMetrics(travelerScores, params.voiceWeights);
    const feasibility = validateItineraryFeasibility({
      detailedDays: cand.detailedDays,
      joinedMembers: joinedMembersMeta.map((m) => m.constraintProfile),
      estimatedTripCost,
      groupBudget: params.groupBudget,
      budgetSummary,
    });

    const avgUtility =
      utilities.length > 0
        ? Math.round((utilities.reduce((a, b) => a + b, 0) / utilities.length) * 100)
        : 0;

    return {
      variant: cand.variant,
      label: cand.label,
      detailedDays: cand.detailedDays,
      estimatedTripCost,
      exceedsGroupBudget: feasibility.exceedsGroupBudget,
      hardViolations: feasibility.hardViolations,
      timingIssues: feasibility.timingIssues,
      openingHoursIssues: feasibility.openingHoursIssues,
      routeIssues: feasibility.routeIssues,
      individualBudgetWarnings: feasibility.individualBudgetWarnings,
      hardFailures: feasibility.hardFailures,
      advisoryWarnings: feasibility.advisoryWarnings,
      isFeasible: feasibility.isFeasible,
      infeasibilityReasons: feasibility.hardFailures,
      travelerScores,
      avgRegret: metrics.groupRegret,
      maxRegret: metrics.maxRegret,
      minRegret: metrics.minRegret,
      fairnessGap: metrics.fairnessGap,
      avgUtility,
      budgetSummary,
    };
  });

  const distinctSignatures = new Set(
    params.candidates.map((c) => candidateActivitySignature(c.detailedDays))
  );
  const hasDistinctCandidates = distinctSignatures.size >= Math.min(3, params.candidates.length);
  const distinctCandidateNote = !hasDistinctCandidates
    ? "Insufficient distinct activity alternatives to differentiate all 3 plans; some candidates share activities."
    : undefined;

  const feasible = evaluations.filter((e) => e.isFeasible);
  const allInfeasible = feasible.length === 0;
  const pool = allInfeasible
    ? [...evaluations].sort((a, b) => a.hardFailures.length - b.hardFailures.length)
    : feasible;

  const sortedPool = [...pool].sort((a, b) => {
    // 1. Primary: Least Misery (lowest max individual regret)
    if (a.maxRegret !== b.maxRegret) return a.maxRegret - b.maxRegret;
    // 2. Secondary: Lowest average regret
    if (a.avgRegret !== b.avgRegret) return a.avgRegret - b.avgRegret;
    // 3. Secondary: Lowest total group cost
    if (a.estimatedTripCost !== b.estimatedTripCost) {
      return a.estimatedTripCost - b.estimatedTripCost;
    }
    // 4. Secondary: Highest average utility
    return b.avgUtility - a.avgUtility;
  });

  const winner = sortedPool[0];
  const selectionSummary = allInfeasible
    ? `${winner.label} selected as least-misery fallback (all candidates violate a feasibility constraint).`
    : `${winner.label} selected via Least Misery (${winner.maxRegret}% max regret, ${winner.avgRegret}% avg regret, ${winner.fairnessGap}-pt gap).`;

  return {
    evaluations,
    winner,
    allInfeasible,
    hasDistinctCandidates,
    distinctCandidateNote,
    selectionSummary,
  };
}
