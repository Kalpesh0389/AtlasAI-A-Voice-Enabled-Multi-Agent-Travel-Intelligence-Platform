import type { GroupMemberProfile } from "@/services/aiPlanner";
import type { DayDetailedPlan, DetailedActivity, TravelerRegretScore } from "@/data/kashmirPlan";

export interface PlanRegretContext {
  vegVsNonVeg: number; // 1 = Strict Veg/Jain, 2 = Balanced, 3 = Non-veg
  relaxVsAdventure: number; // 1 = Mostly relax, 2 = Balanced, 3 = Adventure-led
  cultureVsScenery: number; // 1 = Culture-led, 2 = Balanced, 3 = Scenic
  preset?: "budget" | "balanced" | "premium";
  allocatedSharePerMember?: number;
  individualBudget?: number | null;
  detailedDays?: DayDetailedPlan[];
  dimensionWeights?: {
    food?: number;
    theme?: number;
    pace?: number;
    budget?: number;
  };
  groupPriorities?: {
    foodPriority?: string;
    travelStyle?: string;
    tripPace?: string;
  };
}

export interface HardConstraintViolation {
  memberName: string;
  activityId: string;
  activityName: string;
  type: "allergy" | "dietary";
  detail: string;
}

export interface HardConstraintValidationResult {
  isFeasible: boolean;
  violations: HardConstraintViolation[];
}

export interface DimensionBreakdown {
  food: number;
  theme: number;
  pace: number;
  budget: number | null;
}

export interface NormalizedDimensionWeights {
  food: number;
  theme: number;
  pace: number;
  budget: number;
}

export interface MemberRegretResult {
  utility: number;
  regretScore: number;
  hasPreferences: boolean;
  preferenceSummary: string;
  dimensions: DimensionBreakdown;
  normalizedWeights: NormalizedDimensionWeights;
  hardViolations: HardConstraintViolation[];
}

export interface GroupRegretMetrics {
  groupRegret: number; // Arithmetic mean regret % across joined members
  maxRegret: number; // Least Misery metric: maximum individual regret % across joined members
  minRegret: number; // Minimum individual regret % across joined members
  fairnessGap: number; // maxRegret - minRegret in percentage points
  fairnessLabel: "Balanced" | "Slightly uneven" | "Needs Improvement";
  joinedCount: number;
  totalCount: number;
  isProvisional: boolean;
}

/**
 * Heuristic design weights (not empirically calibrated).
 * Re-normalized over active dimensions when a member has not set an individual budget.
 */
export const DEFAULT_REGRET_WEIGHTS = {
  food: 0.25,
  theme: 0.25,
  pace: 0.25,
  budget: 0.25,
} as const;

const MEAT_KEYWORDS = [
  "chicken",
  "mutton",
  "lamb",
  "beef",
  "pork",
  "fish",
  "seafood",
  "prawn",
  "shrimp",
  "crab",
  "barbecue",
  "bbq",
  "kebab",
  "biryani",
  "meat",
  "non-veg",
];

const VEG_FRIENDLY_KEYWORDS = [
  "veg",
  "vegetarian",
  "vegan",
  "jain",
  "dual",
  "multi-cuisine",
  "customizable",
  "plant-based",
  "dairy",
  "bakery",
  "cafe",
  "café",
];

const CULTURE_KEYWORDS = [
  "temple",
  "heritage",
  "museum",
  "fort",
  "citadel",
  "palace",
  "monument",
  "history",
  "historical",
  "cultural",
  "culture",
  "mosque",
  "masjid",
  "market",
  "craft",
  "artisan",
  "old city",
];

const SCENERY_KEYWORDS = [
  "lake",
  "mountain",
  "valley",
  "waterfall",
  "beach",
  "river",
  "meadow",
  "forest",
  "scenic",
  "viewpoint",
  "sunrise",
  "sunset",
  "garden",
  "island",
  "backwater",
  "hill",
  "nature",
  "park",
];

const ADVENTURE_KEYWORDS = [
  "trek",
  "hike",
  "rafting",
  "kayak",
  "snorkel",
  "paragliding",
  "horseback",
  "safari",
  "climb",
  "zip",
  "adventure",
  "trail",
  "expedition",
];

