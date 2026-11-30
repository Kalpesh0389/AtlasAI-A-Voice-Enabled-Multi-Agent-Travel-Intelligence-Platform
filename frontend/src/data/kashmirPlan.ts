export interface UnifiedActivity {
  id: string;
  name: string;
  description: string;
  location_name: string;
  start_time: string;
  end_time: string;
  category: "accommodation" | "food" | "attraction" | "transport" | "shopping" | "other";
  cost: number;
  estimated_steps: number;
  review_score: number;
  priority: number;
  notes: string;
  satisfaction_tag?: string;
  regret_impact?: {
    traveler: string;
    delta: number;
    text: string;
  };
  location_lat?: number;
  location_lng?: number;
}

export interface DayPlanOption {
  dayNumber: number;
  dayDate: string;
  selected: UnifiedActivity;
  alternative: UnifiedActivity;
}

export interface TravelerRegretScore {
  name: string;
  utility?: number | null; // 0.0 - 1.0 normalized WSM satisfaction for joined members; null when pending
  regretScore: number | null; // 0.0 - 1.0 (1 - utility) for joined members; null when pending
  color?: string;
  isJoined?: boolean;
  hasPreferences?: boolean;
  preferenceSummary?: string;
  individualBudget?: number | null; // Personal spending limit set by the member; null when pending
}

export interface FairnessSuggestion {
  dayNumber: number;
  currentActivityName: string;
  replacementActivityName: string;
  description: string;
  kalpeshBefore: number;
  kalpeshAfter: number;
  abcBefore: number;
  abcAfter: number;
  costDelta: number;
}

export interface ActivitySwapOption {
  id: string;
  name: string;
  subtitle: string;
  costDelta: number;
  costDeltaStr: string;
  groupDeltaStr: string;
  /** @deprecated Legacy placeholder for backward compatibility — ignored by deterministic swapEvaluator */
  travelerImpacts: {
    traveler: string;
    delta: number;
    text: string;
    badgeType: "green" | "orange" | "neutral";
  }[];
}

export interface DetailedActivity {
  id: string;
  name: string;
  description: string;
  location_name: string;
  time: string;
  start_time: string;
  end_time: string;
  category: "accommodation" | "attraction" | "food" | "transport" | "shopping" | "other";
  cost: number;
  rating: number;
  tipNote?: string;
  isExpanded?: boolean;
  swapOptions?: ActivitySwapOption[];
}

export interface DayDetailedPlan {
  dayNumber: number;
  dayLabel: string; // "SUN", "MON"
  dayDateNum: string; // "18", "19"
  fullDateStr: string; // "Sun, 18 Oct"
  hasChanges?: boolean;
  activities: DetailedActivity[];
}

export interface UnifiedItineraryState {
  destination: string;
  title: string;
  subtitle: string;
  preset: "budget" | "balanced" | "premium";
  budget: number;
  relaxVsAdventure: number; // 1 = Mostly relax, 2 = Balanced, 3 = Adventure-led
  vegVsNonVeg: number; // 1 = Strict Veg/Jain, 2 = Balanced, 3 = Non-veg
  cultureVsScenery: number; // 1 = Culture-led, 2 = Balanced, 3 = Scenic
  tripLength: number; // in days
  voiceWeightMode: "equal" | "custom";
  travelerWeight: number; // -100 to +100
  groupRegret: number; // percentage (e.g. 22)
  previousGroupRegret?: number; // e.g. 25
  travelerScores: TravelerRegretScore[];
  fairnessLabel: "Balanced" | "Slightly uneven" | "Needs Improvement";
  fairnessGap: number; // points
  totalCost: number;
  costPerPerson: number;
  days: DayPlanOption[];
  detailedDays: DayDetailedPlan[];
  selectedDayIndex: number;
  fairnessSuggestion: FairnessSuggestion | null;
}

// ── Date Computation Helper ──────────────────────────────────────────────────
export function computeDate(baseDateStr?: string, offsetDays: number = 0): {
  dateStr: string;
  dayLabel: string;
  dayDateNum: string;
  fullDateStr: string;
} {
  let year: number;
  let month: number;
  let day: number;

  if (baseDateStr && /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr)) {
    const parts = baseDateStr.split("-").map(Number);
    year = parts[0];
    month = parts[1] - 1;
    day = parts[2];
  } else {
    const now = new Date();
    year = now.getFullYear();
    month = now.getMonth();
    day = now.getDate();
  }

  const d = new Date(year, month, day + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const dateStr = `${yyyy}-${mm}-${dd}`;

  const dayLabel = d.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase();
  const dayDateNum = String(d.getDate());
  const fullDateStr = d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  return { dateStr, dayLabel, dayDateNum, fullDateStr };
}

function buildTravelerScores(
  travelerNames: string[] = ["kalpesh", "abc", "Harsh"],
  targetCount: number = 4
): TravelerRegretScore[] {
  const result: TravelerRegretScore[] = [];
  const baseNames = travelerNames.length > 0 ? travelerNames : ["kalpesh", "abc", "Harsh"];

  baseNames.forEach((name, idx) => {
    const regretScore = idx === 0 ? 0.24 : idx === 1 ? 0.22 : idx === 2 ? 0.22 : 0.20;
    result.push({
      name: name.split(" ")[0] || name,
      regretScore,
      color: "bg-[#d97706]",
      isJoined: true,
      hasPreferences: true,
    });
  });

  const count = Math.max(targetCount, result.length);
  for (let i = result.length; i < count; i++) {
    result.push({
      name: `Member ${i + 1}`,
      regretScore: null,
      color: "bg-[#d97706]",
      isJoined: false,
      hasPreferences: false,
    });
  }

  return result;
}

// ── Swap Option Builder Helpers ──────────────────────────────────────────────
export function buildSwapTravelerImpacts(
  travelerNames: string[],
  deltas: number[] = [-0.03, -0.02, 0.01, -0.02]
): ActivitySwapOption["travelerImpacts"] {
  const baseNames = travelerNames.length > 0 ? travelerNames : ["kalpesh", "Harsh Tambade", "abc"];
  const count = Math.max(4, baseNames.length);
  const result: ActivitySwapOption["travelerImpacts"] = [];

  for (let i = 0; i < count; i++) {
    const name = i < baseNames.length ? (baseNames[i].split(" ")[0] || baseNames[i]) : `Member ${i + 1}`;
    const delta = deltas[i % deltas.length];
    const sign = delta > 0 ? "+" : delta < 0 ? "—" : "";
    const pct = Math.round(Math.abs(delta) * 100);
    const text = delta === 0 ? `${name} 0%` : `${name} ${sign}${pct}%`;
    const badgeType: "green" | "orange" | "neutral" =
      delta < 0 ? "green" : delta > 0 ? "orange" : "neutral";
    result.push({
      traveler: name,
      delta,
      text,
      badgeType,
    });
  }
  return result;
}

export function createSwapOption(
  id: string,
  name: string,
  subtitle: string,
  costDelta: number,
  groupDeltaPct: number,
  travelerNames: string[],
  deltas?: number[]
): ActivitySwapOption {
  const costDeltaStr =
    costDelta === 0
      ? "₹0"
      : costDelta > 0
      ? `+₹${costDelta.toLocaleString("en-IN")}`
      : `—₹${Math.abs(costDelta).toLocaleString("en-IN")}`;
  const groupDeltaStr =
    groupDeltaPct === 0
      ? "Group 0%"
      : `Group ${groupDeltaPct > 0 ? "+" : "—"}${Math.abs(groupDeltaPct)}%`;

  return {
    id,
    name,
    subtitle,
    costDelta,
    costDeltaStr,
    groupDeltaStr,
    travelerImpacts: buildSwapTravelerImpacts(
      travelerNames,
      deltas || (groupDeltaPct < 0 ? [-0.03, -0.02, 0.01, -0.02] : [0.02, -0.01, 0.03, 0.01])
    ),
  };
}

export function ensureAllActivitiesHaveSwapOptions(
  detailedDays: DayDetailedPlan[],
  travelerNames: string[] = ["kalpesh", "abc"],
  destination: string = "Destination"
): DayDetailedPlan[] {
  const destClean = destination.trim() || "Destination";
  const names = travelerNames.length > 0 ? travelerNames : ["kalpesh", "Harsh Tambade", "abc"];

  return detailedDays.map((day) => {
    const updatedActivities = day.activities.map((act) => {
      // If activity already has at least 2 swap options, ensure impacts match current travelers
      if (act.swapOptions && act.swapOptions.length >= 2) {
        return {
          ...act,
          swapOptions: act.swapOptions.map((opt, optIdx) => ({
            ...opt,
            travelerImpacts:
              opt.travelerImpacts && opt.travelerImpacts.length >= names.length
                ? opt.travelerImpacts
                : buildSwapTravelerImpacts(
                    names,
                    optIdx === 0 ? [-0.03, -0.02, 0.01, -0.02] : [-0.02, -0.04, 0.02, -0.01]
                  ),
          })),
        };
      }

      // Generate contextual swap options for this activity
      const isMorning =
        act.time.includes("am") ||
        act.time.startsWith("08") ||
        act.time.startsWith("09") ||
        act.time.startsWith("10") ||
        act.time.startsWith("11");
      const isEvening =
        act.time.includes("pm") &&
        (act.time.startsWith("04") ||
          act.time.startsWith("05") ||
          act.time.startsWith("06") ||
          act.time.startsWith("07") ||
          act.time.startsWith("08"));

      let opt1Name = "";
      let opt1Sub = "";
      let opt1CostDelta = 0;
      let opt1GroupDelta = -0.4;

      let opt2Name = "";
      let opt2Sub = "";
      let opt2CostDelta = 0;
      let opt2GroupDelta = -0.5;

      switch (act.category) {
        case "accommodation":
          opt1Name = `${destClean} Luxury Boutique Resort & Spa Suite`;
          opt1Sub = `Executive view suite, complimentary breakfast & late checkout · ${act.time}`;
          opt1CostDelta = 2200;
          opt1GroupDelta = -0.6;

          opt2Name = `${destClean} Cozy Heritage Courtyard Homestay`;
          opt2Sub = `Traditional architecture, tranquil garden & warm local hospitality · ${act.time}`;
          opt2CostDelta = -1200;
          opt2GroupDelta = -0.3;
          break;

        case "food":
          if (isEvening) {
            opt1Name = `${destClean} Rooftop Fine Dining Tasting Menu`;
            opt1Sub = `Multi-course signature regional chef tasting with panoramic evening views · ${act.time}`;
            opt1CostDelta = 800;
            opt1GroupDelta = -0.5;

            opt2Name = `${destClean} Historic Food Street Chaat & Sweet Trail`;
            opt2Sub = `Bustling local alleyways tasting legendary snacks, desserts & artisanal tea · ${act.time}`;
            opt2CostDelta = -500;
            opt2GroupDelta = -0.4;
          } else {
            opt1Name = `${destClean} Signature Heritage Banana-Leaf / Royal Feast`;
            opt1Sub = `Authentic multi-dish regional platter with unlimited local delicacies · ${act.time}`;
            opt1CostDelta = 400;
            opt1GroupDelta = -0.4;

            opt2Name = `${destClean} Artisanal Garden Café & Fresh Juices`;
            opt2Sub = `Relaxed open-air garden courtyard serving fresh regional specialties · ${act.time}`;
            opt2CostDelta = -300;
            opt2GroupDelta = -0.3;
          }
          break;

        case "transport":
          opt1Name = `Private Luxury AC SUV Chauffeur Transfer`;
          opt1Sub = `Door-to-door comfort, luggage porter service & express highway route · ${act.time}`;
          opt1CostDelta = 600;
          opt1GroupDelta = -0.3;

          opt2Name = `Express Rail / Shared Airport Shuttle`;
          opt2Sub = `High-frequency express transit skipping traffic, easy terminal drop · ${act.time}`;
          opt2CostDelta = -500;
          opt2GroupDelta = -0.2;
          break;

        case "shopping":
          opt1Name = `GI-Certified Artisan Handloom Guild`;
          opt1Sub = `Exclusive live demonstration and purchase of authentic regional craftwork · ${act.time}`;
          opt1CostDelta = 600;
          opt1GroupDelta = -0.4;

          opt2Name = `Local Street Flea Bazaar & Souvenir Stroll`;
          opt2Sub = `Vibrant street market, handicrafts, local trinkets & bargaining fun · ${act.time}`;
          opt2CostDelta = -400;
          opt2GroupDelta = -0.3;
          break;

        case "attraction":
        default:
          if (isMorning) {
            opt1Name = `${destClean} Old Town Walking & Photography Tour`;
            opt1Sub = `Historic archways, secret alleyways & morning photo spots with certified guide · ${act.time}`;
            opt1CostDelta = 300;
            opt1GroupDelta = -0.4;

            opt2Name = `${destClean} Nature Trail & Scenic Botanical Stroll`;
            opt2Sub = `Peaceful green canopy walk, gentle breeze & quiet morning reflection · ${act.time}`;
            opt2CostDelta = -300;
            opt2GroupDelta = -0.3;
          } else {
            opt1Name = `${destClean} Sunset Viewpoint & Waterside Walk`;
            opt1Sub = `Tranquil waterside promenade, golden hour sunset & cool evening breeze · ${act.time}`;
            opt1CostDelta = -400;
            opt1GroupDelta = -0.5;

            opt2Name = `${destClean} Cultural Performance & Folk Arts Evening`;
            opt2Sub = `Live traditional music, dance recital & cultural immersion · ${act.time}`;
            opt2CostDelta = 700;
            opt2GroupDelta = -0.6;
          }
          break;
      }

      const generatedOptions: ActivitySwapOption[] = [
        createSwapOption(
          `swap-${act.id}-opt1`,
          opt1Name,
          opt1Sub,
          opt1CostDelta,
          opt1GroupDelta,
          names,
          [-0.03, -0.02, 0.01, -0.02]
        ),
        createSwapOption(
          `swap-${act.id}-opt2`,
          opt2Name,
          opt2Sub,
          opt2CostDelta,
          opt2GroupDelta,
          names,
          [-0.02, -0.04, 0.02, -0.01]
        ),
      ];

      return {
        ...act,
        swapOptions: generatedOptions,
      };
    });

    return {
      ...day,
      activities: updatedActivities,
    };
  });
}

