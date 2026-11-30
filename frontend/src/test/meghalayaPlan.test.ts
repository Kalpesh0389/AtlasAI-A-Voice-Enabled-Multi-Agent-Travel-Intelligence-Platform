import { describe, it, expect } from "vitest";
import { getMeghalayaPlanData } from "@/data/meghalayaPlan";
import { formatCurrency } from "@/lib/currency";

describe("Meghalaya Plan B — Counterfactual & 15 Dec to 22 Dec Itinerary Verification", () => {
  const planData = getMeghalayaPlanData("2026-12-15", 8);

  it("should provide 3 counterfactual plans with balanced Plan B recommended", () => {
    expect(planData.plans).toHaveLength(3);
    expect(planData.recommendation).toBe("balanced");
    expect(planData.comparison_note).toContain(
      "The balanced plan offers iconic sights and comfortable veg/Jain dining",
    );
  });

  it("should match Plan B metadata, group regret, and traveler regret values", () => {
    const planB = planData.plans.find((p) => p.variant === "balanced")!;
    expect(planB).toBeDefined();
    expect(planB.label).toBe("Meghalaya Highlights – Balanced Value");
    expect(planB.tagline).toBe("Best of hills, culture, and cuisine within budget");
    expect(planB.regret_score).toBe(0.2);

    // Traveler regrets: Harsh 22%, kalpesh 18%, abc 20%
    const harsh = planB.traveler_regrets.find((r) => r.name.toLowerCase() === "harsh");
    const kalpesh = planB.traveler_regrets.find((r) => r.name.toLowerCase() === "kalpesh");
    const abc = planB.traveler_regrets.find((r) => r.name.toLowerCase() === "abc");

    expect(harsh?.regret_score).toBe(0.22);
    expect(kalpesh?.regret_score).toBe(0.18);
    expect(abc?.regret_score).toBe(0.2);

    // Pros & Cons
    expect(planB.pros).toContain("Mid‑range comfort");
    expect(planB.pros).toContain("All major sights covered");
    expect(planB.pros).toContain("Jain‑safe fine‑dining options");

    expect(planB.cons).toContain("Higher cost than budget plan");
    expect(planB.cons).toContain("Moderate travel fatigue");
    expect(planB.cons).toContain("Limited luxury spa");
  });

  it("should correctly group activities across all 8 days from 15 Dec to 22 Dec", () => {
    const planB = planData.plans.find((p) => p.variant === "balanced")!;

    const daysMap = planB.activities.reduce((acc, act) => {
      const d = new Date(act.start_time);
      const day = d.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
      });
      if (!acc[day]) acc[day] = [];
      acc[day].push(act);
      return acc;
    }, {} as Record<string, typeof planB.activities>);

    const days = Object.keys(daysMap);
    expect(days).toEqual([
      "Tue, 15 Dec",
      "Wed, 16 Dec",
      "Thu, 17 Dec",
      "Fri, 18 Dec",
      "Sat, 19 Dec",
      "Sun, 20 Dec",
      "Mon, 21 Dec",
      "Tue, 22 Dec",
    ]);
    expect(daysMap["Tue, 15 Dec"]).toHaveLength(6);
    expect(daysMap["Wed, 16 Dec"]).toHaveLength(6);
    expect(daysMap["Thu, 17 Dec"]).toHaveLength(6);
    expect(daysMap["Fri, 18 Dec"]).toHaveLength(6);
    expect(daysMap["Sat, 19 Dec"]).toHaveLength(6);
    expect(daysMap["Sun, 20 Dec"]).toHaveLength(6);
    expect(daysMap["Mon, 21 Dec"]).toHaveLength(6);
    expect(daysMap["Tue, 22 Dec"]).toHaveLength(6);
    expect(planB.activities).toHaveLength(48);
  });

  it("should have the exact activities and formatted times for Day 1 (Tue, 15 Dec)", () => {
    const planB = planData.plans.find((p) => p.variant === "balanced")!;
    const day1Acts = planB.activities.filter((a) => {
      const d = new Date(a.start_time);
      return (
        d.toLocaleDateString("en-IN", {
          weekday: "short",
          day: "numeric",
          month: "short",
        }) === "Tue, 15 Dec"
      );
    });

    const expected = [
      {
        name: "Premium Guesthouse Check‑in",
        desc: "Comfortable rooms with veg breakfast buffet",
        time: "08:00 am",
        location: "Hillview Guesthouse",
        cost: 3600,
        costStr: "₹3,600.00",
        rating: 4.6,
        note: "Separate veg/Jain plates",
      },
      {
        name: "Breakfast at Café Shillong",
        desc: "Pure‑veg continental breakfast",
        time: "09:45 am",
        location: "Café Shillong",
        cost: 900,
        costStr: "₹900.00",
        rating: 4.4,
        note: "Jain options available",
      },
      {
        name: "Ward's Lake & Botanical Garden Stroll",
        desc: "Horseshoe-shaped lake surrounded by gardens & wooden bridge",
        time: "11:30 am",
        location: "Ward's Lake, Shillong",
        cost: 200,
        costStr: "₹200.00",
        rating: 4.6,
        note: "Peaceful paved walking trail with paddle boating",
      },
      {
        name: "Lunch at Green Leaf Restaurant",
        desc: "North Indian veg thali with Jain customizations",
        time: "02:00 pm",
        location: "Green Leaf, Shillong",
        cost: 1200,
        costStr: "₹1,200.00",
        rating: 4.5,
        note: "No onion/garlic for Jain",
      },
      {
        name: "Don Bosco Museum of Indigenous Cultures",
        desc: "7-storey cultural gallery with North East tribal artifacts & skywalk",
        time: "04:30 pm",
        location: "Don Bosco Museum, Mawlai",
        cost: 300,
        costStr: "₹300.00",
        rating: 4.8,
        note: "Elevator accessible, comprehensive tribal heritage exhibits",
      },
      {
        name: "Evening Dinner at Veg Fusion Bistro",
        desc: "Creative veg dishes, Jain‑friendly tasting menu",
        time: "07:30 pm",
        location: "Veg Fusion Bistro",
        cost: 1500,
        costStr: "₹1,500.00",
        rating: 4.6,
        note: "Fine‑dining ambience",
      },
    ];

    expect(day1Acts).toHaveLength(expected.length);

    expected.forEach((exp, idx) => {
      const act = day1Acts[idx];
      expect(act.name).toBe(exp.name);
      expect(act.description).toBe(exp.desc);
      expect(act.location_name).toBe(exp.location);
      expect(act.cost).toBe(exp.cost);
      expect(formatCurrency(act.cost, "India")).toBe(exp.costStr);
      expect(act.review_score).toBe(exp.rating);
      expect(act.notes).toBe(exp.note);

      const timeFormatted = new Date(act.start_time).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      });
      expect(timeFormatted).toBe(exp.time);
    });
  });
});
