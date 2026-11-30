import { describe, it, expect } from "vitest";
import {
  calculateJoinedMemberRegret,
  computeGroupRegretMetrics,
  validateHardConstraints,
} from "@/lib/regretCalculator";
import { generateUnifiedPlan, type DayDetailedPlan } from "@/data/kashmirPlan";
import type { GroupMemberProfile } from "@/services/aiPlanner";

const sampleCulturalDays: DayDetailedPlan[] = [
  {
    dayNumber: 1,
    dayLabel: "MON",
    dayDateNum: "1",
    fullDateStr: "Mon, 1 Dec",
    activities: [
      {
        id: "act-stay",
        name: "Heritage Boutique Hotel",
        description: "Comfortable stay in city center",
        location_name: "Kochi",
        time: "10:00 am",
        start_time: "10:00",
        end_time: "12:00",
        category: "accommodation",
        cost: 4000,
        rating: 4.6,
      },
      {
        id: "act-culture",
        name: "Ancient Fort & Heritage Museum Tour",
        description: "Guided cultural history walk through historic monuments",
        location_name: "Fort Kochi",
        time: "02:00 pm",
        start_time: "14:00",
        end_time: "16:30",
        category: "attraction",
        cost: 1200,
        rating: 4.7,
      },
      {
        id: "act-food-veg",
        name: "Pure Veg South Indian Sadhya",
        description: "Traditional vegetarian feast with customizable Jain options",
        location_name: "Kochi",
        time: "07:30 pm",
        start_time: "19:30",
        end_time: "21:00",
        category: "food",
        cost: 800,
        rating: 4.8,
      },
    ],
  },
];