const RELAX_KEYWORDS = [
  "spa",
  "leisure",
  "promenade",
  "stroll",
  "cafe",
  "café",
  "cruise",
  "sunset",
  "chill",
  "relax",
  "houseboat",
  "resort",
];

function normalizePaceLevel(pace?: string): number {
  const p = (pace || "").toLowerCase().trim();
  if (p === "slow" || p === "relaxed" || p === "chill" || p === "relaxed_pace") return 1;
  if (p === "fast" || p === "active" || p === "packed" || p === "adventure") return 3;
  return 2;
}

function formatPaceLabel(level: number): string {
  if (level === 1) return "Relaxed pace";
  if (level === 3) return "Active pace";
  return "Balanced pace";
}

function formatDietLabel(diet?: string): string {
  const d = (diet || "").toLowerCase().trim();
  if (!d || d === "unspecified") return "Flexible diet";
  if (d === "vegetarian") return "Vegetarian";
  if (d === "non-vegetarian") return "Non-Vegetarian";
  if (d === "both") return "Veg & Non-Veg";
  return d.charAt(0).toUpperCase() + d.slice(1);
}

function activityText(act: DetailedActivity): string {
  return `${act.name || ""} ${act.description || ""} ${act.tipNote || ""} ${act.location_name || ""}`.toLowerCase();
}

function containsAny(text: string, keywords: string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

/**
 * Validates hard safety & non-negotiable dietary constraints for a member across activities.
 */
export function validateMemberHardConstraints(
  member: Pick<GroupMemberProfile, "name" | "diet" | "allergies">,
  activities: DetailedActivity[]
): HardConstraintViolation[] {
  const violations: HardConstraintViolation[] = [];
  const allergies = (member.allergies || []).map((a) => a.trim().toLowerCase()).filter(Boolean);
  const diet = (member.diet || "unspecified").toLowerCase().trim();
  const isStrictVeg = diet === "vegetarian" || diet === "vegan" || diet === "jain";

  for (const act of activities) {
    const text = activityText(act);

    // 1. Allergies: hard exclusion unless explicitly marked allergen-free
    for (const allergen of allergies) {
      const tokens = allergen
        .split(/[\s/]+/)
        .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t))
        .filter((t) => t.length >= 3);
      const matched = tokens.some((token) => {
        if (!text.includes(token)) return false;
        const safePhrase =
          text.includes(`${token}-free`) ||
          text.includes(`${token} free`) ||
          text.includes(`no ${token}`) ||
          text.includes(`without ${token}`);
        return !safePhrase;
      });
      if (matched) {
        violations.push({
          memberName: member.name,
          activityId: act.id,
          activityName: act.name,
          type: "allergy",
          detail: `Contains prohibited allergen "${allergen}"`,
        });
      }
    }

    // 2. Non-negotiable strict dietary constraint at meat/seafood-only food venues
    if (isStrictVeg && act.category === "food") {
      const hasMeat = containsAny(text, MEAT_KEYWORDS);
      const hasVegOption = containsAny(text, VEG_FRIENDLY_KEYWORDS);
      if (hasMeat && !hasVegOption) {
        violations.push({
          memberName: member.name,
          activityId: act.id,
          activityName: act.name,
          type: "dietary",
          detail: `Non-vegetarian food venue incompatible with ${diet} diet`,
        });
      }
    }
  }

  return violations;
}

/**
 * Validates hard constraints across all joined members for an itinerary.
 */
export function validateHardConstraints(
  detailedDays: DayDetailedPlan[] | undefined,
  members: Array<Pick<GroupMemberProfile, "name" | "diet" | "allergies">>
): HardConstraintValidationResult {
  const activities = (detailedDays || []).flatMap((d) => d.activities || []);
  const violations: HardConstraintViolation[] = [];
  for (const member of members) {
    violations.push(...validateMemberHardConstraints(member, activities));
  }
  return {
    isFeasible: violations.length === 0,
    violations,
  };
}

