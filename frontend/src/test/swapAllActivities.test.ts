import { describe, it, expect } from "vitest";
import {
  getChennaiPlan,
  getKashmirInitialPlan,
  getGoaPlan,
  getDynamicUniversalPlan,
  generateUnifiedPlan,
} from "../data/kashmirPlan";

describe("Unified Activity Swapping across ALL activities in trip", () => {
  it("ensures EVERY activity across ALL days in Kashmir has at least 2 swap options", () => {
    const plan = getKashmirInitialPlan("2026-10-18", ["kalpesh", "abc", "Harsh"], 96000, 4);
    expect(plan.detailedDays.length).toBe(4);

    plan.detailedDays.forEach((day, dayIdx) => {
      expect(day.activities.length).toBeGreaterThanOrEqual(3);
      day.activities.forEach((activity, actIdx) => {
        expect(
          activity.swapOptions,
          `Kashmir Day ${dayIdx + 1} Activity ${actIdx + 1} (${activity.name}) must have swapOptions`
        ).toBeDefined();
        expect(
          activity.swapOptions!.length,
          `Kashmir Day ${dayIdx + 1} Activity ${actIdx + 1} (${activity.name}) must have at least 2 swap options`
        ).toBeGreaterThanOrEqual(2);

        // Check impacts
        activity.swapOptions!.forEach((opt) => {
          expect(opt.name.length).toBeGreaterThan(0);
          expect(opt.travelerImpacts.length).toBeGreaterThanOrEqual(3);
        });
      });
    });
  });

  it("ensures EVERY activity across ALL days in Chennai has at least 2 swap options", () => {
    const plan = getChennaiPlan("2026-10-18", ["kalpesh", "abc", "Harsh"], 112500, 4);
    expect(plan.detailedDays.length).toBe(4);

    plan.detailedDays.forEach((day, dayIdx) => {
      day.activities.forEach((activity, actIdx) => {
        expect(
          activity.swapOptions,
          `Chennai Day ${dayIdx + 1} Activity ${actIdx + 1} (${activity.name}) must have swapOptions`
        ).toBeDefined();
        expect(
          activity.swapOptions!.length,
          `Chennai Day ${dayIdx + 1} Activity ${actIdx + 1} (${activity.name}) must have at least 2 swap options`
        ).toBeGreaterThanOrEqual(2);
      });
    });
  });

  it("ensures EVERY activity across ALL days in Goa has at least 2 swap options", () => {
    const plan = getGoaPlan("2026-10-18", ["kalpesh", "abc"], 85000, 4);
    expect(plan.detailedDays.length).toBe(4);

    plan.detailedDays.forEach((day, dayIdx) => {
      day.activities.forEach((activity, actIdx) => {
        expect(
          activity.swapOptions,
          `Goa Day ${dayIdx + 1} Activity ${actIdx + 1} (${activity.name}) must have swapOptions`
        ).toBeDefined();
        expect(
          activity.swapOptions!.length,
          `Goa Day ${dayIdx + 1} Activity ${actIdx + 1} (${activity.name}) must have at least 2 swap options`
        ).toBeGreaterThanOrEqual(2);
      });
    });
  });

  it("ensures ANY dynamic destination generator gives swap options to every activity", () => {
    const plan = getDynamicUniversalPlan("Jaipur", "2026-11-01", ["kalpesh", "Harsh"], 70000, 5);
    expect(plan.detailedDays.length).toBe(5);

    plan.detailedDays.forEach((day, dayIdx) => {
      day.activities.forEach((activity, actIdx) => {
        expect(
          activity.swapOptions,
          `Jaipur Day ${dayIdx + 1} Activity ${actIdx + 1} (${activity.name}) must have swapOptions`
        ).toBeDefined();
        expect(activity.swapOptions!.length).toBeGreaterThanOrEqual(2);
      });
    });
  });

  it("generateUnifiedPlan routes and guarantees all activities are swappable", () => {
    const destinations = ["Chennai", "Kashmir", "Goa", "Mumbai", "Paris"];
    destinations.forEach((dest) => {
      const plan = generateUnifiedPlan(dest, "2026-10-18", ["kalpesh", "abc"], 100000, 4);
      plan.detailedDays.forEach((day) => {
        day.activities.forEach((act) => {
          expect(act.swapOptions).toBeDefined();
          expect(act.swapOptions!.length).toBeGreaterThanOrEqual(2);
        });
      });
    });
  });
});
