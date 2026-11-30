import { describe, it, expect } from "vitest";
import {
  calculateEstimatedTripCost,
  computeTripBudgetSummary,
} from "@/lib/budgetMetrics";
import type { DayDetailedPlan, TravelerRegretScore } from "@/data/kashmirPlan";

describe("Stage 1: Group Budget, Explicit Cost-Sharing & Indicators", () => {
  const keralaMembers: TravelerRegretScore[] = [
    { name: "Kalpesh", regretScore: 0.19, isJoined: true, individualBudget: 60000 },
    { name: "Member 2", regretScore: null, isJoined: false, individualBudget: null },
    { name: "Member 3", regretScore: null, isJoined: false, individualBudget: null },
    { name: "Member 4", regretScore: null, isJoined: false, individualBudget: null },
    { name: "Member 5", regretScore: null, isJoined: false, individualBudget: null },
  ];

  it("separates group budget from individual limits and tracks pending members", () => {
    const summary = computeTripBudgetSummary({
      groupBudget: 300000,
      estimatedTripCost: 240000,
      travelerScores: keralaMembers,
    });

    expect(summary.groupBudget).toBe(300000);
    expect(summary.estimatedTripCost).toBe(240000);
    expect(summary.remainingBudget).toBe(60000);
    expect(summary.averageAllocationPerTraveller).toBe(60000);
    expect(summary.setBudgetCount).toBe(1);
    expect(summary.pendingBudgetCount).toBe(4);
    expect(summary.overallIndividualStatus).toBe("Within limit");

    expect(summary.memberBudgets[0]).toMatchObject({
      name: "Kalpesh",
      individualBudget: 60000,
      allocatedShare: 48000,
      status: "Within limit",
    });
    expect(summary.memberBudgets[1]).toMatchObject({
      name: "Member 2",
      individualBudget: null,
      status: "Pending",
    });
  });

  it("uses proportional-to-budget allocation by default instead of blind equal splitting", () => {
    const twoMembers: TravelerRegretScore[] = [
      { name: "Kalpesh", regretScore: 0.15, isJoined: true, individualBudget: 60000 },
      { name: "Harsh", regretScore: 0.25, isJoined: true, individualBudget: 40000 },
    ];

    const proportional = computeTripBudgetSummary({
      groupBudget: 100000,
      estimatedTripCost: 100000,
      travelerScores: twoMembers,
      costSharingMode: "proportional_to_budget",
    });

    expect(proportional.memberBudgets[0].allocatedShare).toBe(60000);
    expect(proportional.memberBudgets[0].status).toBe("Within limit");
    expect(proportional.memberBudgets[1].allocatedShare).toBe(40000);
    expect(proportional.memberBudgets[1].status).toBe("Within limit");

    const equalSplit = computeTripBudgetSummary({
      groupBudget: 100000,
      estimatedTripCost: 100000,
      travelerScores: twoMembers,
      costSharingMode: "equal",
    });

    expect(equalSplit.memberBudgets[0].allocatedShare).toBe(50000);
    expect(equalSplit.memberBudgets[1].allocatedShare).toBe(50000);
    expect(equalSplit.memberBudgets[1].status).toBe("Exceeds limit");

    // Verify exact reconciliation of rounding remainder so total allocated equals estimatedTripCost
    const oddThreeMembers: TravelerRegretScore[] = [
      { name: "A", regretScore: 0.1, isJoined: true, individualBudget: 50000 },
      { name: "B", regretScore: 0.2, isJoined: true, individualBudget: 30000 },
      { name: "C", regretScore: 0.3, isJoined: true, individualBudget: 20000 },
    ];
    const oddProp = computeTripBudgetSummary({
      groupBudget: 100000,
      estimatedTripCost: 100001,
      travelerScores: oddThreeMembers,
      costSharingMode: "proportional_to_budget",
    });
    const sumProp = oddProp.memberBudgets.reduce((s, m) => s + m.allocatedShare, 0);
    expect(sumProp).toBe(100001);

    const oddEqual = computeTripBudgetSummary({
      groupBudget: 100000,
      estimatedTripCost: 100000,
      travelerScores: oddThreeMembers,
      costSharingMode: "equal",
    });
    const sumEqual = oddEqual.memberBudgets.reduce((s, m) => s + m.allocatedShare, 0);
    expect(sumEqual).toBe(100000);
  });

  it("supports custom member cost-sharing allocations", () => {
    const twoMembers: TravelerRegretScore[] = [
      { name: "Kalpesh", regretScore: 0.15, isJoined: true, individualBudget: 70000 },
      { name: "Harsh", regretScore: 0.25, isJoined: true, individualBudget: 35000 },
    ];

    const custom = computeTripBudgetSummary({
      groupBudget: 100000,
      estimatedTripCost: 90000,
      travelerScores: twoMembers,
      costSharingMode: "custom",
      customMemberShares: { Kalpesh: 50000, Harsh: 40000 },
    });

    expect(custom.memberBudgets[0].allocatedShare).toBe(50000);
    expect(custom.memberBudgets[0].status).toBe("Within limit");
    expect(custom.memberBudgets[1].allocatedShare).toBe(40000);
    expect(custom.memberBudgets[1].status).toBe("Exceeds limit");
  });

  it("marks individual status as Exceeds limit when allocated cost exceeds personal limit", () => {
    const summary = computeTripBudgetSummary({
      groupBudget: 300000,
      estimatedTripCost: 350000,
      travelerScores: keralaMembers,
    });

    expect(summary.remainingBudget).toBe(-50000);
    expect(summary.overallIndividualStatus).toBe("Exceeds limit");
    expect(summary.memberBudgets[0].status).toBe("Exceeds limit");
  });

  it("sums activity costs across detailed days scaled to group scope", () => {
    const days: DayDetailedPlan[] = [
      {
        dayNumber: 1,
        dayLabel: "MON",
        dayDateNum: "1",
        fullDateStr: "Mon, 1 Dec",
        activities: [
          {
            id: "a1",
            name: "Stay",
            description: "Hotel",
            location_name: "Kochi",
            time: "10:00",
            start_time: "10:00",
            end_time: "12:00",
            category: "accommodation",
            cost: 12000,
            rating: 4.5,
          },
          {
            id: "a2",
            name: "Dinner",
            description: "Meal",
            location_name: "Kochi",
            time: "20:00",
            start_time: "20:00",
            end_time: "21:30",
            category: "food",
            cost: 3000,
            rating: 4.6,
          },
        ],
      },
    ];

    expect(calculateEstimatedTripCost(days, 300000)).toBe(15000);
    expect(calculateEstimatedTripCost(days, 300000, 5)).toBe(75000);
    expect(calculateEstimatedTripCost([], 300000)).toBe(300000);
  });
});
