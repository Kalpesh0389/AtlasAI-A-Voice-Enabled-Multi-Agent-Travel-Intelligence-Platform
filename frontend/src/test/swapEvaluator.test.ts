import { describe, it, expect } from "vitest";
import { evaluateActivitySwap, findBestFairnessSwap } from "@/lib/swapEvaluator";
import type { ActivitySwapOption, DayDetailedPlan, TravelerRegretScore } from "@/data/kashmirPlan";
import type { GroupMemberProfile } from "@/services/aiPlanner";

const members: GroupMemberProfile[] = [
  {
    id: "u1",
    name: "Kalpesh",
    role: "organizer",
    diet: "vegetarian",
    dietLabel: "Vegetarian",
    cuisines: ["South Indian"],
    allergies: ["Peanuts"],
    pace: "slow",
    individualBudget: 50000,
  },
  {
    id: "u2",
    name: "Harsh",
    role: "member",
    diet: "non-vegetarian",
    dietLabel: "Non-Vegetarian",
    cuisines: ["Seafood"],
    allergies: [],
    pace: "moderate",
    individualBudget: 40000,
  },
];

const roster: TravelerRegretScore[] = [
  { name: "Kalpesh", regretScore: 0, isJoined: true, individualBudget: 50000 },
  { name: "Harsh", regretScore: 0, isJoined: true, individualBudget: 40000 },
  { name: "Member 3", regretScore: null, isJoined: false, individualBudget: null },
];