// ── 1. Chennai Curated Plan ──────────────────────────────────────────────────
export function getChennaiPlan(
  startDateStr: string = "2026-10-18",
  travelerNames: string[] = ["kalpesh", "abc", "Harsh"],
  tripBudget: number = 112500,
  daysCount: number = 4
): UnifiedItineraryState {
  const effectiveDays = Math.max(1, Math.min(daysCount || 4, 14));
  const t1 = travelerNames[0] || "kalpesh";
  const t2 = travelerNames[1] || "Member 2";

  const allChennaiDaysData: {
    activities: {
      idSuffix: string;
      name: string;
      description: string;
      location_name: string;
      time: string;
      category: "accommodation" | "attraction" | "food" | "transport" | "shopping" | "other";
      cost: number;
      rating: number;
      tipNote?: string;
      swapOptions?: ActivitySwapOption[];
    }[];
  }[] = [
    // Day 1: Marina Beach Promenade & Heritage Coastal Welcome
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Arrival & Coastal Hotel Check-in",
          description: "Sea-facing boutique stay with traditional South Indian welcome & jasmine garland",
          location_name: "MRC Nagar / Mylapore, Chennai",
          time: "02:00 pm",
          category: "accommodation",
          cost: 4500,
          rating: 4.8,
          tipNote: "Early check-in with complimentary Kumbakonam filter coffee",
          swapOptions: [
            createSwapOption(
              "swap-chn-d1-a1-opt1",
              "The Leela Palace Sea-Facing Luxury Suite",
              "Private balcony overlooking the Bay of Bengal, 24-hr butler service · 02:00 pm",
              2500,
              -0.6,
              travelerNames,
              [-0.04, -0.03, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-chn-d1-a1-opt2",
              "Mylapore Heritage Courtyard Homestay",
              "Traditional Chettinad carved timber pillars & tranquil garden · 02:00 pm",
              -1200,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Marina Beach Walk & Lighthouse Vista",
          description: "Sunset walk on the world's second-longest urban beach, lighthouse sea view & sundal snacks",
          location_name: "Marina Beach Promenade, Triplicane",
          time: "04:00 pm",
          category: "attraction",
          cost: 800,
          rating: 4.6,
          tipNote: "Climb lighthouse before 05:00 pm for panoramic Bay of Bengal golden hour",
          swapOptions: [
            createSwapOption(
              "swap-chn-d1-opt1",
              "Elliot's Beach & Besant Nagar Boardwalk",
              "Mellow sandy beach, quieter sands, vibrant café strip · 04:30 pm",
              -400,
              -0.3,
              travelerNames,
              [-0.02, -0.01, 0.01, -0.01]
            ),
            createSwapOption(
              "swap-chn-d1-opt2",
              "Kalakshetra Foundation Cultural Tour",
              "Classical Bharatanatyam dance academy & handloom craft campus · 04:00 pm",
              500,
              -0.6,
              travelerNames,
              [-0.04, 0.01, -0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Traditional South Indian Dinner & Filter Coffee",
          description: "Crispy ghee podi dosa, idli-vada platter, and signature South Indian degree coffee",
          location_name: "Murugan Idli Shop / Saravana Bhavan, Chennai",
          time: "07:30 pm",
          category: "food",
          cost: 2000,
          rating: 4.7,
          swapOptions: [
            createSwapOption(
              "swap-chn-d1-a3-opt1",
              "Bay View Candlelight Coastal Seafood & Veg Dinner",
              "Beach cabana dining by the Bay of Bengal at Taj Fisherman's Cove · 08:00 pm",
              1200,
              -0.6,
              travelerNames,
              [-0.04, -0.03, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-chn-d1-a3-opt2",
              "Sowcarpet Street Food Chaat & Kulfi Trail",
              "Famous mint murukku sandwich, piping jalebis, and chilled badam milk · 07:30 pm",
              -600,
              -0.4,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
      ],
    },
    // Day 2: Mylapore Sacred Heritage, Kapaleeshwarar & San Thome
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Kapaleeshwarar Temple & Mylapore Heritage Trail",
          description: "7th-century Dravidian gopuram architecture, sacred temple tank & traditional brass flower bazaar",
          location_name: "Mylapore, Chennai",
          time: "09:00 am",
          category: "attraction",
          cost: 600,
          rating: 4.9,
          tipNote: "Traditional dress code; morning nadaswaram music and temple rituals",
          swapOptions: [
            createSwapOption(
              "swap-chn-d2-opt1",
              "Fort St. George & Colonial Museum Walk",
              "Historic 1644 British fortress & antiquities museum · 09:30 am",
              200,
              -0.2,
              travelerNames,
              [0.01, -0.03, -0.01, -0.02]
            ),
            createSwapOption(
              "swap-chn-d2-opt2",
              "Theosophical Society Banyan Tree & Garden Meditation",
              "Historic 450-year-old sacred banyan grove & tranquil botanical sanctuary · 09:00 am",
              -200,
              -0.3,
              travelerNames,
              [-0.03, -0.02, 0.01, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Classic Mylapore Mess Tiffin Lunch",
          description: "Hot medu vadai, rava dosa, sweet pongal, and aromatic filter kaapi",
          location_name: "Rayar's Mess / Karpagambal Mess, Mylapore",
          time: "01:00 pm",
          category: "food",
          cost: 1200,
          rating: 4.6,
          swapOptions: [
            createSwapOption(
              "swap-chn-d2-a2-opt1",
              "Chettinad Spicy Banana-Leaf Royal Feast",
              "Pepper masala, kuzhi paniyaram, and 12-dish regional thali · 01:00 pm",
              500,
              -0.4,
              travelerNames,
              [-0.03, -0.02, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-chn-d2-a2-opt2",
              "Ratna Café Sambhar Idli & South Indian Degree Kaapi",
              "Triplicane landmark since 1948 with unlimited aromatic sambhar · 01:00 pm",
              -400,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "San Thome Basilica & Guindy National Park",
          description: "Neo-Gothic sea-facing cathedral built over St. Thomas's tomb, followed by tranquil deer park stroll",
          location_name: "San Thome & Guindy, Chennai",
          time: "04:30 pm",
          category: "attraction",
          cost: 1000,
          rating: 4.7,
          swapOptions: [
            createSwapOption(
              "swap-chn-d2-a3-opt1",
              "Music Academy Carnatic Concert & Evening Recital",
              "World-renowned classical South Indian vocal and violin performance · 05:00 pm",
              800,
              -0.5,
              travelerNames,
              [-0.04, -0.03, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-chn-d2-a3-opt2",
              "Semmozhi Poonga Botanical Garden & Evening Light Show",
              "20-acre lush botanical sanctuary with rare flora and illuminated water gardens · 04:30 pm",
              -300,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
      ],
    },
    // Day 3: UNESCO Mahabalipuram Shore Temples Excursion
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Mahabalipuram UNESCO Shore Temple Excursion",
          description: "7th-century UNESCO rock-cut monoliths, Arjuna's Penance giant bas-relief & Krishna's Butterball",
          location_name: "Mahabalipuram, East Coast Road",
          time: "09:30 am",
          category: "attraction",
          cost: 2400,
          rating: 4.9,
          tipNote: "Morning sea breeze and soft sunlight provide ideal photography of the shore temples",
          swapOptions: [
            createSwapOption(
              "swap-chn-d3-opt1",
              "DakshinaChitra Living Heritage Museum Excursion",
              "Authentic 18th-century heritage village showcasing South Indian craft traditions · 10:00 am",
              -600,
              -0.8,
              travelerNames,
              [-0.04, -0.03, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-chn-d3-opt2",
              "Covelong Point Surfing & Coastal Kayaking",
              "Gentle ocean swell with certified instructors on Kovalam coast · 09:30 am",
              1200,
              -0.4,
              travelerNames,
              [0.02, -0.04, -0.02, -0.03]
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Seaside Coastal Lunch on East Coast Road",
          description: "Fresh coastal catch curries, warm Malabar parottas, and tender coconut water by the beach",
          location_name: "Moonrakers / Fisherman's Cove, ECR",
          time: "01:30 pm",
          category: "food",
          cost: 2500,
          rating: 4.5,
          swapOptions: [
            createSwapOption(
              "swap-chn-d3-a2-opt1",
              "Moonrakers Beachfront Rustic Seafood & Crab Shack",
              "Iconic Mahabalipuram beachfront shack with grilled butter garlic tiger prawns · 01:30 pm",
              600,
              -0.4,
              travelerNames,
              [-0.03, -0.02, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-chn-d3-a2-opt2",
              "Tender Coconut Grove Traditional Plantain Feast",
              "Fresh vegetarian meals with rasam, curd, and papad under breezy palm shades · 01:00 pm",
              -500,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "DakshinaChitra Folk Craft Village & Beach Sunset",
          description: "Terracotta pottery workshops, silk weaving demonstrations, and sunset over the Bay of Bengal",
          location_name: "East Coast Road, Chennai",
          time: "04:30 pm",
          category: "attraction",
          cost: 1400,
          rating: 4.7,
          swapOptions: [
            createSwapOption(
              "swap-chn-d3-a3-opt1",
              "Madras Crocodile Bank Trust & Reptile Safari",
              "Famous conservation sanctuary with guided nocturnal reptile safari · 04:30 pm",
              300,
              -0.4,
              travelerNames,
              [-0.03, -0.02, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-chn-d3-a3-opt2",
              "Muttukadu Backwater Boating & Sunset Stroll",
              "Speedboating and water scooters on scenic backwater estuary · 04:30 pm",
              -200,
              -0.2,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
      ],
    },
    // Day 4: Silk Bazaars, Government Museum & Departure
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Government Museum & National Art Gallery",
          description: "World-renowned Bronze Gallery featuring ancient Chola Nataraja sculptures & Indo-Saracenic halls",
          location_name: "Pantheon Road, Egmore, Chennai",
          time: "10:00 am",
          category: "attraction",
          cost: 800,
          rating: 4.6,
          tipNote: "World's finest collection of Chola bronzes",
          swapOptions: [
            createSwapOption(
              "swap-chn-d4-opt1",
              "T. Nagar Kanchipuram Silk & Souvenirs Bazaar",
              "Pondy Bazaar street market, pure silk sarees and sandalwood handicrafts · 10:30 am",
              400,
              -0.3,
              travelerNames,
              [-0.02, -0.02, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-chn-d4-opt2",
              "Valluvar Kottam Chariot Monument & Handloom Fair",
              "Massive granite temple chariot honoring the poet Thiruvalluvar · 10:00 am",
              -300,
              -0.2,
              travelerNames,
              [-0.02, -0.01, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Chettinad Banana-Leaf Farewell Lunch",
          description: "Traditional pepper masala, kuzhi paniyaram, spicy vegetable curries, and elaneer payasam",
          location_name: "Ponnusamy / Anjappar, Chennai",
          time: "01:00 pm",
          category: "food",
          cost: 2200,
          rating: 4.8,
          swapOptions: [
            createSwapOption(
              "swap-chn-d4-a2-opt1",
              "Annalakshmi Temple Fine-Dining Experience",
              "Artistic culinary feast served by cultural volunteers in regal ambiance · 01:00 pm",
              700,
              -0.5,
              travelerNames,
              [-0.04, -0.02, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-chn-d4-a2-opt2",
              "Murugan Idli Express Lunch & Jigarthanda",
              "Crispy onion uthappam, podi idli, and chilled Madurai jigarthanda · 01:00 pm",
              -400,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Airport / Chennai Central Departure Transfer",
          description: "Comfortable private AC transfer with luggage assistance for a smooth departure",
          location_name: "Chennai International Airport (MAA) / Central Station",
          time: "04:00 pm",
          category: "transport",
          cost: 1800,
          rating: 4.9,
          swapOptions: [
            createSwapOption(
              "swap-chn-d4-a3-opt1",
              "Premium Chauffeur Luxury Sedan with Highway Tolls",
              "Door-to-terminal executive cab with chilled refreshments & luggage porter · 04:00 pm",
              600,
              -0.3,
              travelerNames,
              [-0.03, -0.01, 0.01, -0.01]
            ),
            createSwapOption(
              "swap-chn-d4-a3-opt2",
              "Metro Rail Express Airport Link & Station Transfer",
              "Air-conditioned rapid transit skipping city traffic directly into MAA terminal · 04:00 pm",
              -500,
              -0.2,
              travelerNames,
              [-0.02, -0.02, 0.01, -0.01]
            ),
          ],
        },
      ],
    },
    // Day 5: Pondicherry French Quarter Day Trip
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Pondicherry French Quarter & Promenade Walk",
          description: "Colonial mustard-yellow villas, French street signs, and sea breeze along Goubert Avenue",
          location_name: "White Town, Pondicherry",
          time: "09:30 am",
          category: "attraction",
          cost: 2200,
          rating: 4.8,
          swapOptions: [
            createSwapOption(
              "swap-chn-d5-a1-opt1",
              "Auroville Bamboo Forest & Organic Farm Walk",
              "Eco-sustainable community gardens & artisan cheese tasting · 09:30 am",
              -300,
              -0.4,
              travelerNames
            ),
            createSwapOption(
              "swap-chn-d5-a1-opt2",
              "Paradise Beach Catamaran Sailing & Island Safari",
              "Scenic boat ride through backwater estuaries to secluded golden sand spit · 09:00 am",
              600,
              -0.5,
              travelerNames
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "French Café Brunch & Croissants",
          description: "Artisan baguettes, French quiches, crepes, and organic espresso",
          location_name: "Café des Arts / Coromandel Café, Pondicherry",
          time: "01:00 pm",
          category: "food",
          cost: 1800,
          rating: 4.7,
          swapOptions: [
            createSwapOption(
              "swap-chn-d5-a2-opt1",
              "La Villa Courtyard Fine Dining Feast",
              "Fusion Franco-Tamil gourmet lunch in 19th-century manor · 01:00 pm",
              800,
              -0.4,
              travelerNames
            ),
            createSwapOption(
              "swap-chn-d5-a2-opt2",
              "Surguru Heritage South Indian Thali",
              "Crisp dosas and unlimited traditional Tamil thali · 01:00 pm",
              -500,
              -0.3,
              travelerNames
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Auroville Matrimandir & Golden Globe Gardens",
          description: "Peaceful meditation gardens and iconic golden sphere architectural marvel",
          location_name: "Auroville, Pondicherry",
          time: "04:00 pm",
          category: "attraction",
          cost: 1200,
          rating: 4.9,
          swapOptions: [
            createSwapOption(
              "swap-chn-d5-a3-opt1",
              "Serenity Beach Sunset Surfing & Boardwalk",
              "Laidback coastal sunset with crashing waves and coconut water · 04:30 pm",
              -400,
              -0.3,
              travelerNames
            ),
            createSwapOption(
              "swap-chn-d5-a3-opt2",
              "Auroville Botanical Gardens Nature Walk",
              "50 acres of endangered tropical dry evergreen forest conservation · 04:00 pm",
              200,
              -0.4,
              travelerNames
            ),
          ],
        },
      ],
    },
    // Day 6: Kanchipuram Silk & Thousand Pillars
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Ekambareswarar & Kailasanathar Temple Tour",
          description: "Ancient temple city, thousand-pillar mandapam, and 7th-century sandstone carvings",
          location_name: "Kanchipuram Temple Complex",
          time: "09:30 am",
          category: "attraction",
          cost: 1400,
          rating: 4.8,
          swapOptions: [
            createSwapOption(
              "swap-chn-d6-a1-opt1",
              "Varadharaja Perumal Temple & Carved Stone Chain",
              "Architectural wonder with intricate monolithic stone rings · 09:30 am",
              -200,
              -0.3,
              travelerNames
            ),
            createSwapOption(
              "swap-chn-d6-a1-opt2",
              "Vedanthangal Bird Sanctuary Dawn Excursion",
              "India's oldest bird sanctuary with thousands of migratory herons & storks · 08:30 am",
              500,
              -0.5,
              travelerNames
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Traditional South Indian Temple Feast",
          description: "Authentic temple prasad meals and traditional Tamil Nadu vegetarian lunch",
          location_name: "Saravana Bhavan, Kanchipuram",
          time: "01:00 pm",
          category: "food",
          cost: 1200,
          rating: 4.6,
          swapOptions: [
            createSwapOption(
              "swap-chn-d6-a2-opt1",
              "Heritage Brass Thali Lunch at Sri Krishna",
              "Multi-course vegetarian feast with piping hot ghee sweets · 01:00 pm",
              400,
              -0.3,
              travelerNames
            ),
            createSwapOption(
              "swap-chn-d6-a2-opt2",
              "Kanchipuram Idli & Filter Kaapi Special",
              "Unique spiced idlis steamed in mandharai leaves · 01:00 pm",
              -300,
              -0.2,
              travelerNames
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Authentic Handloom Silk Weaving Demonstration",
          description: "Visit traditional master silk weavers crafting world-famous Kanchipuram silk sarees",
          location_name: "Weavers Cooperative Guild, Kanchipuram",
          time: "03:30 pm",
          category: "shopping",
          cost: 3000,
          rating: 4.9,
          swapOptions: [
            createSwapOption(
              "swap-chn-d6-a3-opt1",
              "GI-Tagged Silk Museum & Zari Masterclass",
              "Interactive handloom trial and history of pure mulberry silk zari · 03:30 pm",
              500,
              -0.4,
              travelerNames
            ),
            createSwapOption(
              "swap-chn-d6-a3-opt2",
              "Local Pottery & Terracotta Handicrafts Village",
              "Hands-on potter's wheel experience and brass souvenir market · 04:00 pm",
              -600,
              -0.3,
              travelerNames
            ),
          ],
        },
      ],
    },
    // Day 7: Pulicat Lagoon & Flamingo Safari
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Pulicat Lake Flamingo & Bird Safari",
          description: "Boat ride through India's second-largest brackish lagoon to spot flamingos and pelicans",
          location_name: "Pulicat Bird Sanctuary",
          time: "08:30 am",
          category: "attraction",
          cost: 1800,
          rating: 4.7,
          swapOptions: [
            createSwapOption(
              "swap-chn-d7-a1-opt1",
              "Pulicat Dutch Cemetery & Fort Geldria Heritage Trail",
              "17th-century European colonial ruins and historic lighthouse · 09:00 am",
              -400,
              -0.3,
              travelerNames
            ),
            createSwapOption(
              "swap-chn-d7-a1-opt2",
              "Lagoon Catamaran Sailing with Local Fisherfolk",
              "Traditional timber boat expedition spotting sea eagles & kingfishers · 08:30 am",
              400,
              -0.4,
              travelerNames
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Dutch Heritage Fort & Lagoon Lunch",
          description: "17th-century Dutch cemetery, Fort Geldria ruins, and coastal lagoon lunch",
          location_name: "Pulicat Heritage Town",
          time: "01:00 pm",
          category: "food",
          cost: 1400,
          rating: 4.5,
          swapOptions: [
            createSwapOption(
              "swap-chn-d7-a2-opt1",
              "Coastal Fisherman's Catch Lagoon Feast",
              "Spiced lagoon prawns, steamed rice, and tender coconut water · 01:00 pm",
              400,
              -0.4,
              travelerNames
            ),
            createSwapOption(
              "swap-chn-d7-a2-opt2",
              "Traditional Village Meals & Mango Lassi",
              "Home-cooked vegetarian lunch with tamarind rice and papad · 01:00 pm",
              -300,
              -0.2,
              travelerNames
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Express Avenue & Souvenir Farewell Evening",
          description: "High-end shopping, artisan souvenirs, South Indian sweets, and relaxing evening",
          location_name: "Express Avenue, Royapettah, Chennai",
          time: "05:00 pm",
          category: "shopping",
          cost: 2500,
          rating: 4.6,
          swapOptions: [
            createSwapOption(
              "swap-chn-d7-a3-opt1",
              "Pondy Bazaar Street Shopping & Mysore Pak Trail",
              "Bustling bargain markets and iconic Sri Krishna Sweets Mysore Pak tasting · 05:00 pm",
              -500,
              -0.3,
              travelerNames
            ),
            createSwapOption(
              "swap-chn-d7-a3-opt2",
              "Phoenix Marketcity Luxury Lounging & Cinema",
              "Air-conditioned luxury shopping, gourmet cafés, and relaxation · 05:00 pm",
              600,
              -0.4,
              travelerNames
            ),
          ],
        },
      ],
    },
  ];

  let detailedDays: DayDetailedPlan[] = [];
  const days: DayPlanOption[] = [];

  for (let i = 0; i < effectiveDays; i++) {
    const { dateStr, dayLabel, dayDateNum, fullDateStr } = computeDate(startDateStr, i);
    const dayData = allChennaiDaysData[i % allChennaiDaysData.length];

    const acts: DetailedActivity[] = dayData.activities.map((a, actIdx) => {
      const actId = `chn-d${i + 1}-${a.idSuffix || `a${actIdx + 1}`}`;
      const hourPart = a.time.includes("pm") && !a.time.startsWith("12")
        ? Number(a.time.split(":")[0]) + 12
        : Number(a.time.split(":")[0]);
      const minutePart = a.time.split(":")[1]?.split(" ")[0] || "00";
      const hStr = String(hourPart).padStart(2, "0");
      const start_time = `${dateStr}T${hStr}:${minutePart}:00+05:30`;
      const endHour = String(Math.min(23, hourPart + 2)).padStart(2, "0");
      const end_time = `${dateStr}T${endHour}:${minutePart}:00+05:30`;

      return {
        id: actId,
        name: a.name,
        description: a.description,
        location_name: a.location_name,
        time: a.time,
        start_time,
        end_time,
        category: a.category,
        cost: a.cost,
        rating: a.rating,
        tipNote: a.tipNote,
        isExpanded: false,
        swapOptions: a.swapOptions,
      };
    });

    detailedDays.push({
      dayNumber: i + 1,
      dayLabel,
      dayDateNum,
      fullDateStr,
      hasChanges: false,
      activities: acts,
    });

    days.push({
      dayNumber: i + 1,
      dayDate: dateStr,
      selected: {
        id: acts[1].id,
        name: acts[1].name,
        description: acts[1].description,
        location_name: acts[1].location_name,
        start_time: acts[1].start_time,
        end_time: acts[1].end_time,
        category: acts[1].category,
        cost: acts[1].cost,
        estimated_steps: 3000,
        review_score: acts[1].rating,
        priority: 1,
        notes: acts[1].tipNote || "",
        satisfaction_tag: "Both happy · ₹0",
      },
      alternative: {
        id: `alt-chn-${i + 1}`,
        name: acts[1].swapOptions?.[0]?.name || "Alternative Tour",
        description: acts[1].swapOptions?.[0]?.subtitle || "",
        location_name: "Alternative Viewpoint",
        start_time: `${dateStr}T16:30:00+05:30`,
        end_time: `${dateStr}T18:30:00+05:30`,
        category: "attraction",
        cost: 1000,
        estimated_steps: 3500,
        review_score: 4.5,
        priority: 2,
        notes: "",
        satisfaction_tag: acts[1].swapOptions?.[0]?.groupDeltaStr || "",
      },
    });
  }

  // Ensure 100% of activities on all days have swap options
  detailedDays = ensureAllActivitiesHaveSwapOptions(detailedDays, travelerNames, "Chennai");

  const travelerScores = buildTravelerScores(travelerNames, 4);
  const totalCost = tripBudget && tripBudget > 0 ? tripBudget : 112500;
  const numTravelers = Math.max(1, travelerScores.length);

  const fairnessSuggestion: FairnessSuggestion = {
    dayNumber: 3,
    currentActivityName: "Mahabalipuram UNESCO Shore Temple Excursion",
    replacementActivityName: "DakshinaChitra Living Heritage Museum Excursion",
    description: `Swap Day 3 Shore Temple for DakshinaChitra Heritage Museum: reduces walking fatigue in coastal heat, ${t1} 24% → 20%, ${t2} 22% → 19%, everyone within 5 points, cost -₹600.`,
    kalpeshBefore: 24,
    kalpeshAfter: 20,
    abcBefore: 22,
    abcAfter: 19,
    costDelta: -600,
  };

  return {
    destination: "Chennai",
    title: `One Chennai Plan for All ${travelerScores.length}`,
    subtitle: `${travelerScores.map((t) => t.name).slice(0, 3).join(", ")} · ${travelerScores.length} members trip · Move a slider or swap an activity and everything updates live.`,
    preset: "balanced",
    budget: totalCost,
    relaxVsAdventure: 1, // Mostly relax
    vegVsNonVeg: 2, // Balanced
    cultureVsScenery: 1, // Culture-led
    tripLength: effectiveDays,
    voiceWeightMode: "equal",
    travelerWeight: 0,
    groupRegret: 22,
    previousGroupRegret: 25,
    travelerScores,
    fairnessLabel: "Balanced",
    fairnessGap: 2,
    totalCost,
    costPerPerson: Math.round(totalCost / numTravelers),
    days,
    detailedDays,
    selectedDayIndex: 0,
    fairnessSuggestion,
  };
}

// ── 2. Kashmir Plan (Original Benchmark) ──────────────────────────────────────
export function getKashmirInitialPlan(
  startDateStr: string = "2026-10-18",
  travelerNames: string[] = ["kalpesh", "abc", "Harsh"],
  tripBudget: number = 96000,
  daysCount: number = 4
): UnifiedItineraryState {
  const effectiveDays = Math.max(1, Math.min(daysCount || 4, 14));

  const allKashmirDays = [
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Arrival & Check-in",
          description: "Budget hotel in Srinagar, basic amenities",
          location_name: "Hotel Pine View, Srinagar",
          time: "02:00 pm",
          category: "accommodation" as const,
          cost: 5000,
          rating: 4.0,
          tipNote: "Early check-in if available",
          swapOptions: [
            createSwapOption(
              "swap-kash-d1-a1-opt1",
              "Deluxe Cedar Houseboat on Nigeen Lake",
              "Carved walnut wood interiors, scenic shikara pick-up & lakefront deck · 02:00 pm",
              1800,
              -0.6,
              travelerNames,
              [-0.04, -0.03, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-kash-d1-a1-opt2",
              "Old City Srinagar Heritage Homestay",
              "Warm Kashmiri family hospitality, wood-fired Bukhari & kehwa welcome · 02:00 pm",
              -1200,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Shikara Ride on Dal Lake",
          description: "Shared shikara, scenic views, minimal charge",
          location_name: "Dal Lake",
          time: "04:00 pm",
          category: "attraction" as const,
          cost: 1200,
          rating: 4.2,
          tipNote: "Guide provides cultural anecdotes",
          swapOptions: [
            createSwapOption(
              "swap-d1-opt1",
              "Free evening on the houseboat",
              "Rest after travel with hot Kashmiri kehwa on sun deck · 04:00 pm",
              -600,
              -0.2,
              travelerNames,
              [0, -0.02, 0.02, 0]
            ),
            createSwapOption(
              "swap-d1-opt2",
              "Sunset at Nishat Garden",
              "Mughal terraced garden facing Zabarwan hills · 04:30 pm",
              300,
              -0.8,
              travelerNames,
              [-0.02, -0.03, 0, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Dinner near Boulevard Road",
          description: "Balanced veg and non-veg menu",
          location_name: "Boulevard Road, Srinagar",
          time: "07:30 pm",
          category: "food" as const,
          cost: 2400,
          rating: 4.4,
          swapOptions: [
            createSwapOption(
              "swap-kash-d1-a3-opt1",
              "Ahdoos Royal 7-Course Wazwan Feast",
              "Historic Wazwan dining featuring Gushtaba, Rista, and saffron rice · 07:30 pm",
              1000,
              -0.5,
              travelerNames,
              [-0.04, -0.02, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-kash-d1-a3-opt2",
              "Boulevard Lake Promenade Street Kebabs & Kehwa",
              "Freshly grilled seekh kebabs, noon chai, and traditional bakery bread · 07:30 pm",
              -800,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
      ],
    },
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Gulmarg Gondola Phase 1",
          description: "Scenic cable car ride over pine valleys and snow peaks",
          location_name: "Gulmarg Gondola Station",
          time: "09:30 am",
          category: "attraction" as const,
          cost: 3200,
          rating: 4.8,
          tipNote: "Book slot online to avoid morning queue",
          swapOptions: [
            createSwapOption(
              "swap-kash-d2-a1-opt1",
              "Gulmarg Gondola Phase 2 to Apharwat Peak",
              "High-altitude snow line ascent at 13,780 ft with Himalayan panoramic vistas · 09:30 am",
              1600,
              -0.7,
              travelerNames,
              [-0.05, -0.04, 0.02, -0.03]
            ),
            createSwapOption(
              "swap-kash-d2-a1-opt2",
              "Gulmarg Meadow Nature Walk & Strawberry Valley",
              "Gentle walking trail through pine-scented glades without cable car queue · 10:00 am",
              -800,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Traditional Kashmiri Wazwan Lunch",
          description: "Authentic Rogan Josh, Gushtaba, and vegetarian Nadru Yakhni",
          location_name: "Ahdoos, Residency Road",
          time: "01:30 pm",
          category: "food" as const,
          cost: 2800,
          rating: 4.6,
          swapOptions: [
            createSwapOption(
              "swap-kash-d2-a2-opt1",
              "Highland Golf Club Colonial Dining Room",
              "Historic British-era wooden clubhouse serving Anglo-Indian & Kashmiri dishes · 01:30 pm",
              700,
              -0.4,
              travelerNames,
              [-0.03, -0.02, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-kash-d2-a2-opt2",
              "Tangmarg Pine Valley Garden Café",
              "Kehwa, warm walnut cakes, and freshly made veg thukpa & momos · 01:30 pm",
              -600,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Mughal Gardens Stroll (Shalimar & Nishat)",
          description: "Terraced water channels, blooming chinar trees & Zabarwan mountain backdrop",
          location_name: "Shalimar Bagh, Srinagar",
          time: "04:30 pm",
          category: "attraction" as const,
          cost: 600,
          rating: 4.7,
          swapOptions: [
            createSwapOption(
              "swap-kash-d2-a3-opt1",
              "Pari Mahal Astrological Palace & Chashme Shahi",
              "Fairy palace perched above Dal Lake with sparkling royal freshwater springs · 04:30 pm",
              300,
              -0.4,
              travelerNames,
              [-0.03, -0.02, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-kash-d2-a3-opt2",
              "Dal Lake Lakeside Bicycle Ride & Photography Tour",
              "Leisurely sunset ride along the paved foreshore road · 04:30 pm",
              -200,
              -0.2,
              travelerNames,
              [-0.02, -0.02, 0.02, -0.01]
            ),
          ],
        },
      ],
    },
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Old City Heritage Walk & Jamia Masjid",
          description: "Walk through centuries-old wooden deodar architecture and spice alleys",
          location_name: "Nowhatta, Srinagar",
          time: "10:00 am",
          category: "attraction" as const,
          cost: 400,
          rating: 4.5,
          swapOptions: [
            createSwapOption(
              "swap-d3-opt1",
              "Pahalgam Valley Alpine Trek Day",
              "Meadow trail & river walk · 09:30 am",
              800,
              -0.9,
              travelerNames,
              [-0.04, -0.04, 0, -0.02]
            ),
            createSwapOption(
              "swap-d3-opt2",
              "Srinagar Copper Craft & Woodcarving Artisans Trail",
              "Watch master craftsmen engrave samovars and carve walnut tables in Zainakadal · 10:00 am",
              -300,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Riverside Lunch at Trout Beat",
          description: "Fresh Himalayan trout & organic Kashmiri veg curries",
          location_name: "Laripora, Pahalgam",
          time: "01:30 pm",
          category: "food" as const,
          cost: 2200,
          rating: 4.6,
          swapOptions: [
            createSwapOption(
              "swap-kash-d3-a2-opt1",
              "Lidder River Riverside Glamping Feast",
              "Barbequed fresh trout or spiced paneer with herb butter in alpine tent · 01:30 pm",
              600,
              -0.4,
              travelerNames,
              [-0.03, -0.02, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-kash-d3-a2-opt2",
              "Pahalgam Main Bazaar Local Dhabba",
              "Steaming rajma-chawal, Kashmiri dum aloo, and hot naan bread · 01:00 pm",
              -500,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Aru Valley Meadows & Pine Trail",
          description: "Gentle scenic nature trail through lush fir forests",
          location_name: "Aru Valley",
          time: "04:30 pm",
          category: "attraction" as const,
          cost: 1200,
          rating: 4.8,
          swapOptions: [
            createSwapOption(
              "swap-kash-d3-a3-opt1",
              "Baisaran 'Mini Switzerland' Valley Pony Trek",
              "Scenic hill meadow surrounded by dense fir forests and snowy peaks · 04:00 pm",
              900,
              -0.5,
              travelerNames,
              [-0.04, -0.03, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-kash-d3-a3-opt2",
              "Betaab Valley Riverside Park Stroll",
              "Gentle flat riverside walk through landscaped gardens and willow trees · 04:30 pm",
              -400,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
      ],
    },
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Betaab Valley Morning Walk",
          description: "Crystal clear mountain river & iconic Bollywood landscape",
          location_name: "Betaab Valley, Pahalgam",
          time: "09:30 am",
          category: "attraction" as const,
          cost: 1000,
          rating: 4.7,
          tipNote: "Early morning light is ideal for photography",
          swapOptions: [
            createSwapOption(
              "swap-kash-d4-a1-opt1",
              "Shankaracharya Hilltop Temple & Panoramic Vista",
              "Ancient 200 BC stone temple with 360-degree views of Srinagar city & Dal Lake · 09:00 am",
              -300,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
            createSwapOption(
              "swap-kash-d4-a1-opt2",
              "Dal Lake Dawn Floating Vegetable Market Safari",
              "Early morning shikara cruise witnessing hundreds of years old barter trade · 06:00 am",
              500,
              -0.4,
              travelerNames,
              [-0.03, -0.02, 0.01, -0.02]
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Pashmina & Saffron Artisan Emporium",
          description: "Government GI-tagged authentic handicrafts & local spices",
          location_name: "Artisan Guild, Srinagar",
          time: "12:00 pm",
          category: "shopping" as const,
          cost: 4000,
          rating: 4.5,
          swapOptions: [
            createSwapOption(
              "swap-kash-d4-a2-opt1",
              "Lal Chowk Historic Spice & Dry Fruit Market",
              "Purchase GI-tagged saffron, mamra almonds, and walnut kernels from local traders · 12:00 pm",
              -800,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
            createSwapOption(
              "swap-kash-d4-a2-opt2",
              "Kani Shawl Heritage Studio & Master Class",
              "Exclusive private demonstration of intricate wooden needle weave shawls · 12:00 pm",
              1200,
              -0.5,
              travelerNames,
              [-0.04, -0.03, 0.01, -0.02]
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Airport Departure Transfer",
          description: "Private AC cab drop to Srinagar Airport with luggage assistance",
          location_name: "Sheikh ul-Alam Airport",
          time: "03:30 pm",
          category: "transport" as const,
          cost: 2200,
          rating: 4.9,
          swapOptions: [
            createSwapOption(
              "swap-kash-d4-a3-opt1",
              "Private Chauffeur Luxury SUV via Pampore Saffron Fields",
              "Scenic route through blooming saffron fields with airport lounge access · 03:00 pm",
              800,
              -0.3,
              travelerNames,
              [-0.03, -0.01, 0.01, -0.01]
            ),
            createSwapOption(
              "swap-kash-d4-a3-opt2",
              "Standard Shared AC Cab Airport Transfer",
              "Reliable direct transfer to Sheikh ul-Alam Airport departure gate · 03:30 pm",
              -500,
              -0.2,
              travelerNames,
              [-0.02, -0.02, 0.01, -0.01]
            ),
          ],
        },
      ],
    },
  ];

  let detailedDays: DayDetailedPlan[] = [];
  const days: DayPlanOption[] = [];

  for (let i = 0; i < effectiveDays; i++) {
    const { dateStr, dayLabel, dayDateNum, fullDateStr } = computeDate(startDateStr, i);
    const dayData = allKashmirDays[i % allKashmirDays.length];

    const acts: DetailedActivity[] = dayData.activities.map((a, actIdx) => {
      const actId = `kash-d${i + 1}-${a.idSuffix || `a${actIdx + 1}`}`;
      const hourPart = a.time.includes("pm") && !a.time.startsWith("12")
        ? Number(a.time.split(":")[0]) + 12
        : Number(a.time.split(":")[0]);
      const minutePart = a.time.split(":")[1]?.split(" ")[0] || "00";
      const hStr = String(hourPart).padStart(2, "0");
      const start_time = `${dateStr}T${hStr}:${minutePart}:00+05:30`;
      const endHour = String(Math.min(23, hourPart + 2)).padStart(2, "0");
      const end_time = `${dateStr}T${endHour}:${minutePart}:00+05:30`;

      return {
        id: actId,
        name: a.name,
        description: a.description,
        location_name: a.location_name,
        time: a.time,
        start_time,
        end_time,
        category: a.category,
        cost: a.cost,
        rating: a.rating,
        tipNote: a.tipNote,
        isExpanded: false,
        swapOptions: a.swapOptions,
      };
    });

    detailedDays.push({
      dayNumber: i + 1,
      dayLabel,
      dayDateNum,
      fullDateStr,
      hasChanges: false,
      activities: acts,
    });

    days.push({
      dayNumber: i + 1,
      dayDate: dateStr,
      selected: {
        id: acts[1].id,
        name: acts[1].name,
        description: acts[1].description,
        location_name: acts[1].location_name,
        start_time: acts[1].start_time,
        end_time: acts[1].end_time,
        category: acts[1].category,
        cost: acts[1].cost,
        estimated_steps: 3000,
        review_score: acts[1].rating,
        priority: 1,
        notes: acts[1].tipNote || "",
        satisfaction_tag: "Both happy · ₹0",
      },
      alternative: {
        id: `alt-kash-${i + 1}`,
        name: acts[1].swapOptions?.[0]?.name || "Alternative Tour",
        description: acts[1].swapOptions?.[0]?.subtitle || "",
        location_name: "Alternative Viewpoint",
        start_time: `${dateStr}T16:30:00+05:30`,
        end_time: `${dateStr}T18:30:00+05:30`,
        category: "attraction",
        cost: 1000,
        estimated_steps: 3500,
        review_score: 4.5,
        priority: 2,
        notes: "",
        satisfaction_tag: acts[1].swapOptions?.[0]?.groupDeltaStr || "",
      },
    });
  }

  // Ensure 100% of activities on all days have swap options
  detailedDays = ensureAllActivitiesHaveSwapOptions(detailedDays, travelerNames, "Kashmir");

  const travelerScores = buildTravelerScores(travelerNames, 4);
  const totalCost = tripBudget && tripBudget > 0 ? tripBudget : 96000;
  const numTravelers = Math.max(1, travelerScores.length);

  const fairnessSuggestion: FairnessSuggestion = {
    dayNumber: 3,
    currentActivityName: "Old City Heritage Walk & Jamia Masjid",
    replacementActivityName: "Pahalgam Valley Alpine Trek Day",
    description: `Swap Day 3 Old City walk for the Pahalgam trek: Harsh Tambade 34% → 30%, kalpesh 28% → 24%, everyone within 8 points, cost +₹800.`,
    kalpeshBefore: 28,
    kalpeshAfter: 24,
    abcBefore: 28,
    abcAfter: 28,
    costDelta: 800,
  };

  return {
    destination: "Kashmir",
    title: `One Kashmir Plan for All ${travelerScores.length}`,
    subtitle: `${travelerScores.map((t) => t.name).slice(0, 3).join(", ")} · ${travelerScores.length} members trip · Move a slider or swap an activity and everything updates live.`,
    preset: "balanced",
    budget: totalCost,
    relaxVsAdventure: 1, // Mostly relax
    vegVsNonVeg: 2, // Balanced
    cultureVsScenery: 1, // Culture-led
    tripLength: effectiveDays,
    voiceWeightMode: "equal",
    travelerWeight: 0,
    groupRegret: 22,
    previousGroupRegret: 25,
    travelerScores,
    fairnessLabel: "Balanced",
    fairnessGap: 2,
    totalCost,
    costPerPerson: Math.round(totalCost / numTravelers),
    days,
    detailedDays,
    selectedDayIndex: 0,
    fairnessSuggestion,
  };
}

// ── 3. Goa Plan ──────────────────────────────────────────────────────────────
export function getGoaPlan(
  startDateStr: string = "2026-10-18",
  travelerNames: string[] = ["kalpesh", "abc", "Harsh"],
  tripBudget: number = 85000,
  daysCount: number = 4
): UnifiedItineraryState {
  const effectiveDays = Math.max(1, Math.min(daysCount || 4, 14));
  const t1 = travelerNames[0] || "kalpesh";
  const t2 = travelerNames[1] || "Member 2";

  const allGoaDays = [
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Boutique Heritage Resort Check-in",
          description: "Portuguese-style villa stay with tropical garden & pool",
          location_name: "Candolim / Fontainhas, Goa",
          time: "02:00 pm",
          category: "accommodation" as const,
          cost: 4200,
          rating: 4.7,
          swapOptions: [
            createSwapOption(
              "swap-goa-d1-a1-opt1",
              "Beachfront 5-Star Luxury Resort & Infinity Pool",
              "Direct beach access, private sunbed cabanas & sunset deck · 02:00 pm",
              2600,
              -0.6,
              travelerNames,
              [-0.04, -0.03, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-goa-d1-a1-opt2",
              "Fontainhas Portuguese Heritage Guesthouse",
              "Restored 19th-century villa with azulejo tiles & courtyard garden · 02:00 pm",
              -1200,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Fontainhas Latin Quarter Heritage Walk",
          description: "Vibrant yellow & blue Portuguese houses, wishing well & art cafés",
          location_name: "Panaji, Goa",
          time: "04:30 pm",
          category: "attraction" as const,
          cost: 700,
          rating: 4.8,
          tipNote: "Bring a camera for the colorful colonial archways",
          swapOptions: [
            createSwapOption(
              "swap-goa-d1-opt1",
              "Mandovi River Sunset Cruise with Live Folk Music",
              "Live folk dance, DJ music & panoramic river mouth views · 05:00 pm",
              300,
              -0.4,
              travelerNames,
              [-0.03, -0.02, 0.01, -0.01]
            ),
            createSwapOption(
              "swap-goa-d1-opt2",
              "Miramar Beach Sunset & Street Food Chaat",
              "Quiet seaside stroll with fiery street pao bhaji & sugarcane juice · 04:30 pm",
              -400,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Beachside Shack Seafood & Veg Dinner",
          description: "Fresh coastal catch, Goan curry, poi bread, and kokum spritzers",
          location_name: "Fisherman's Wharf / Britto's, Baga",
          time: "08:00 pm",
          category: "food" as const,
          cost: 2400,
          rating: 4.6,
          swapOptions: [
            createSwapOption(
              "swap-goa-d1-a3-opt1",
              "Clifftop Mediterranean Dining at Thalassa Vagator",
              "Sunset sea views, live saxophone music & Greek mezze platter · 08:00 pm",
              1200,
              -0.5,
              travelerNames,
              [-0.04, -0.02, 0.01, -0.02]
            ),
            createSwapOption(
              "swap-goa-d1-a3-opt2",
              "Arpora Night Market Street Flavors & Live Acoustic Music",
              "Artisan stalls, woodfired pizza slices, poi kebabs & chilled kokum soda · 07:30 pm",
              -600,
              -0.3,
              travelerNames,
              [-0.02, -0.03, 0.02, -0.01]
            ),
          ],
        },
      ],
    },
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Old Goa UNESCO Churches & Cathedral",
          description: "Basilica of Bom Jesus, sacred relics of St. Francis Xavier & Se Cathedral",
          location_name: "Old Goa Heritage Complex",
          time: "09:30 am",
          category: "attraction" as const,
          cost: 500,
          rating: 4.9,
          swapOptions: [
            createSwapOption(
              "swap-goa-d2-a1-opt1",
              "Divar Island Cycling & Heritage Village Trail",
              "Scenic ferry crossing, picturesque countryside lanes & paddy fields · 09:00 am",
              500,
              -0.5,
              travelerNames
            ),
            createSwapOption(
              "swap-goa-d2-a1-opt2",
              "Reis Magos Fort & Mandovi River Estuary",
              "Restored 16th-century fortress with river bastion vistas · 09:30 am",
              -200,
              -0.3,
              travelerNames
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Traditional Goan Thali Lunch",
          description: "Authentic coastal fish thali, veg curries, sol kadhi & rice",
          location_name: "Ritz Classic, Panaji",
          time: "01:00 pm",
          category: "food" as const,
          cost: 1600,
          rating: 4.7,
          swapOptions: [
            createSwapOption(
              "swap-goa-d2-a2-opt1",
              "Seafood Feast at Fisherman's Wharf, Panaji",
              "Riverfront dining with butter garlic crab and kingfish peri-peri · 01:00 pm",
              600,
              -0.4,
              travelerNames
            ),
            createSwapOption(
              "swap-goa-d2-a2-opt2",
              "Authentic Veg Thali at Café Bhonsle",
              "Iconic historic café since 1920 serving Goan puri bhaji and sukhi bhaji · 01:00 pm",
              -400,
              -0.3,
              travelerNames
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Chapora Fort & Vagator Sunset",
          description: "Iconic hilltop fort overlooking the Arabian sea and red cliffs",
          location_name: "Chapora Fort, North Goa",
          time: "04:30 pm",
          category: "attraction" as const,
          cost: 400,
          rating: 4.7,
          swapOptions: [
            createSwapOption(
              "swap-goa-d2-a3-opt1",
              "Sunset Catamaran Sailing on the Arabian Sea",
              "Breezy sailing cruise with dolphin sightings & chilled beverages · 05:00 pm",
              1000,
              -0.6,
              travelerNames
            ),
            createSwapOption(
              "swap-goa-d2-a3-opt2",
              "Anjuna Beach Sunset Drums & Flea Stalls",
              "Bohemian sunset atmosphere with live acoustic percussion · 05:00 pm",
              -200,
              -0.2,
              travelerNames
            ),
          ],
        },
      ],
    },
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Dudhsagar Waterfalls & Spice Plantation Safari",
          description: "Jeep safari through Mollem forest, four-tiered milk falls & aromatic spice walk",
          location_name: "Dudhsagar / Ponda, Goa",
          time: "08:30 am",
          category: "attraction" as const,
          cost: 2600,
          rating: 4.9,
          swapOptions: [
            createSwapOption(
              "swap-goa-d3-opt1",
              "Island Catamaran & Snorkeling Trip",
              "Grand Island boat cruise, dolphin spotting & crystal clear waters · 09:00 am",
              800,
              -0.5,
              travelerNames,
              [-0.04, 0.01, -0.02, -0.02]
            ),
            createSwapOption(
              "swap-goa-d3-opt2",
              "Salim Ali Bird Sanctuary Mangrove Kayak Safari",
              "Quiet paddle through Chorao Island mangrove canals to spot otters & kingfishers · 08:30 am",
              -600,
              -0.4,
              travelerNames,
              [-0.03, -0.03, 0.01, -0.01]
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Traditional Buffet at Spice Farm",
          description: "Farm-to-table lunch served on banana leaves with vanilla tea and feni tasting",
          location_name: "Sahakari Spice Farm, Ponda",
          time: "01:30 pm",
          category: "food" as const,
          cost: 1800,
          rating: 4.5,
          swapOptions: [
            createSwapOption(
              "swap-goa-d3-a2-opt1",
              "Organic Herb & Coconut Grove Garden Feast",
              "Farm-fresh garden vegetables, coconut curries & lemongrass tea · 01:30 pm",
              400,
              -0.3,
              travelerNames
            ),
            createSwapOption(
              "swap-goa-d3-a2-opt2",
              "Ponda Local Dhabba & Fish Fry",
              "Crispy rava fried prawns, sol kadhi & steamed Goan rice · 01:00 pm",
              -500,
              -0.3,
              travelerNames
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Anjuna Flea Market & Live Acoustic Evening",
          description: "Bohemian souvenirs, handmade jewelry, beach music & sea breeze",
          location_name: "Anjuna Beach, Goa",
          time: "05:00 pm",
          category: "shopping" as const,
          cost: 1500,
          rating: 4.6,
          swapOptions: [
            createSwapOption(
              "swap-goa-d3-a3-opt1",
              "Candlelight Beach Shack Dinner with Fire Dancers",
              "Freshly grilled kingfish on the sands with acoustic music & fire show · 07:30 pm",
              800,
              -0.5,
              travelerNames
            ),
            createSwapOption(
              "swap-goa-d3-a3-opt2",
              "Relaxing Ayurvedic Herbal Massage & Tea Lounge",
              "Rejuvenating traditional Kerala Ayurvedic massage · 05:00 pm",
              -300,
              -0.3,
              travelerNames
            ),
          ],
        },
      ],
    },
    {
      activities: [
        {
          idSuffix: "a1",
          name: "Aguada Fort & Sea Lighthouse",
          description: "17th-century Portuguese fortress overlooking Sinquerim beach",
          location_name: "Candolim, Goa",
          time: "10:00 am",
          category: "attraction" as const,
          cost: 600,
          rating: 4.6,
          swapOptions: [
            createSwapOption(
              "swap-goa-d4-a1-opt1",
              "Sinquerim Dolphin Spotting Speedboat Safari",
              "Open sea speedboat cruise along the Aguada cliffside · 09:30 am",
              500,
              -0.4,
              travelerNames
            ),
            createSwapOption(
              "swap-goa-d4-a1-opt2",
              "Calangute Souvenir & Cashew Nut Market Walk",
              "Shop for authentic Goan feni, roasted cashews & spice packs · 10:00 am",
              -200,
              -0.2,
              travelerNames
            ),
          ],
        },
        {
          idSuffix: "a2",
          name: "Greek Clifftop Farewell Lunch",
          description: "Mediterranean dining overlooking Vagator beach with Aegean architecture",
          location_name: "Thalassa, Siolim, Goa",
          time: "01:00 pm",
          category: "food" as const,
          cost: 2400,
          rating: 4.8,
          swapOptions: [
            createSwapOption(
              "swap-goa-d4-a2-opt1",
              "Beachside Cabana Farewell Brunch at Morjim",
              "Tropical acai bowls, avocado toasts & wood-fired pizza · 01:00 pm",
              600,
              -0.4,
              travelerNames
            ),
            createSwapOption(
              "swap-goa-d4-a2-opt2",
              "Mapusa Local Bakery & Goan Pao Sandwiches",
              "Warm freshly baked chorizo pao, mushroom puff & custard cakes · 01:00 pm",
              -500,
              -0.3,
              travelerNames
            ),
          ],
        },
        {
          idSuffix: "a3",
          name: "Goa Airport / Railway Transfer",
          description: "Private AC transport to Dabolim / Mopa International Airport",
          location_name: "Dabolim / Mopa Airport (GOI/GOX)",
          time: "04:00 pm",
          category: "transport" as const,
          cost: 1600,
          rating: 4.9,
          swapOptions: [
            createSwapOption(
              "swap-goa-d4-a3-opt1",
              "Private Luxury SUV Transfer via Panaji Promenade",
              "Spacious luggage vehicle with final scenic route through Panaji · 04:00 pm",
              600,
              -0.3,
              travelerNames
            ),
            createSwapOption(
              "swap-goa-d4-a3-opt2",
              "Goa Airport Shuttle Express Bus Transfer",
              "AC express highway coach directly connecting Panaji to Airport · 04:00 pm",
              -500,
              -0.2,
              travelerNames
            ),
          ],
        },
      ],
    },
  ];

  let detailedDays: DayDetailedPlan[] = [];
  const days: DayPlanOption[] = [];

  for (let i = 0; i < effectiveDays; i++) {
    const { dateStr, dayLabel, dayDateNum, fullDateStr } = computeDate(startDateStr, i);
    const dayData = allGoaDays[i % allGoaDays.length];

    const acts: DetailedActivity[] = dayData.activities.map((a, actIdx) => {
      const actId = `goa-d${i + 1}-${a.idSuffix || `a${actIdx + 1}`}`;
      const hourPart = a.time.includes("pm") && !a.time.startsWith("12")
        ? Number(a.time.split(":")[0]) + 12
        : Number(a.time.split(":")[0]);
      const minutePart = a.time.split(":")[1]?.split(" ")[0] || "00";
      const hStr = String(hourPart).padStart(2, "0");
      const start_time = `${dateStr}T${hStr}:${minutePart}:00+05:30`;
      const endHour = String(Math.min(23, hourPart + 2)).padStart(2, "0");
      const end_time = `${dateStr}T${endHour}:${minutePart}:00+05:30`;

      return {
        id: actId,
        name: a.name,
        description: a.description,
        location_name: a.location_name,
        time: a.time,
        start_time,
        end_time,
        category: a.category,
        cost: a.cost,
        rating: a.rating,
        tipNote: a.tipNote,
        isExpanded: false,
        swapOptions: a.swapOptions,
      };
    });

    detailedDays.push({
      dayNumber: i + 1,
      dayLabel,
      dayDateNum,
      fullDateStr,
      hasChanges: false,
      activities: acts,
    });

    days.push({
      dayNumber: i + 1,
      dayDate: dateStr,
      selected: {
        id: acts[1].id,
        name: acts[1].name,
        description: acts[1].description,
        location_name: acts[1].location_name,
        start_time: acts[1].start_time,
        end_time: acts[1].end_time,
        category: acts[1].category,
        cost: acts[1].cost,
        estimated_steps: 3000,
        review_score: acts[1].rating,
        priority: 1,
        notes: acts[1].tipNote || "",
        satisfaction_tag: "Both happy · ₹0",
      },
      alternative: {
        id: `alt-goa-${i + 1}`,
        name: acts[1].swapOptions?.[0]?.name || "Alternative Tour",
        description: acts[1].swapOptions?.[0]?.subtitle || "",
        location_name: "Alternative Viewpoint",
        start_time: `${dateStr}T16:30:00+05:30`,
        end_time: `${dateStr}T18:30:00+05:30`,
        category: "attraction",
        cost: 1000,
        estimated_steps: 3500,
        review_score: 4.5,
        priority: 2,
        notes: "",
        satisfaction_tag: acts[1].swapOptions?.[0]?.groupDeltaStr || "",
      },
    });
  }

  // Ensure 100% of activities on all days have swap options
  detailedDays = ensureAllActivitiesHaveSwapOptions(detailedDays, travelerNames, "Goa");

  const travelerScores = buildTravelerScores(travelerNames, 4);
  const totalCost = tripBudget && tripBudget > 0 ? tripBudget : 85000;
  const numTravelers = Math.max(1, travelerScores.length);

  const fairnessSuggestion: FairnessSuggestion = {
    dayNumber: 3,
    currentActivityName: "Dudhsagar Waterfalls & Spice Plantation Safari",
    replacementActivityName: "Island Catamaran & Snorkeling Trip",
    description: `Swap Day 3 Dudhsagar for Island Catamaran Cruise: reduces bumpy jeep fatigue, ${t1} 24% → 20%, ${t2} 22% → 19%, cost +₹800.`,
    kalpeshBefore: 24,
    kalpeshAfter: 20,
    abcBefore: 22,
    abcAfter: 19,
    costDelta: 800,
  };

  return {
    destination: "Goa",
    title: `One Goa Plan for All ${travelerScores.length}`,
    subtitle: `${travelerScores.map((t) => t.name).slice(0, 3).join(", ")} · ${travelerScores.length} members trip · Move a slider or swap an activity and everything updates live.`,
    preset: "balanced",
    budget: totalCost,
    relaxVsAdventure: 2,
    vegVsNonVeg: 3,
    cultureVsScenery: 3,
    tripLength: effectiveDays,
    voiceWeightMode: "equal",
    travelerWeight: 0,
    groupRegret: 21,
    previousGroupRegret: 24,
    travelerScores,
    fairnessLabel: "Balanced",
    fairnessGap: 2,
    totalCost,
    costPerPerson: Math.round(totalCost / numTravelers),
    days,
    detailedDays,
    selectedDayIndex: 0,
    fairnessSuggestion,
  };
}

// ── 4. Universal Dynamic Plan Generator for ANY Location ─────────────────────
export function getDynamicUniversalPlan(
  destination: string,
  startDateStr: string = "2026-10-18",
  travelerNames: string[] = ["kalpesh", "abc", "Harsh"],
  tripBudget: number = 75000,
  daysCount: number = 4
): UnifiedItineraryState {
  const effectiveDays = Math.max(1, Math.min(daysCount || 4, 14));
  const destClean = destination.trim() || "Destination";
  const t1 = travelerNames[0] || "kalpesh";
  const t2 = travelerNames[1] || "Member 2";

  // Themed Day templates for any city
  const dayThemes = [
    {
      theme: "Arrival & City Orientation",
      act1: {
        name: `${destClean} Hotel & Heritage Check-in`,
        desc: `Centrally-located premium stay with city views & luggage assistance`,
        time: "02:00 pm",
        cat: "accommodation" as const,
        cost: 3800,
        rating: 4.7,
        swapOptions: [
          createSwapOption(
            `swap-gen-d1-a1-opt1`,
            `${destClean} Luxury Boutique Resort & Spa Suite`,
            `Panoramic views, welcome drinks & late checkout · 02:00 pm`,
            1800,
            -0.6,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d1-a1-opt2`,
            `${destClean} Historic Old Town Courtyard Guesthouse`,
            `Warm local hospitality & peaceful garden courtyard · 02:00 pm`,
            -1000,
            -0.3,
            travelerNames
          ),
        ],
      },
      act2: {
        name: `${destClean} Orientation Promenade & Landmark Vista`,
        desc: `Guided introductory stroll through ${destClean}'s celebrated historic center & viewpoint`,
        time: "04:30 pm",
        cat: "attraction" as const,
        cost: 800,
        rating: 4.6,
        swapOptions: [
          createSwapOption(
            `swap-gen-d1-a2-opt1`,
            `${destClean} Sunset Viewpoint & Riverfront Walk`,
            `Tranquil waterside promenade & golden hour sunset · 04:30 pm`,
            -300,
            -0.4,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d1-a2-opt2`,
            `${destClean} Historic Architecture & Photography Tour`,
            `Certified guide leading hidden courtyards & landmarks · 04:00 pm`,
            400,
            -0.5,
            travelerNames
          ),
        ],
      },
      act3: {
        name: `Authentic Regional Welcome Dinner`,
        desc: `Curated local culinary tasting with regional vegetarian & specialty chef recipes`,
        time: "07:30 pm",
        cat: "food" as const,
        cost: 2000,
        rating: 4.7,
        swapOptions: [
          createSwapOption(
            `swap-gen-d1-a3-opt1`,
            `${destClean} Rooftop Fine Dining Tasting Menu`,
            `Chef's special 5-course menu with city skyline views · 07:30 pm`,
            1000,
            -0.5,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d1-a3-opt2`,
            `${destClean} Historic Night Market Food Safari`,
            `Bustling local alleyways tasting legendary delicacies · 07:30 pm`,
            -600,
            -0.3,
            travelerNames
          ),
        ],
      },
    },
    {
      theme: "Historic Heritage & Cultural Landmarks",
      act1: {
        name: `${destClean} Grand Palace & Monumental Heritage Tour`,
        desc: `Iconic architectural highlight, ancient courtyards & guided cultural anecdotes`,
        time: "09:30 am",
        cat: "attraction" as const,
        cost: 1200,
        rating: 4.9,
        swapOptions: [
          createSwapOption(
            `swap-gen-d2-a1-opt1`,
            `${destClean} Old Town Walking & Photography Trail`,
            `Secret alleyways, carved archways & morning light · 09:30 am`,
            -300,
            -0.3,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d2-a1-opt2`,
            `${destClean} VIP Guided Heritage & Royal Treasury Experience`,
            `Private curator tour through restored royal apartments · 09:30 am`,
            600,
            -0.5,
            travelerNames
          ),
        ],
      },
      act2: {
        name: `Signature Local Gastronomy Lunch`,
        desc: `Renowned traditional eatery serving classic ${destClean} specialties & artisanal refreshments`,
        time: "01:00 pm",
        cat: "food" as const,
        cost: 1500,
        rating: 4.6,
        swapOptions: [
          createSwapOption(
            `swap-gen-d2-a2-opt1`,
            `${destClean} Landmark Historical Dining Hall & Tasting Feast`,
            `Historic 19th-century dining hall with regional specialties · 01:00 pm`,
            500,
            -0.4,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d2-a2-opt2`,
            `${destClean} Local Artisanal Café & Street Flavors`,
            `Charming shaded terrace serving fresh baked pastries & coffee · 01:00 pm`,
            -400,
            -0.3,
            travelerNames
          ),
        ],
      },
      act3: {
        name: `${destClean} Arts Quarter & Twilight Bazaar`,
        desc: `Artisanal craft alleys, local boutiques, street performers & evening atmosphere`,
        time: "04:30 pm",
        cat: "attraction" as const,
        cost: 700,
        rating: 4.7,
        swapOptions: [
          createSwapOption(
            `swap-gen-d2-a3-opt1`,
            `${destClean} Sunset Panoramic Boat Cruise & Live Music`,
            `Twilight cruise with skyline views & acoustic performance · 05:00 pm`,
            400,
            -0.5,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d2-a3-opt2`,
            `${destClean} Cultural Recital & Classical Performing Arts`,
            `Evening classical dance and vocal performance · 05:00 pm`,
            -200,
            -0.3,
            travelerNames
          ),
        ],
      },
    },
    {
      theme: "Scenic Nature & Panoramic Excursion",
      act1: {
        name: `${destClean} Valley & Panorama Nature Trail`,
        desc: `Scenic nature excursion with breathtaking vantage points and pristine open air`,
        time: "09:00 am",
        cat: "attraction" as const,
        cost: 1800,
        rating: 4.8,
        swapOptions: [
          createSwapOption(
            `swap-gen-d3-a1-opt1`,
            `${destClean} Botanical Gardens & Lake Boating Safari`,
            `Tranquil rowing boat safari across lotus lake · 09:30 am`,
            -500,
            -0.4,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d3-a1-opt2`,
            `${destClean} Ridge Adventure Trek & Viewpoint Excursion`,
            `Scenic mountain ridge hike with panoramic photo spots · 08:30 am`,
            800,
            -0.6,
            travelerNames
          ),
        ],
      },
      act2: {
        name: `Panoramic Hilltop Lunch`,
        desc: `Fresh farm-to-table lunch overlooking rolling green landscapes & city panorama`,
        time: "01:30 pm",
        cat: "food" as const,
        cost: 1800,
        rating: 4.5,
        swapOptions: [
          createSwapOption(
            `swap-gen-d3-a2-opt1`,
            `${destClean} Farm-to-Table Countryside Bistro & Tasting`,
            `Organic vegetables, fresh cheeses & herbal refreshments · 01:30 pm`,
            500,
            -0.4,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d3-a2-opt2`,
            `${destClean} Scenic Meadow Picnic with Fresh Artisanal Breads`,
            `Shaded outdoor picnic baskets with local cheeses and fruits · 01:00 pm`,
            -400,
            -0.3,
            travelerNames
          ),
        ],
      },
      act3: {
        name: `${destClean} Artisan Craft Village & Sunset Walk`,
        desc: `Live pottery, weaving workshops and a tranquil golden hour sunset viewpoint`,
        time: "04:30 pm",
        cat: "attraction" as const,
        cost: 900,
        rating: 4.7,
        swapOptions: [
          createSwapOption(
            `swap-gen-d3-a3-opt1`,
            `${destClean} Live Pottery & Weaving Craft Masterclass`,
            `Hands-on workshop with certified master artisans · 04:30 pm`,
            300,
            -0.4,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d3-a3-opt2`,
            `${destClean} Hilltop Twilight Lookout & Tea Pavilion`,
            `Panoramic golden hour sunset with local herbal teas · 05:00 pm`,
            -300,
            -0.3,
            travelerNames
          ),
        ],
      },
    },
    {
      theme: "Museums, Bazaars & Seamless Departure",
      act1: {
        name: `${destClean} National Heritage Museum & Art Gallery`,
        desc: `Curated masterpieces, regional history, ancient sculptures & cultural antiquities`,
        time: "10:00 am",
        cat: "attraction" as const,
        cost: 700,
        rating: 4.6,
        swapOptions: [
          createSwapOption(
            `swap-gen-d4-a1-opt1`,
            `${destClean} Central Souvenir & Spice Market Walk`,
            `Vibrant historic bazaar with handicrafts, textiles and spices · 10:00 am`,
            -300,
            -0.3,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d4-a1-opt2`,
            `${destClean} Modern Art Pavilion & Sculpture Gardens`,
            `Contemporary art exhibits and tranquil outdoor sculptures · 10:00 am`,
            400,
            -0.4,
            travelerNames
          ),
        ],
      },
      act2: {
        name: `Celebration Farewell Lunch`,
        desc: `Handcrafted tasting menu celebrating the very best recipes of the ${destClean} region`,
        time: "01:00 pm",
        cat: "food" as const,
        cost: 2200,
        rating: 4.8,
        swapOptions: [
          createSwapOption(
            `swap-gen-d4-a2-opt1`,
            `${destClean} Signature Chef Tasting Experience & Wine Pairing`,
            `Gourmet multi-course farewell feast at premier city restaurant · 01:00 pm`,
            800,
            -0.5,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d4-a2-opt2`,
            `${destClean} Traditional Regional Thali Feast with Local Sweets`,
            `Plantain leaf traditional platter with authentic homemade desserts · 01:00 pm`,
            -500,
            -0.3,
            travelerNames
          ),
        ],
      },
      act3: {
        name: `${destClean} Airport / Rail Departure Transfer`,
        desc: `Private comfortable AC transfer with luggage assistance for a stress-free departure`,
        time: "04:00 pm",
        cat: "transport" as const,
        cost: 1600,
        rating: 4.9,
        swapOptions: [
          createSwapOption(
            `swap-gen-d4-a3-opt1`,
            `${destClean} Private Chauffeur Luxury Sedan Transfer`,
            `Door-to-terminal luxury vehicle with luggage porter service · 04:00 pm`,
            600,
            -0.3,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d4-a3-opt2`,
            `${destClean} Express Airport Shuttle & Transit Link`,
            `Rapid transit connection skipping city highway congestion · 04:00 pm`,
            -400,
            -0.2,
            travelerNames
          ),
        ],
      },
    },
    {
      theme: "Surrounding Countryside & Day Excursion",
      act1: {
        name: `${destClean} Surrounding Countryside Day Trip`,
        desc: `Scenic excursion to neighboring historic villages, waterfalls & hidden gems`,
        time: "09:30 am",
        cat: "attraction" as const,
        cost: 2200,
        rating: 4.8,
        swapOptions: [
          createSwapOption(
            `swap-gen-d5-a1-opt1`,
            `${destClean} Ancient Fortress & Hilltop Citadel Hike`,
            `Scenic morning hike to historic stone battlement ruins · 09:00 am`,
            -400,
            -0.4,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d5-a1-opt2`,
            `${destClean} Countryside Horseback Trail & Lake Picnic`,
            `Gentle trail ride through rolling meadows and cedar groves · 09:30 am`,
            900,
            -0.6,
            travelerNames
          ),
        ],
      },
      act2: {
        name: `Traditional Village Heritage Feast`,
        desc: `Organic farm recipes and fresh local refreshments by the countryside`,
        time: "01:30 pm",
        cat: "food" as const,
        cost: 1600,
        rating: 4.6,
        swapOptions: [
          createSwapOption(
            `swap-gen-d5-a2-opt1`,
            `${destClean} Village Riverside Barbecue Feast`,
            `Grilled local skewers, garden vegetables & homemade breads · 01:30 pm`,
            400,
            -0.3,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d5-a2-opt2`,
            `${destClean} Countryside Bakery & Fresh Dairy Lunch`,
            `Artisanal cheeses, warm country loafs & fresh buttermilk · 01:00 pm`,
            -400,
            -0.3,
            travelerNames
          ),
        ],
      },
      act3: {
        name: `${destClean} Twilight Riverfront Promenade`,
        desc: `Evening breeze, illuminated architectural monuments and local music`,
        time: "05:00 pm",
        cat: "attraction" as const,
        cost: 800,
        rating: 4.7,
        swapOptions: [
          createSwapOption(
            `swap-gen-d5-a3-opt1`,
            `${destClean} Illuminated Evening River Cruise`,
            `Night cruise with traditional musicians on board · 05:30 pm`,
            500,
            -0.5,
            travelerNames
          ),
          createSwapOption(
            `swap-gen-d5-a3-opt2`,
            `${destClean} Historic Fountain Square Street Café`,
            `Outdoor café seating with live street buskers · 05:00 pm`,
            -300,
            -0.2,
            travelerNames
          ),
        ],
      },
    },
  ];

  let detailedDays: DayDetailedPlan[] = [];
  const days: DayPlanOption[] = [];

  for (let i = 0; i < effectiveDays; i++) {
    const { dateStr, dayLabel, dayDateNum, fullDateStr } = computeDate(startDateStr, i);
    const dayTheme = dayThemes[i % dayThemes.length];

    const acts: DetailedActivity[] = [
      {
        id: `gen-d${i + 1}-a1`,
        name: dayTheme.act1.name,
        description: dayTheme.act1.desc,
        location_name: `${destClean} Center`,
        time: dayTheme.act1.time,
        start_time: `${dateStr}T14:00:00+05:30`,
        end_time: `${dateStr}T16:00:00+05:30`,
        category: dayTheme.act1.cat,
        cost: dayTheme.act1.cost,
        rating: dayTheme.act1.rating,
        isExpanded: false,
        swapOptions: dayTheme.act1.swapOptions,
      },
      {
        id: `gen-d${i + 1}-a2`,
        name: dayTheme.act2.name,
        description: dayTheme.act2.desc,
        location_name: `${destClean} Landmark`,
        time: dayTheme.act2.time,
        start_time: `${dateStr}T16:30:00+05:30`,
        end_time: `${dateStr}T18:30:00+05:30`,
        category: dayTheme.act2.cat,
        cost: dayTheme.act2.cost,
        rating: dayTheme.act2.rating,
        tipNote: "Certified guide provides rich historical context",
        isExpanded: false,
        swapOptions: dayTheme.act2.swapOptions,
      },
      {
        id: `gen-d${i + 1}-a3`,
        name: dayTheme.act3.name,
        description: dayTheme.act3.desc,
        location_name: `${destClean} Culinary Quarter`,
        time: dayTheme.act3.time,
        start_time: `${dateStr}T19:30:00+05:30`,
        end_time: `${dateStr}T21:30:00+05:30`,
        category: dayTheme.act3.cat,
        cost: dayTheme.act3.cost,
        rating: dayTheme.act3.rating,
        isExpanded: false,
        swapOptions: dayTheme.act3.swapOptions,
      },
    ];

    detailedDays.push({
      dayNumber: i + 1,
      dayLabel,
      dayDateNum,
      fullDateStr,
      hasChanges: false,
      activities: acts,
    });

    days.push({
      dayNumber: i + 1,
      dayDate: dateStr,
      selected: {
        id: acts[1].id,
        name: acts[1].name,
        description: acts[1].description,
        location_name: acts[1].location_name,
        start_time: acts[1].start_time,
        end_time: acts[1].end_time,
        category: acts[1].category,
        cost: acts[1].cost,
        estimated_steps: 3000,
        review_score: acts[1].rating,
        priority: 1,
        notes: acts[1].tipNote || "",
        satisfaction_tag: "Both happy · ₹0",
      },
      alternative: {
        id: `alt-gen-${i + 1}`,
        name: acts[1].swapOptions?.[0]?.name || "Alternative Tour",
        description: acts[1].swapOptions?.[0]?.subtitle || "",
        location_name: "Alternative Viewpoint",
        start_time: `${dateStr}T16:30:00+05:30`,
        end_time: `${dateStr}T18:30:00+05:30`,
        category: "attraction",
        cost: 1000,
        estimated_steps: 3500,
        review_score: 4.5,
        priority: 2,
        notes: "",
        satisfaction_tag: acts[1].swapOptions?.[0]?.groupDeltaStr || "",
      },
    });
  }

  // Ensure 100% of activities on all days have swap options
  detailedDays = ensureAllActivitiesHaveSwapOptions(detailedDays, travelerNames, destClean);

  const travelerScores = buildTravelerScores(travelerNames, 4);
  const totalCost = tripBudget && tripBudget > 0 ? tripBudget : 75000;
  const numTravelers = Math.max(1, travelerScores.length);

  const fairnessSuggestion: FairnessSuggestion = {
    dayNumber: Math.min(3, effectiveDays),
    currentActivityName: detailedDays[Math.min(2, effectiveDays - 1)]?.activities[1]?.name || `${destClean} Tour`,
    replacementActivityName: detailedDays[Math.min(2, effectiveDays - 1)]?.activities[1]?.swapOptions?.[0]?.name || `${destClean} Scenic Alternative`,
    description: `Swap Day ${Math.min(3, effectiveDays)} activity for a balanced alternative to lower regret by 4%, cost -₹400.`,
    kalpeshBefore: 24,
    kalpeshAfter: 20,
    abcBefore: 22,
    abcAfter: 19,
    costDelta: -400,
  };

  return {
    destination: destClean,
    title: `One ${destClean} Plan for All ${travelerScores.length}`,
    subtitle: `${travelerScores.map((t) => t.name).slice(0, 3).join(", ")} · ${travelerScores.length} members trip · Move a slider or swap an activity and everything updates live.`,
    preset: "balanced",
    budget: totalCost,
    relaxVsAdventure: 2,
    vegVsNonVeg: 2,
    cultureVsScenery: 2,
    tripLength: effectiveDays,
    voiceWeightMode: "equal",
    travelerWeight: 0,
    groupRegret: 22,
    previousGroupRegret: 25,
    travelerScores,
    fairnessLabel: "Balanced",
    fairnessGap: 2,
    totalCost,
    costPerPerson: Math.round(totalCost / numTravelers),
    days,
    detailedDays,
    selectedDayIndex: 0,
    fairnessSuggestion,
  };
}

// ── Master Router Function ───────────────────────────────────────────────────
export function generateUnifiedPlan(
  destination: string,
  startDateStr?: string,
  travelerNames: string[] = ["kalpesh", "abc"],
  tripBudget?: number,
  daysCount?: number
): UnifiedItineraryState {
  const destLower = (destination || "").toLowerCase().trim();

  // 1. Chennai / Madras
  if (destLower.includes("chennai") || destLower.includes("madras")) {
    return getChennaiPlan(startDateStr, travelerNames, tripBudget || 112500, daysCount || 4);
  }

  // 2. Kashmir / Srinagar / Gulmarg / Pahalgam
  if (
    destLower.includes("kashmir") ||
    destLower.includes("srinagar") ||
    destLower.includes("gulmarg") ||
    destLower.includes("pahalgam")
  ) {
    return getKashmirInitialPlan(startDateStr || "2026-10-18", travelerNames, tripBudget || 96000, daysCount || 4);
  }

  // 3. Goa
  if (destLower.includes("goa") || destLower.includes("panaji")) {
    return getGoaPlan(startDateStr, travelerNames, tripBudget || 85000, daysCount || 4);
  }

  // 4. Any other destination (Dynamic location & date generator)
  return getDynamicUniversalPlan(
    destination || "Chennai",
    startDateStr,
    travelerNames,
    tripBudget || 80000,
    daysCount || 4
  );
}