function scoreFoodSuitability(
  member: GroupMemberProfile | undefined,
  activities: DetailedActivity[],
  plan: PlanRegretContext
): number {
  const diet = (member?.diet || "unspecified").toLowerCase().trim();
  const cuisines = (member?.cuisines || []).map((c) => c.toLowerCase());
  const foodActs = activities.filter((a) => a.category === "food");

  const isStrictVeg = diet === "vegetarian" || diet === "vegan" || diet === "jain";
  const isNonVeg = diet === "non-vegetarian" || diet === "halal";

  if (foodActs.length === 0) {
    if (isStrictVeg) {
      return plan.vegVsNonVeg === 1 ? 1.0 : plan.vegVsNonVeg === 2 ? 0.75 : 0.3;
    }
    if (isNonVeg) {
      return plan.vegVsNonVeg === 3 ? 1.0 : plan.vegVsNonVeg === 2 ? 0.75 : 0.35;
    }
    return 0.9;
  }

  let total = 0;
  for (const act of foodActs) {
    const text = activityText(act);
    const hasMeat = containsAny(text, MEAT_KEYWORDS);
    const hasVeg = containsAny(text, VEG_FRIENDLY_KEYWORDS);
    const cuisineMatch = cuisines.some((c) => text.includes(c));

    let actScore = 0.75;
    if (isStrictVeg) {
      if (hasVeg && !hasMeat) {
        actScore = cuisineMatch ? 1.0 : 0.9;
      } else if (hasVeg && hasMeat) {
        actScore = cuisineMatch ? 0.85 : 0.75;
      } else if (hasMeat) {
        actScore = 0.1;
      } else {
        actScore = plan.vegVsNonVeg === 1 ? 0.9 : plan.vegVsNonVeg === 2 ? 0.75 : 0.45;
      }
    } else if (isNonVeg) {
      if (hasMeat) {
        actScore = cuisineMatch ? 1.0 : 0.9;
      } else if (hasVeg && !hasMeat) {
        actScore = plan.vegVsNonVeg === 1 ? 0.4 : 0.65;
      } else {
        actScore = plan.vegVsNonVeg === 3 ? 0.9 : 0.75;
      }
    } else {
      actScore = cuisineMatch ? 1.0 : 0.85;
    }
    total += actScore;
  }

  const baseFood = total / foodActs.length;
  // Priority alignment adjustment
  const mFood = member?.priorities?.foodPriority;
  const gFood = plan.groupPriorities?.foodPriority;
  if (mFood && gFood && mFood !== gFood) {
    return Math.max(0, baseFood - 0.1);
  }
  return Math.min(1, baseFood);
}

function classifyActivityTheme(act: DetailedActivity): {
  cultureVsSceneryLevel: number; // 1 = culture, 2 = balanced, 3 = scenery
  adventureLevel: number; // 1 = relax, 2 = balanced, 3 = adventure
} {
  const text = activityText(act);
  const isCulture = containsAny(text, CULTURE_KEYWORDS);
  const isScenery = containsAny(text, SCENERY_KEYWORDS);
  const isAdv = containsAny(text, ADVENTURE_KEYWORDS);
  const isRelax = containsAny(text, RELAX_KEYWORDS);

  let cultureVsSceneryLevel = 2;
  if (isCulture && !isScenery) cultureVsSceneryLevel = 1;
  else if (isScenery && !isCulture) cultureVsSceneryLevel = 3;

  let adventureLevel = 2;
  if (isAdv && !isRelax) adventureLevel = 3;
  else if (isRelax && !isAdv) adventureLevel = 1;

  return { cultureVsSceneryLevel, adventureLevel };
}

function scoreThemeAndInterests(
  member: GroupMemberProfile | undefined,
  activities: DetailedActivity[],
  plan: PlanRegretContext
): number {
  const targetTheme = member?.cultureVsScenery ?? plan.cultureVsScenery ?? 2;
  const nonStayActs = activities.filter((a) => a.category !== "accommodation");
  const interests = [
    ...(member?.cuisines || []),
    ...(member?.notes ? member.notes.split(/[,\s]+/) : []),
  ]
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 4);

  if (nonStayActs.length === 0) {
    return 0.8;
  }

  let total = 0;
  for (const act of nonStayActs) {
    const { cultureVsSceneryLevel } = classifyActivityTheme(act);
    const diff = Math.abs(cultureVsSceneryLevel - targetTheme);
    let score = 1 - diff / 2; // 1.0, 0.5, or 0.0
    const text = activityText(act);
    if (interests.some((kw) => text.includes(kw))) {
      score = Math.min(1.0, score + 0.15);
    }
    total += score;
  }

  return Math.max(0, Math.min(1, total / nonStayActs.length));
}