const baseDays: DayDetailedPlan[] = [
  {
    dayNumber: 1,
    dayLabel: "MON",
    dayDateNum: "1",
    fullDateStr: "Mon, 1 Dec",
    activities: [
      {
        id: "a1",
        name: "Kochi Steep Mountain Hike",
        description: "Fast-paced steep hike in Kochi hills",
        location_name: "Kochi Hills",
        time: "09:00 am",
        start_time: "2026-12-01T09:00:00+05:30",
        end_time: "2026-12-01T12:00:00+05:30",
        category: "attraction",
        cost: 5000,
        rating: 4.5,
        swapOptions: [
          {
            id: "opt-cultural",
            name: "Kochi Heritage Fort & Scenic Stroll",
            subtitle: "Relaxed cultural heritage walk & scenic waterfront · 09:30 am",
            costDelta: -1000,
            costDeltaStr: "—₹1,000",
            groupDeltaStr: "Group —3%",
            // Deliberately misleading synthetic impacts to verify they are ignored
            travelerImpacts: [
              { traveler: "Kalpesh", delta: 0.2, text: "Kalpesh +20%", badgeType: "orange" },
              { traveler: "Harsh", delta: 0.2, text: "Harsh +20%", badgeType: "orange" },
            ],
          },
          {
            id: "opt-expensive",
            name: "Kochi Private Yacht Charter",
            subtitle: "Luxury sea charter · 09:30 am",
            costDelta: 40000,
            costDeltaStr: "+₹40,000",
            groupDeltaStr: "Group +2%",
            travelerImpacts: [],
          },
        ],
      },
      {
        id: "a2",
        name: "Kochi Dual Kitchen Lunch",
        description: "Multi-cuisine Vegetarian and Seafood restaurant in Kochi",
        location_name: "Fort Kochi",
        time: "01:00 pm",
        start_time: "2026-12-01T13:00:00+05:30",
        end_time: "2026-12-01T14:30:00+05:30",
        category: "food",
        cost: 2000,
        rating: 4.7,
        swapOptions: [
          {
            id: "opt-peanut",
            name: "Peanut Chicken Grill Dinner",
            subtitle: "Roasted peanut skewers & grilled meat · 01:00 pm",
            costDelta: -500,
            costDeltaStr: "—₹500",
            groupDeltaStr: "Group 0%",
            travelerImpacts: [],
          },
          {
            id: "opt-munnar-route",
            name: "Munnar Tea Valley Cafe",
            subtitle: "Vegetarian tea garden cafe · 01:00 pm",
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

describe("Stage 3: Deterministic Activity Swap Evaluation & Revalidation", () => {
  it("evaluates replacement activity attributes directly (ignoring synthetic travelerImpacts) and excludes pending members", () => {
    const opt = baseDays[0].activities[0].swapOptions![0];
    const res = evaluateActivitySwap({
      detailedDays: baseDays,
      dayIdx: 0,
      targetActivityId: "a1",
      swapOption: opt,
      travelerRoster: roster,
      memberProfiles: members,
      groupBudget: 150000,
      vegVsNonVeg: 2,
      relaxVsAdventure: 1,
      cultureVsScenery: 1,
      costSharingMode: "proportional_to_budget",
    })!;

    expect(res).not.toBeNull();
    expect(res.revalidation.isFeasible).toBe(true);
    expect(res.memberDeltas).toHaveLength(2); // Pending Member 3 excluded
    expect(res.updatedTravelerScores[2].regretScore).toBeNull();

    // Kalpesh (slow, cultural) improves despite misleading +20% synthetic travelerImpacts
    const kalpeshDelta = res.memberDeltas.find((m) => m.name === "Kalpesh")!;
    expect(kalpeshDelta.deltaPct).toBeLessThanOrEqual(0);
    expect(res.groupCostDelta).toBe(-3000); // -1000 * 3 members
  });

  it("rejects swaps that violate hard allergy or strict dietary constraints", () => {
    const peanutOpt = baseDays[0].activities[1].swapOptions![0];
    const res = evaluateActivitySwap({
      detailedDays: baseDays,
      dayIdx: 0,
      targetActivityId: "a2",
      swapOption: peanutOpt,
      travelerRoster: roster,
      memberProfiles: members,
      groupBudget: 150000,
      vegVsNonVeg: 2,
      relaxVsAdventure: 2,
      cultureVsScenery: 2,
    })!;

    expect(res.revalidation.hardConstraintsValid).toBe(false);
    expect(res.revalidation.isFeasible).toBe(false);
    expect(res.revalidation.hardViolations.some((v) => v.type === "allergy")).toBe(true);
  });

  it("flags opening-hours mismatch and intra-day route divergence", () => {
    const morningDinnerOpt: ActivitySwapOption = {
      id: "opt-bad-hour",
      name: "Sunset Dinner Cruise",
      subtitle: "Late dinner cruise · 09:00 am",
      costDelta: 0,
      costDeltaStr: "₹0",
      groupDeltaStr: "Group 0%",
      travelerImpacts: [],
    };
    const badHourRes = evaluateActivitySwap({
      detailedDays: baseDays,
      dayIdx: 0,
      targetActivityId: "a1",
      swapOption: morningDinnerOpt,
      travelerRoster: roster,
      memberProfiles: members,
      groupBudget: 150000,
      vegVsNonVeg: 2,
      relaxVsAdventure: 2,
      cultureVsScenery: 2,
    })!;
    expect(badHourRes.revalidation.openingHoursValid).toBe(false);
    expect(badHourRes.revalidation.isFeasible).toBe(false);
    expect(badHourRes.revalidation.hardFailures.length).toBeGreaterThan(0);

    const routeOpt = baseDays[0].activities[1].swapOptions![1];
    const routeRes = evaluateActivitySwap({
      detailedDays: baseDays,
      dayIdx: 0,
      targetActivityId: "a2",
      swapOption: routeOpt,
      travelerRoster: roster,
      memberProfiles: members,
      groupBudget: 150000,
      vegVsNonVeg: 2,
      relaxVsAdventure: 2,
      cultureVsScenery: 2,
    })!;
    expect(routeRes.revalidation.routeFeasible).toBe(false);
    expect(routeRes.revalidation.advisoryWarnings.length).toBeGreaterThan(0);
    expect(routeRes.revalidation.hardFailures).toHaveLength(0);
    expect(routeRes.revalidation.isFeasible).toBe(true);
  });

  it("detects group budget and individual budget overruns on expensive swaps", () => {
    const expensiveOpt = baseDays[0].activities[0].swapOptions![1];
    const res = evaluateActivitySwap({
      detailedDays: baseDays,
      dayIdx: 0,
      targetActivityId: "a1",
      swapOption: expensiveOpt,
      travelerRoster: roster,
      memberProfiles: members,
      groupBudget: 80000,
      vegVsNonVeg: 2,
      relaxVsAdventure: 2,
      cultureVsScenery: 2,
      costSharingMode: "equal",
    })!;

    // (5000 + 40000 + 2000) * 3 = 141000 > 80000 group budget; 47000/member > 40000 Harsh limit
    expect(res.afterEstimatedCost).toBe(141000);
    expect(res.revalidation.exceedsGroupBudget).toBe(true);
    expect(res.revalidation.groupBudgetValid).toBe(false);
    expect(res.revalidation.isFeasible).toBe(false);
    expect(res.revalidation.individualBudgetWarnings.length).toBeGreaterThan(0);
  });

  it("finds the best feasible fairness swap under Least Misery", () => {
    const best = findBestFairnessSwap({
      detailedDays: baseDays,
      travelerRoster: roster,
      memberProfiles: members,
      groupBudget: 150000,
      vegVsNonVeg: 2,
      relaxVsAdventure: 1,
      cultureVsScenery: 1,
      costSharingMode: "proportional_to_budget",
    });

    expect(best).not.toBeNull();
    expect(best!.newActivityName).toBe("Kochi Heritage Fort & Scenic Stroll");
    expect(best!.revalidation.isFeasible).toBe(true);
  });
});
