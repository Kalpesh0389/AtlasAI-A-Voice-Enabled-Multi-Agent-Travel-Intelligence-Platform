import { describe, it, expect } from "vitest";
import {
  evaluateAndSelectLeastMisery,
  generateThreeCandidateItineraries,
  type CandidateItineraryInput,
} from "@/lib/leastMiserySelector";
import { generateUnifiedPlan, type DayDetailedPlan } from "@/data/kashmirPlan";
import type { GroupMemberProfile } from "@/services/aiPlanner";

const fiveProfiles: GroupMemberProfile[] = [
  {
    id: "m1",
    name: "Kalpesh",
    role: "organizer",
    diet: "vegetarian",
    dietLabel: "Vegetarian",
    cuisines: ["South Indian"],
    allergies: ["Peanuts"],
    pace: "slow",
    individualBudget: 60000,
  },
  {
    id: "m2",
    name: "Harsh",
    role: "member",
    diet: "non-vegetarian",
    dietLabel: "Non-Vegetarian",
    cuisines: ["Seafood"],
    allergies: [],
    pace: "fast",
    individualBudget: 40000,
  },
  {
    id: "m3",
    name: "Ananya",
    role: "member",
    diet: "both",
    dietLabel: "Both",
    cuisines: ["Street Food"],
    allergies: [],
    pace: "moderate",
    individualBudget: 55000,
  },
  {
    id: "m4",
    name: "Rohan",
    role: "member",
    diet: "jain",
    dietLabel: "Jain",
    cuisines: ["North Indian"],
    allergies: [],
    pace: "moderate",
    individualBudget: 50000,
  },
  {
    id: "m5",
    name: "Meera",
    role: "member",
    diet: "non-vegetarian",
    dietLabel: "Non-Vegetarian",
    cuisines: ["Continental"],
    allergies: [],
    pace: "slow",
    individualBudget: 70000,
  },
];

const fiveRoster = fiveProfiles.map((p) => ({
  name: p.name,
  regretScore: 0,
  isJoined: true,
  individualBudget: p.individualBudget,
}));

function makeDays(opts: {
  stayCost: number;
  foodName: string;
  foodDesc: string;
  foodCost: number;
  actName: string;
  actDesc: string;
  actCost: number;
}): DayDetailedPlan[] {
  return [
    {
      dayNumber: 1,
      dayLabel: "MON",
      dayDateNum: "1",
      fullDateStr: "Mon, 1 Dec",
      activities: [
        {
          id: "stay-1",
          name: "Resort Stay",
          description: "Comfortable stay",
          location_name: "Kochi",
          time: "10:00 am",
          start_time: "2026-12-01T10:00:00+05:30",
          end_time: "2026-12-01T12:00:00+05:30",
          category: "accommodation",
          cost: opts.stayCost,
          rating: 4.5,
        },
        {
          id: "act-1",
          name: opts.actName,
          description: opts.actDesc,
          location_name: "Kochi",
          time: "02:00 pm",
          start_time: "2026-12-01T14:00:00+05:30",
          end_time: "2026-12-01T16:30:00+05:30",
          category: "attraction",
          cost: opts.actCost,
          rating: 4.7,
        },
        {
          id: "food-1",
          name: opts.foodName,
          description: opts.foodDesc,
          location_name: "Kochi",
          time: "07:30 pm",
          start_time: "2026-12-01T19:30:00+05:30",
          end_time: "2026-12-01T21:00:00+05:30",
          category: "food",
          cost: opts.foodCost,
          rating: 4.6,
        },
      ],
    },
  ];
}