describe("Stage 1: Deterministic Activity-Level Utility, Regret & Hard Constraints", () => {
  const vegRelaxedMember: GroupMemberProfile = {
    id: "user-1",
    name: "Kalpesh",
    role: "organizer",
    diet: "vegetarian",
    dietLabel: "Vegetarian 🥦",
    cuisines: ["South Indian", "North Indian"],
    allergies: [],
    pace: "slow",
    priorities: {
      foodPriority: "pure_veg",
      travelStyle: "private_cab",
      tripPace: "slow",
    },
  };

  const nonVegActiveMember: GroupMemberProfile = {
    id: "user-2",
    name: "Harsh",
    role: "member",
    diet: "non-vegetarian",
    dietLabel: "Non-Vegetarian 🍗",
    cuisines: ["Seafood"],
    allergies: [],
    pace: "fast",
    priorities: {
      foodPriority: "non_veg_seafood",
      travelStyle: "private_cab",
      tripPace: "fast",
    },
  };

  it("evaluates actual itinerary activities and differentiates contrasting member preferences", () => {
    const plan = {
      vegVsNonVeg: 1,
      relaxVsAdventure: 1,
      cultureVsScenery: 1,
      preset: "balanced" as const,
      allocatedSharePerMember: 45000,
      individualBudget: 60000,
      detailedDays: sampleCulturalDays,
      groupPriorities: { foodPriority: "pure_veg", travelStyle: "private_cab", tripPace: "slow" },
    };

    const vegScore = calculateJoinedMemberRegret(vegRelaxedMember, plan);
    const nonVegScore = calculateJoinedMemberRegret(nonVegActiveMember, plan);

    expect(vegScore.hasPreferences).toBe(true);
    expect(vegScore.utility).toBeGreaterThan(nonVegScore.utility);
    expect(vegScore.regretScore).toBeLessThan(nonVegScore.regretScore);
    expect(vegScore.dimensions.budget).toBe(1);
  });

  it("reflects Culture vs Scenery preference changes in theme score and regret", () => {
    const culturalAligned = calculateJoinedMemberRegret(vegRelaxedMember, {
      vegVsNonVeg: 1,
      relaxVsAdventure: 1,
      cultureVsScenery: 1, // Culture-led matches Ancient Fort & Heritage Museum
      detailedDays: sampleCulturalDays,
    });

    const sceneryPreferred = calculateJoinedMemberRegret(vegRelaxedMember, {
      vegVsNonVeg: 1,
      relaxVsAdventure: 1,
      cultureVsScenery: 3, // Scenic & Nature mismatches Ancient Fort & Heritage Museum
      detailedDays: sampleCulturalDays,
    });

    expect(culturalAligned.dimensions.theme).toBeGreaterThan(sceneryPreferred.dimensions.theme);
    expect(culturalAligned.regretScore).toBeLessThan(sceneryPreferred.regretScore);
  });

  it("uses each member's individual cultureVsScenery preference when set", () => {
    const cultureMember: GroupMemberProfile = {
      ...vegRelaxedMember,
      cultureVsScenery: 1,
    };
    const scenicMember: GroupMemberProfile = {
      ...vegRelaxedMember,
      cultureVsScenery: 3,
    };

    const cultureRes = calculateJoinedMemberRegret(cultureMember, {
      vegVsNonVeg: 1,
      relaxVsAdventure: 1,
      cultureVsScenery: 2, // Group slider neutral
      detailedDays: sampleCulturalDays,
    });
    const scenicRes = calculateJoinedMemberRegret(scenicMember, {
      vegVsNonVeg: 1,
      relaxVsAdventure: 1,
      cultureVsScenery: 2,
      detailedDays: sampleCulturalDays,
    });

    expect(cultureRes.dimensions.theme).toBeGreaterThan(scenicRes.dimensions.theme);
    expect(cultureRes.regretScore).toBeLessThan(scenicRes.regretScore);
  });

  it("recalculates utility and regret when dimensionWeights or voiceWeights change", () => {
    const foodHeavy = calculateJoinedMemberRegret(nonVegActiveMember, {
      vegVsNonVeg: 1,
      relaxVsAdventure: 2,
      cultureVsScenery: 1,
      detailedDays: sampleCulturalDays,
      dimensionWeights: { food: 0.55, theme: 0.15, pace: 0.15, budget: 0.15 },
    });
    const themeHeavy = calculateJoinedMemberRegret(nonVegActiveMember, {
      vegVsNonVeg: 1,
      relaxVsAdventure: 2,
      cultureVsScenery: 1,
      detailedDays: sampleCulturalDays,
      dimensionWeights: { food: 0.1, theme: 0.6, pace: 0.15, budget: 0.15 },
    });

    // Non-veg member dislikes pure veg food (0.40) more than cultural theme (0.75)
    expect(foodHeavy.regretScore).toBeGreaterThan(themeHeavy.regretScore);

    const equalVoice = computeGroupRegretMetrics([
      { name: "Kalpesh", regretScore: 0.1, isJoined: true },
      { name: "Harsh", regretScore: 0.3, isJoined: true },
    ]);
    const prioritizedHarsh = computeGroupRegretMetrics(
      [
        { name: "Kalpesh", regretScore: 0.1, isJoined: true },
        { name: "Harsh", regretScore: 0.3, isJoined: true },
      ],
      { Kalpesh: 0.5, Harsh: 2.0 }
    );

    expect(equalVoice.groupRegret).toBe(20);
    expect(prioritizedHarsh.groupRegret).toBe(26);
  });

  it("omits unavailable budget dimension and normalizes active WSM weights to sum to 1 (non-negative)", () => {
    const resNoBudget = calculateJoinedMemberRegret(vegRelaxedMember, {
      vegVsNonVeg: 1,
      relaxVsAdventure: 1,
      cultureVsScenery: 1,
      detailedDays: sampleCulturalDays,
      dimensionWeights: { food: 0.4, theme: 0.4, pace: 0.2, budget: -0.5 },
    });

    expect(resNoBudget.dimensions.budget).toBeNull();
    expect(resNoBudget.normalizedWeights.budget).toBe(0);
    const weightSum =
      resNoBudget.normalizedWeights.food +
      resNoBudget.normalizedWeights.theme +
      resNoBudget.normalizedWeights.pace +
      resNoBudget.normalizedWeights.budget;
    expect(weightSum).toBeCloseTo(1, 5);
    expect(resNoBudget.regretScore).toBeCloseTo(1 - resNoBudget.utility, 2);
  });

  it("differentiates slow, moderate, and fast travel paces on the same itinerary", () => {
    const slowMember: GroupMemberProfile = { ...vegRelaxedMember, pace: "slow", priorities: {} };
    const fastMember: GroupMemberProfile = { ...vegRelaxedMember, pace: "fast", priorities: {} };

    const slowRes = calculateJoinedMemberRegret(slowMember, {
      vegVsNonVeg: 1,
      relaxVsAdventure: 1,
      cultureVsScenery: 1,
      detailedDays: sampleCulturalDays,
    });
    const fastRes = calculateJoinedMemberRegret(fastMember, {
      vegVsNonVeg: 1,
      relaxVsAdventure: 1,
      cultureVsScenery: 1,
      detailedDays: sampleCulturalDays,
    });

    expect(slowRes.dimensions.pace).toBeGreaterThan(fastRes.dimensions.pace);
    expect(slowRes.regretScore).toBeLessThan(fastRes.regretScore);
  });

  it("increases regret when allocated trip share exceeds a member's individual budget", () => {
    const withinBudget = calculateJoinedMemberRegret(vegRelaxedMember, {
      vegVsNonVeg: 1,
      relaxVsAdventure: 1,
      cultureVsScenery: 1,
      allocatedSharePerMember: 45000,
      individualBudget: 60000,
      detailedDays: sampleCulturalDays,
    });

    const overBudget = calculateJoinedMemberRegret(vegRelaxedMember, {
      vegVsNonVeg: 1,
      relaxVsAdventure: 1,
      cultureVsScenery: 1,
      allocatedSharePerMember: 90000,
      individualBudget: 60000,
      detailedDays: sampleCulturalDays,
    });

    expect(withinBudget.dimensions.budget).toBe(1);
    expect(overBudget.dimensions.budget).toBeLessThan(1);
    expect(overBudget.regretScore).toBeGreaterThan(withinBudget.regretScore);
  });

  it("enforces allergies and strict dietary restrictions as hard constraints", () => {
    const riskyDays: DayDetailedPlan[] = [
      {
        dayNumber: 1,
        dayLabel: "MON",
        dayDateNum: "1",
        fullDateStr: "Mon, 1 Dec",
        activities: [
          {
            id: "food-peanut",
            name: "Street Peanut Satay & Grill",
            description: "Famous roasted peanut skewers and grilled chicken",
            location_name: "Night Market",
            time: "08:00 pm",
            start_time: "20:00",
            end_time: "21:30",
            category: "food",
            cost: 600,
            rating: 4.5,
          },
        ],
      },
    ];

    const peanutAllergicMember = {
      name: "Kalpesh",
      diet: "vegetarian",
      allergies: ["Peanuts"],
    };

    const result = validateHardConstraints(riskyDays, [peanutAllergicMember]);
    expect(result.isFeasible).toBe(false);
    expect(result.violations.some((v) => v.type === "allergy")).toBe(true);
    expect(result.violations.some((v) => v.type === "dietary")).toBe(true);
  });

  it("computes average regret, Least Misery maxRegret, and provisional status excluding pending members", () => {
    const metrics = computeGroupRegretMetrics([
      { name: "Kalpesh", regretScore: 0.14, isJoined: true, hasPreferences: true },
      { name: "Harsh", regretScore: 0.36, isJoined: true, hasPreferences: true },
      { name: "Member 3", regretScore: null, isJoined: false, hasPreferences: false },
      { name: "Member 4", regretScore: null, isJoined: false, hasPreferences: false },
      { name: "Member 5", regretScore: null, isJoined: false, hasPreferences: false },
    ]);

    expect(metrics.groupRegret).toBe(25);
    expect(metrics.maxRegret).toBe(36);
    expect(metrics.minRegret).toBe(14);
    expect(metrics.fairnessGap).toBe(22);
    expect(metrics.fairnessLabel).toBe("Needs Improvement");
    expect(metrics.joinedCount).toBe(2);
    expect(metrics.totalCount).toBe(5);
    expect(metrics.isProvisional).toBe(true);
  });

  it("initializes unjoined members in generated plans with null regretScore", () => {
    const plan = generateUnifiedPlan("Kashmir", "2026-10-18", ["Kalpesh"], 96000, 4);
    const joined = plan.travelerScores.filter((s) => s.isJoined);
    const pending = plan.travelerScores.filter((s) => !s.isJoined);

    expect(joined).toHaveLength(1);
    expect(joined[0].regretScore).toBeTypeOf("number");
    expect(pending).toHaveLength(3);
    pending.forEach((m) => {
      expect(m.regretScore).toBeNull();
      expect(m.hasPreferences).toBe(false);
    });
  });
});