function scorePaceFit(
  member: GroupMemberProfile | undefined,
  detailedDays: DayDetailedPlan[],
  plan: PlanRegretContext
): number {
  const memberPace = normalizePaceLevel(member?.priorities?.tripPace || member?.pace);
  const activities = detailedDays.flatMap((d) => d.activities || []);

  // 1. Pace slider alignment
  const sliderDiff = Math.abs(memberPace - (plan.relaxVsAdventure || 2));
  const sliderScore = sliderDiff === 0 ? 1.0 : sliderDiff === 1 ? 0.65 : 0.25;

  if (detailedDays.length === 0 || activities.length === 0) {
    return sliderScore;
  }

  // 2. Daily activity density + adventure intensity alignment
  const avgActsPerDay = activities.length / detailedDays.length;
  let densityScore = 1.0;
  if (memberPace === 1 && avgActsPerDay >= 4) densityScore = 0.55;
  else if (memberPace === 3 && avgActsPerDay <= 2.5) densityScore = 0.6;
  else if (memberPace === 2 && (avgActsPerDay < 2 || avgActsPerDay > 5)) densityScore = 0.75;

  const advScores = activities.map((act) => {
    const { adventureLevel } = classifyActivityTheme(act);
    const diff = Math.abs(adventureLevel - memberPace);
    return diff === 0 ? 1.0 : diff === 1 ? 0.7 : 0.35;
  });
  const avgAdvScore = advScores.reduce((a, b) => a + b, 0) / advScores.length;

  return Math.max(0, Math.min(1, 0.45 * sliderScore + 0.25 * densityScore + 0.3 * avgAdvScore));
}

function scoreBudgetFit(
  allocatedCost: number | undefined,
  individualBudget: number | null | undefined
): number | null {
  if (
    typeof individualBudget !== "number" ||
    individualBudget <= 0 ||
    typeof allocatedCost !== "number" ||
    allocatedCost < 0
  ) {
    return null;
  }
  if (allocatedCost <= individualBudget) {
    return 1.0;
  }
  return Math.max(0, 1 - (allocatedCost - individualBudget) / individualBudget);
}

/**
 * Deterministic activity-level utility and regret calculation for a joined member.
 * Replaces arbitrary fixed baselines with normalized dimension satisfaction scores.
 */
