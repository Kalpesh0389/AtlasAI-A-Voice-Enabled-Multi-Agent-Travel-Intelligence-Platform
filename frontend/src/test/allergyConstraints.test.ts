import { describe, it, expect } from "vitest";
import {
  buildGroupDietaryAndAllergyContext,
  type GroupPreferenceSummary,
} from "@/services/aiPlanner";
import { calculateJoinedMemberRegret } from "@/lib/regretCalculator";

describe("Allergies as Hard Dining Constraints (Separate from Preferences)", () => {
  const baseGroup: GroupPreferenceSummary = {
    totalTravelers: 2,
    dietCounts: { vegetarian: 1, "non-vegetarian": 1 },
    hasVeg: true,
    hasNonVeg: true,
    hasVeganOrJain: false,
    cuisines: ["South Indian", "Seafood"],
    allAllergies: ["Peanuts", "Shellfish"],
    members: [
      {
        id: "u1",
        name: "Kalpesh",
        role: "organizer",
        diet: "vegetarian",
        dietLabel: "Vegetarian 🥦",
        cuisines: ["South Indian"],
        allergies: ["Peanuts"],
        pace: "moderate",
        notes: "Loves filter coffee",
        individualBudget: 60000,
      },
      {
        id: "u2",
        name: "Harsh",
        role: "member",
        diet: "non-vegetarian",
        dietLabel: "Non-Vegetarian 🍗",
        cuisines: ["Seafood"],
        allergies: ["Shellfish"],
        pace: "moderate",
        individualBudget: 55000,
      },
    ],
  };

  it("emits allergies as non-negotiable hard dining constraints separate from cuisine preferences", () => {
    const ctx = buildGroupDietaryAndAllergyContext(baseGroup);

    expect(ctx).toContain("HARD SAFETY & ALLERGY CONSTRAINTS (NON-NEGOTIABLE — NOT A PREFERENCE SCORE)");
    expect(ctx).toContain("Strictly Prohibited Allergens: Peanuts, Shellfish");
    expect(ctx).toContain("HARD DINING CONSTRAINT: NEVER recommend dishes, street food stalls, or restaurants centered around [Peanuts, Shellfish]");
    expect(ctx).toContain("Group Preferred Cuisines (Preference): South Indian, Seafood");
    expect(ctx).toContain("HARD ALLERGIES = [Peanuts]");
    expect(ctx).toContain("HARD ALLERGIES = [Shellfish]");
  });

  it("does not include hard allergy section when no allergies are present", () => {
    const noAllergyGroup: GroupPreferenceSummary = {
      ...baseGroup,
      allAllergies: [],
      members: baseGroup.members.map((m) => ({ ...m, allergies: [] })),
    };

    const ctx = buildGroupDietaryAndAllergyContext(noAllergyGroup);
    expect(ctx).not.toContain("HARD SAFETY & ALLERGY CONSTRAINTS");
    expect(ctx).not.toContain("HARD ALLERGIES");
  });

  it("does not alter preference regret scores based on hard allergy constraints", () => {
    const withoutAllergies = { ...baseGroup.members[0], allergies: [] };
    const withAllergies = { ...baseGroup.members[0], allergies: ["Peanuts", "Tree Nuts"] };

    const plan = { vegVsNonVeg: 2, relaxVsAdventure: 2, cultureVsScenery: 2, preset: "balanced" as const };
    const r1 = calculateJoinedMemberRegret(withoutAllergies, plan);
    const r2 = calculateJoinedMemberRegret(withAllergies, plan);

    expect(r1.regretScore).toBe(r2.regretScore);
  });
});
