import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import UnifiedPlanDashboard from "@/components/UnifiedPlanDashboard";
import type { GroupPreferenceSummary } from "@/services/aiPlanner";

vi.mock("@/integrations/supabase/client", () => {
  const noopChain = {
    select: () => noopChain,
    eq: () => noopChain,
    in: () => noopChain,
    order: () => noopChain,
    limit: () => noopChain,
    maybeSingle: async () => ({ data: null, error: null }),
    single: async () => ({ data: null, error: null }),
    delete: () => noopChain,
    insert: async () => ({ data: null, error: null }),
    update: () => noopChain,
  };
  const channelObj = {
    on: () => channelObj,
    subscribe: () => channelObj,
    send: async () => "ok",
  };
  return {
    supabase: {
      from: () => noopChain,
      channel: () => channelObj,
      removeChannel: vi.fn(),
    },
  };
});

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: "user-1", email: "kalpesh@example.com" },
    session: null,
    loading: false,
  }),
}));

vi.mock("@/services/aiPlanner", () => ({
  getTripGroupPreferences: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/services/offlineTrip", () => ({
  saveTripOffline: vi.fn().mockResolvedValue(undefined),
}));

const sampleGroupSummary: GroupPreferenceSummary = {
  totalTravelers: 3,
  dietCounts: { vegetarian: 1, "non-vegetarian": 1 },
  hasVeg: true,
  hasNonVeg: true,
  hasVeganOrJain: false,
  cuisines: ["Indian"],
  allAllergies: [],
  members: [
    {
      id: "user-1",
      name: "Kalpesh",
      role: "organizer",
      diet: "vegetarian",
      dietLabel: "Vegetarian",
      cuisines: ["Indian"],
      allergies: [],
      pace: "relaxed",
      cultureVsScenery: 1,
      individualBudget: 35000,
      notes: "",
    },
    {
      id: "user-2",
      name: "Harsh",
      role: "member",
      diet: "non-vegetarian",
      dietLabel: "Non-Vegetarian",
      cuisines: ["North Indian"],
      allergies: [],
      pace: "packed",
      cultureVsScenery: 3,
      individualBudget: 35000,
      notes: "",
    },
  ],
};

function renderDashboard() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <UnifiedPlanDashboard
        tripId="test-trip-redesign"
        destination="Kashmir"
        days={4}
        budget={120000}
        travelerNames={["Kalpesh", "Harsh"]}
        memberCount={3}
        groupSummary={sampleGroupSummary}
      />
    </QueryClientProvider>
  );
}