export function calculateJoinedMemberRegret(
  member: GroupMemberProfile | undefined,
  plan: PlanRegretContext
): MemberRegretResult {
  const detailedDays = plan.detailedDays || [];
  const activities = detailedDays.flatMap((d) => d.activities || []);

  const food = scoreFoodSuitability(member, activities, plan);
  const theme = scoreThemeAndInterests(member, activities, plan);
  const pace = scorePaceFit(member, detailedDays, plan);
  const memberBudget =
    plan.individualBudget !== undefined ? plan.individualBudget : member?.individualBudget;
  const budget = scoreBudgetFit(plan.allocatedSharePerMember, memberBudget);

  const rawFood = Math.max(0, plan.dimensionWeights?.food ?? DEFAULT_REGRET_WEIGHTS.food);
  const rawTheme = Math.max(0, plan.dimensionWeights?.theme ?? DEFAULT_REGRET_WEIGHTS.theme);
  const rawPace = Math.max(0, plan.dimensionWeights?.pace ?? DEFAULT_REGRET_WEIGHTS.pace);
  const rawBudget = Math.max(0, plan.dimensionWeights?.budget ?? DEFAULT_REGRET_WEIGHTS.budget);

  const activeDimensions: Array<{ key: "food" | "theme" | "pace" | "budget"; weight: number; score: number }> = [
    { key: "food", weight: rawFood, score: food },
    { key: "theme", weight: rawTheme, score: theme },
    { key: "pace", weight: rawPace, score: pace },
  ];
  if (budget !== null) {
    activeDimensions.push({ key: "budget", weight: rawBudget, score: budget });
  }

  let weightSum = activeDimensions.reduce((acc, d) => acc + d.weight, 0);
  if (weightSum <= 0) {
    // Fallback to equal normalized weights over active dimensions if all supplied weights were <= 0
    const equalW = 1 / activeDimensions.length;
    activeDimensions.forEach((d) => {
      d.weight = equalW;
    });
    weightSum = 1;
  }

  const normalizedWeights: NormalizedDimensionWeights = {
    food: 0,
    theme: 0,
    pace: 0,
    budget: 0,
  };
  for (const dim of activeDimensions) {
    normalizedWeights[dim.key] = dim.weight / weightSum;
  }

  const utility = activeDimensions.reduce(
    (acc, d) => acc + normalizedWeights[d.key] * d.score,
    0
  );
  const clampedUtility = Math.max(0, Math.min(1, utility));
  const regretScore = Math.max(0, Math.min(1, Math.round((1 - clampedUtility) * 100) / 100));

  const hardViolations = member
    ? validateMemberHardConstraints(member, activities)
    : [];

  const diet = (member?.diet || "unspecified").toLowerCase().trim();
  const memberPaceLevel = normalizePaceLevel(member?.priorities?.tripPace || member?.pace);
  const hasExplicitPrefs = Boolean(
    member &&
      ((member.diet && member.diet !== "unspecified") ||
        (member.cuisines && member.cuisines.length > 0) ||
        member.pace ||
        member.cultureVsScenery ||
        member.priorities?.foodPriority ||
        member.priorities?.travelStyle ||
        member.priorities?.tripPace)
  );

  return {
    utility: Math.round(clampedUtility * 100) / 100,
    regretScore,
    hasPreferences: hasExplicitPrefs || Boolean(member),
    preferenceSummary: `${formatDietLabel(diet)} · ${formatPaceLabel(memberPaceLevel)}`,
    dimensions: {
      food: Math.round(food * 100) / 100,
      theme: Math.round(theme * 100) / 100,
      pace: Math.round(pace * 100) / 100,
      budget: budget !== null ? Math.round(budget * 100) / 100 : null,
    },
    normalizedWeights,
    hardViolations,
  };
}

/**
 * Computes group average regret, Least Misery maximum regret, fairness gap,
 * and provisional status strictly from joined members.
 */
export function computeGroupRegretMetrics(
  travelerScores: TravelerRegretScore[],
  voiceWeights?: Record<string, number>
): GroupRegretMetrics {
  const totalCount = travelerScores.length;
  const joinedEntries = travelerScores.filter(
    (s) => s.isJoined !== false && typeof s.regretScore === "number"
  );
  const joinedNumericScores = joinedEntries.map((s) => s.regretScore as number);

  const joinedCount = joinedNumericScores.length;
  const isProvisional = totalCount > 0 && joinedCount < totalCount;

  if (joinedCount === 0) {
    return {
      groupRegret: 0,
      maxRegret: 0,
      minRegret: 0,
      fairnessGap: 0,
      fairnessLabel: "Balanced",
      joinedCount: 0,
      totalCount,
      isProvisional,
    };
  }

  let weightedSum = 0;
  let totalWeight = 0;
  for (const entry of joinedEntries) {
    const w =
      voiceWeights?.[entry.name] ??
      voiceWeights?.[entry.name.toLowerCase()] ??
      1.0;
    const clampedW = Math.max(0.25, Math.min(3.0, w));
    weightedSum += (entry.regretScore as number) * clampedW;
    totalWeight += clampedW;
  }

  const groupRegret = Math.round(
    (totalWeight > 0 ? weightedSum / totalWeight : 0) * 100
  );
  const minVal = Math.min(...joinedNumericScores);
  const maxVal = Math.max(...joinedNumericScores);
  const maxRegret = Math.round(maxVal * 100);
  const minRegret = Math.round(minVal * 100);
  const fairnessGap = joinedCount > 1 ? Math.round((maxVal - minVal) * 100) : 0;
  const fairnessLabel: GroupRegretMetrics["fairnessLabel"] =
    fairnessGap <= 5 ? "Balanced" : fairnessGap <= 10 ? "Slightly uneven" : "Needs Improvement";

  return {
    groupRegret,
    maxRegret,
    minRegret,
    fairnessGap,
    fairnessLabel,
    joinedCount,
    totalCount,
    isProvisional,
  };
}