describe("Stage 2: True Least Misery Across 3 Candidate Itineraries", () => {
  it("generates 3 distinct candidate itineraries from a base plan", () => {
    const basePlan = generateUnifiedPlan("Kerala", "2026-12-01", ["Kalpesh"], 300000, 4);
    const candidates = generateThreeCandidateItineraries(basePlan.detailedDays, 2);

    expect(candidates).toHaveLength(3);
    expect(candidates.map((c) => c.variant)).toEqual(["budget", "balanced", "premium"]);

    const budgetActNames = candidates[0].detailedDays[0].activities.map((a) => a.name);
    const balancedActNames = candidates[1].detailedDays[0].activities.map((a) => a.name);
    const premiumActNames = candidates[2].detailedDays[0].activities.map((a) => a.name);

    expect(budgetActNames).not.toEqual(balancedActNames);
    expect(premiumActNames).not.toEqual(balancedActNames);
    expect(budgetActNames).not.toEqual(premiumActNames);
  });

  it("ensures 3 candidate plans remain distinct even when swapOptions have zero cost deltas", () => {
    const zeroDeltaDays: DayDetailedPlan[] = [
      {
        dayNumber: 1,
        dayLabel: "MON",
        dayDateNum: "1",
        fullDateStr: "Mon, 1 Dec",
        activities: [
          {
            id: "z1",
            name: "Balanced Fort Tour",
            description: "Standard tour",
            location_name: "Kochi",
            time: "10:00 am",
            start_time: "10:00",
            end_time: "12:00",
            category: "attraction",
            cost: 1500,
            rating: 4.5,
            swapOptions: [
              {
                id: "opt-a",
                name: "Value Heritage Walk",
                subtitle: "Walking tour",
                costDelta: 0,
                costDeltaStr: "₹0",
                groupDeltaStr: "Group 0%",
                travelerImpacts: [],
              },
              {
                id: "opt-b",
                name: "Curated Artisan Trail",
                subtitle: "Craft studio visit",
                costDelta: 0,
                costDeltaStr: "₹0",
                groupDeltaStr: "Group 0%",
                travelerImpacts: [],
              },
            ],
          },
        ],
      },
    ];

    const cands = generateThreeCandidateItineraries(zeroDeltaDays, 2);
    expect(cands[0].detailedDays[0].activities[0].name).toBe("Value Heritage Walk");
    expect(cands[1].detailedDays[0].activities[0].name).toBe("Balanced Fort Tour");
    expect(cands[2].detailedDays[0].activities[0].name).toBe("Curated Artisan Trail");
  });

  it("evaluates 5 conflicting travellers and rejects candidates with hard allergy violations or group budget overruns", () => {
    const candidates: CandidateItineraryInput[] = [
      {
        variant: "budget",
        label: "Budget Plan",
        relaxVsAdventure: 1,
        detailedDays: makeDays({
          stayCost: 5000,
          actName: "Heritage Fort Walk",
          actDesc: "Cultural history tour",
          actCost: 1000,
          foodName: "Peanut Street Grill",
          foodDesc: "Roasted peanut chicken skewers",
          foodCost: 500,
        }),
      },
      {
        variant: "balanced",
        label: "Balanced Plan",
        relaxVsAdventure: 2,
        detailedDays: makeDays({
          stayCost: 15000,
          actName: "Scenic Backwater Heritage Cruise",
          actDesc: "Relaxed scenic and cultural boat ride",
          actCost: 5000,
          foodName: "Multi-Cuisine Dual Kitchen",
          foodDesc: "Vegetarian, Jain, and Seafood options",
          foodCost: 2000,
        }),
      },
      {
        variant: "premium",
        label: "Experience Plan",
        relaxVsAdventure: 3,
        detailedDays: makeDays({
          stayCost: 55000,
          actName: "Private Helicopter & Mountain Trek",
          actDesc: "Luxury adventure",
          actCost: 15000,
          foodName: "Chef Tasting Multi-Cuisine",
          foodDesc: "Vegetarian and non-veg fine dining",
          foodCost: 5000,
        }),
      },
    ];

    const result = evaluateAndSelectLeastMisery({
      candidates,
      travelerRoster: fiveRoster,
      memberProfiles: fiveProfiles,
      groupBudget: 250000,
      vegVsNonVeg: 2,
      cultureVsScenery: 2,
      costSharingMode: "proportional_to_budget",
    });

    const budgetEval = result.evaluations.find((e) => e.variant === "budget")!;
    const balancedEval = result.evaluations.find((e) => e.variant === "balanced")!;
    const premiumEval = result.evaluations.find((e) => e.variant === "premium")!;

    expect(budgetEval.isFeasible).toBe(false);
    expect(budgetEval.hardViolations.length).toBeGreaterThan(0);

    expect(premiumEval.isFeasible).toBe(false);
    expect(premiumEval.exceedsGroupBudget).toBe(true);

    expect(balancedEval.isFeasible).toBe(true);
    expect(result.winner.variant).toBe("balanced");
    expect(result.allInfeasible).toBe(false);
  });

  it("selects the feasible candidate with the lowest maximum regret (Least Misery)", () => {
    const candidates: CandidateItineraryInput[] = [
      {
        variant: "budget",
        label: "Budget Plan",
        relaxVsAdventure: 1, // Matches Kalpesh & Meera, mismatches Harsh (fast) heavily
        detailedDays: makeDays({
          stayCost: 10000,
          actName: "Quiet Temple & Spa Stroll",
          actDesc: "Slow cultural walk and spa relax",
          actCost: 2000,
          foodName: "Pure Veg Sadhya",
          foodDesc: "Vegetarian traditional meal",
          foodCost: 1000,
        }),
      },
      {
        variant: "balanced",
        label: "Balanced Plan",
        relaxVsAdventure: 2, // Balanced pace minimizes worst-off member's regret
        detailedDays: makeDays({
          stayCost: 12000,
          actName: "Lakeside Heritage Market & Cruise",
          actDesc: "Balanced scenic lake and cultural fort walk",
          actCost: 3000,
          foodName: "Multi-Cuisine Dual Restaurant",
          foodDesc: "Vegetarian, Jain, and Seafood kitchen",
          foodCost: 1500,
        }),
      },
      {
        variant: "premium",
        label: "Experience Plan",
        relaxVsAdventure: 3, // Matches Harsh, penalizes slow-paced Kalpesh & Meera
        detailedDays: makeDays({
          stayCost: 18000,
          actName: "Mountain Ridge Trek & Rafting",
          actDesc: "High adventure scenic trail",
          actCost: 6000,
          foodName: "Seafood & Veg Grill",
          foodDesc: "Dual-kitchen dining with veg options",
          foodCost: 2000,
        }),
      },
    ];

    const result = evaluateAndSelectLeastMisery({
      candidates,
      travelerRoster: fiveRoster,
      memberProfiles: fiveProfiles,
      groupBudget: 300000,
      vegVsNonVeg: 2,
      cultureVsScenery: 2,
      costSharingMode: "proportional_to_budget",
    });

    const feasible = result.evaluations.filter((e) => e.isFeasible);
    const minMaxRegret = Math.min(...feasible.map((e) => e.maxRegret));

    expect(result.winner.isFeasible).toBe(true);
    expect(result.winner.maxRegret).toBe(minMaxRegret);
    expect(result.winner.variant).toBe("balanced");
  });

  it("keeps pending/invited members null and excluded across all 3 candidates", () => {
    const basePlan = generateUnifiedPlan("Kerala", "2026-12-01", ["Kalpesh"], 300000, 4);
    const candidates = generateThreeCandidateItineraries(basePlan.detailedDays, 2);

    const roster = [
      { name: "Kalpesh", regretScore: 0, isJoined: true, individualBudget: 60000 },
      { name: "Member 2", regretScore: null, isJoined: false, individualBudget: null },
      { name: "Member 3", regretScore: null, isJoined: false, individualBudget: null },
      { name: "Member 4", regretScore: null, isJoined: false, individualBudget: null },
      { name: "Member 5", regretScore: null, isJoined: false, individualBudget: null },
    ];

    const result = evaluateAndSelectLeastMisery({
      candidates,
      travelerRoster: roster,
      memberProfiles: [fiveProfiles[0]],
      groupBudget: 300000,
      vegVsNonVeg: 1,
      cultureVsScenery: 2,
    });

    result.evaluations.forEach((ev) => {
      const joined = ev.travelerScores.filter((s) => s.isJoined);
      const pending = ev.travelerScores.filter((s) => !s.isJoined);
      expect(joined).toHaveLength(1);
      expect(pending).toHaveLength(4);
      pending.forEach((p) => expect(p.regretScore).toBeNull());
      expect(ev.maxRegret).toBe(ev.avgRegret);
      expect(ev.fairnessGap).toBe(0);
    });
  });

  it("prioritizes minimum maximum regret even when another candidate has lower average regret", () => {
    const twoMembers = [fiveProfiles[0], fiveProfiles[1]];
    const twoRoster = twoMembers.map((p) => ({
      name: p.name,
      regretScore: 0,
      isJoined: true,
      individualBudget: p.individualBudget,
    }));

    const candidates: CandidateItineraryInput[] = [
      {
        variant: "budget",
        label: "Budget Plan",
        relaxVsAdventure: 1, // Great for Kalpesh (slow, veg), terrible for Harsh (fast, non-veg) -> high maxRegret
        detailedDays: makeDays({
          stayCost: 5000,
          actName: "Quiet Heritage Spa Walk",
          actDesc: "Slow cultural walk",
          actCost: 1000,
          foodName: "Pure Veg Sadhya",
          foodDesc: "Vegetarian meal",
          foodCost: 500,
        }),
      },
      {
        variant: "balanced",
        label: "Balanced Plan",
        relaxVsAdventure: 2, // Balanced for both -> lower maxRegret
        detailedDays: makeDays({
          stayCost: 8000,
          actName: "Scenic Heritage Cruise",
          actDesc: "Balanced scenic & cultural cruise",
          actCost: 2000,
          foodName: "Multi-Cuisine Dual Kitchen",
          foodDesc: "Vegetarian and Seafood dishes",
          foodCost: 1000,
        }),
      },
    ];

    const res = evaluateAndSelectLeastMisery({
      candidates,
      travelerRoster: twoRoster,
      memberProfiles: twoMembers,
      groupBudget: 200000,
      vegVsNonVeg: 2,
      cultureVsScenery: 2,
    });

    const budgetEv = res.evaluations.find((e) => e.variant === "budget")!;
    const balancedEv = res.evaluations.find((e) => e.variant === "balanced")!;

    expect(balancedEv.maxRegret).toBeLessThan(budgetEv.maxRegret);
    expect(res.winner.variant).toBe("balanced");
  });

  it("tie-breaks equal maxRegret by avgRegret, then lower cost", () => {
    const singleProfile = [fiveProfiles[0]];
    const singleRoster = [
      { name: "Kalpesh", regretScore: 0, isJoined: true, individualBudget: 60000 },
    ];
    const sharedDays = makeDays({
      stayCost: 5000,
      actName: "Heritage Fort Walk",
      actDesc: "Cultural walk",
      actCost: 1000,
      foodName: "Pure Veg South Indian",
      foodDesc: "Vegetarian food",
      foodCost: 500,
    });
    const pricierIdenticalDays = makeDays({
      stayCost: 10000,
      actName: "Heritage Fort Walk",
      actDesc: "Cultural walk",
      actCost: 1000,
      foodName: "Pure Veg South Indian",
      foodDesc: "Vegetarian food",
      foodCost: 500,
    });

    const res = evaluateAndSelectLeastMisery({
      candidates: [
        { variant: "premium", label: "Experience Plan", relaxVsAdventure: 1, detailedDays: pricierIdenticalDays },
        { variant: "budget", label: "Budget Plan", relaxVsAdventure: 1, detailedDays: sharedDays },
      ],
      travelerRoster: singleRoster,
      memberProfiles: singleProfile,
      groupBudget: 200000,
      vegVsNonVeg: 1,
      cultureVsScenery: 1,
    });

    expect(res.winner.variant).toBe("budget");
    expect(res.hasDistinctCandidates).toBe(true);
  });

  it("handles all candidates infeasible and reports insufficient distinct candidates", () => {
    const identicalDays = makeDays({
      stayCost: 50000,
      actName: "Heritage Fort Walk",
      actDesc: "Cultural walk",
      actCost: 20000,
      foodName: "Pure Veg South Indian",
      foodDesc: "Vegetarian food",
      foodCost: 10000,
    });

    const candidates = generateThreeCandidateItineraries(identicalDays, 2);
    const res = evaluateAndSelectLeastMisery({
      candidates,
      travelerRoster: fiveRoster,
      memberProfiles: fiveProfiles,
      groupBudget: 100000, // All exceed group budget (80000 * 5 = 400000)
      vegVsNonVeg: 2,
      cultureVsScenery: 2,
    });

    expect(res.allInfeasible).toBe(true);
    expect(res.hasDistinctCandidates).toBe(false);
    expect(res.distinctCandidateNote).toBeDefined();
    expect(res.selectionSummary).toContain("fallback");
  });
});