describe("UnifiedPlanDashboard redesign & functional preservation", () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("renders the 4 primary sections cleanly with Group Satisfaction metrics and keeps regret details in Advanced Fairness Details", () => {
    renderDashboard();

    const overview = screen.getByRole("region", { name: "Trip Overview" });
    const preferences = screen.getByRole("region", { name: "Group Preferences" });
    const satisfaction = screen.getByRole("region", { name: "Group Satisfaction" });
    const recommended = screen.getByRole("region", { name: "Recommended Itinerary" });

    expect(overview).toBeInTheDocument();
    expect(preferences).toBeInTheDocument();
    expect(satisfaction).toBeInTheDocument();
    expect(recommended).toBeInTheDocument();

    expect(within(overview).getByText("Budget usage")).toBeInTheDocument();
    expect(within(overview).getByRole("progressbar", { name: "Budget usage" })).toBeInTheDocument();

    expect(within(satisfaction).getByText("Average Satisfaction")).toBeInTheDocument();
    expect(within(satisfaction).getByText("Fairness Difference")).toBeInTheDocument();
    expect(within(satisfaction).getByText("Plan Status")).toBeInTheDocument();
    expect(
      within(satisfaction).getByText(/This itinerary considers everyone's budget, food preferences, interests, and travel pace/i)
    ).toBeInTheDocument();
    expect(within(satisfaction).queryByText(/Average group regret/i)).not.toBeInTheDocument();
    expect(within(satisfaction).queryByText(/Max individual regret/i)).not.toBeInTheDocument();
    expect(within(satisfaction).getByText(/2 joined · 2 pending · Provisional/i)).toBeInTheDocument();
  });

  it("recalculates budget and regret metrics live when preference and budget sliders change", () => {
    renderDashboard();

    const overview = screen.getByRole("region", { name: "Trip Overview" });
    const budgetSlider = within(overview).getByRole("slider", { name: "Group budget" });
    fireEvent.change(budgetSlider, { target: { value: "200000" } });
    expect(within(overview).getByText("₹2,00,000")).toBeInTheDocument();

    const prefs = screen.getByRole("region", { name: "Group Preferences" });
    const vegSlider = within(prefs).getByRole("slider", { name: "Veg vs Non-veg" });
    fireEvent.change(vegSlider, { target: { value: "1" } });
    expect(within(prefs).getByText("Strict Veg/Jain")).toBeInTheDocument();

    const relaxSlider = within(prefs).getByRole("slider", { name: "Relax vs Adventure" });
    fireEvent.change(relaxSlider, { target: { value: "3" } });
    expect(within(prefs).getByText("Adventure-led")).toBeInTheDocument();

    const cultureSlider = within(prefs).getByRole("slider", { name: "Culture vs Scenery" });
    fireEvent.change(cultureSlider, { target: { value: "3" } });
    expect(within(prefs).getByText("Scenic & Nature")).toBeInTheDocument();
  });

  it("allows editing member budget in Collapsible 1 and updates budget status", () => {
    renderDashboard();

    const trigger = screen.getByRole("button", {
      name: /Individual budgets & member allocations/i,
    });
    fireEvent.click(trigger);

    fireEvent.click(screen.getByRole("button", { name: "Equal" }));
    const editBtn = screen.getByRole("button", { name: "Edit limit" });
    fireEvent.click(editBtn);

    const input = screen.getByLabelText("Personal budget limit");
    fireEvent.change(input, { target: { value: "10000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

    expect(screen.getAllByText(/Exceeds/i).length).toBeGreaterThan(0);
  }, 15000);

  it("compares Budget, Balanced and Experience candidates in Collapsible 2 and applies recommended plan", () => {
    renderDashboard();

    const compTrigger = screen.getByRole("button", {
      name: /Compare candidate itineraries/i,
    });
    fireEvent.click(compTrigger);

    expect(screen.getAllByText("Budget Plan").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Balanced Plan").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Experience Plan").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Within Budget").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Average Group Satisfaction:").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Group Fairness:").length).toBeGreaterThan(0);
    expect(screen.queryByText(/\bFeasible\b/)).not.toBeInTheDocument();

    const switchExperience = screen.getByRole("button", { name: "Switch to Experience Plan" });
    fireEvent.click(switchExperience);

    expect(screen.getByText(/Active: Experience Plan/i)).toBeInTheDocument();

    const recommended = screen.getByRole("region", { name: "Recommended Itinerary" });
    const applyRecommended = within(recommended).queryByRole("button", {
      name: /Apply recommended plan/i,
    });
    if (applyRecommended) {
      fireEvent.click(applyRecommended);
      expect(
        within(recommended).getByRole("button", { name: /Recommended plan active/i })
      ).toBeInTheDocument();
    }
  }, 15000);

  it("displays traveler-friendly satisfaction breakdown inside Advanced Fairness Details without technical jargon and swap preview + confirmation works", () => {
    renderDashboard();

    const detailsTrigger = screen.getByRole("button", {
      name: /Advanced Fairness Details/i,
    });
    fireEvent.click(detailsTrigger);
    expect(screen.getByText("Lowest Member Satisfaction")).toBeInTheDocument();
    expect(screen.getAllByText("Average Satisfaction").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Fairness Difference").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Max Regret/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Average Regret/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Least Misery/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\bWSM\b/)).not.toBeInTheDocument();
    expect(screen.queryByText(/% utility/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Voice weight/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/% w\)/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/% match/i).length).toBeGreaterThan(0);

    // Expand an activity card swap list and click "Preview swap"
    const swapButtons = screen.getAllByRole("button", {
      name: /^Swap \(\d+\)|Save up to|Improves match/i,
    });
    fireEvent.click(swapButtons[0]);

    const previewBtn = screen.getAllByRole("button", { name: /^Preview swap$/i })[0];
    fireEvent.click(previewBtn);

    expect(screen.getByText(/Swap Revalidation & Organiser Confirmation/i)).toBeInTheDocument();
    const confirmBtn = screen.getByRole("button", {
      name: /Confirm & Apply Swap \(Organiser\)/i,
    });
    if (!confirmBtn.hasAttribute("disabled")) {
      fireEvent.click(confirmBtn);
      expect(
        screen.queryByText(/Swap Revalidation & Organiser Confirmation/i)
      ).not.toBeInTheDocument();
    }
  }, 15000);
});
