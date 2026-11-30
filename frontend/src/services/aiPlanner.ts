// AI Planner service — uses Groq API via gemini.ts (drop-in)
// Uses JSON mode + simplified prompts to prevent truncation

import { callGemini, extractJSON, todayIST, handleGeminiError } from "./gemini";
import { supabase } from "@/integrations/supabase/client";
import { getMeghalayaPlanData } from "@/data/meghalayaPlan";

// ── Group preference types & loader ──────────────────────────────────────────

export interface GroupMemberProfile {
  id: string;
  name: string;
  avatar_url?: string | null;
  role: "organizer" | "member";
  diet: string;
  dietLabel: string;
  cuisines: string[];
  allergies: string[];
  pace: string;
  cultureVsScenery?: 1 | 2 | 3;
  notes?: string;
  individualBudget?: number | null;
  priorities?: {
    foodPriority?: string;
    travelStyle?: string;
    tripPace?: string;
  };
}

export interface GroupPreferenceSummary {
  totalTravelers: number;
  dietCounts: Record<string, number>;
  hasVeg: boolean;
  hasNonVeg: boolean;
  hasVeganOrJain: boolean;
  cuisines: string[];
  members: GroupMemberProfile[];
  allAllergies: string[];
  savedPriorities?: {
    foodPriority?: string;
    travelStyle?: string;
    tripPace?: string;
  };
}

export const DIET_LABEL_MAP: Record<string, string> = {
  vegetarian: "Vegetarian 🥦",
  "non-vegetarian": "Non-Vegetarian 🍗",
  both: "Both / Flexible 🍽️",
  eggetarian: "Eggetarian 🍳",
  vegan: "Vegan 🥑",
  jain: "Jain 🥕",
  halal: "Halal 🥩",
  unspecified: "Flexible / Not specified 🍽️",
};

export async function getTripGroupPreferences(tripId: string): Promise<GroupPreferenceSummary | null> {
  try {
    // 1. Fetch trip organizer
    const { data: trip } = await supabase
      .from("trips")
      .select("id, organizer_id, name")
      .eq("id", tripId)
      .single();

    if (!trip) return null;

    // 2. Fetch all memberships for this trip
    const { data: memberships } = await supabase
      .from("trip_memberships")
      .select("user_id, role")
      .eq("trip_id", tripId);

    const userIds = new Set<string>();
    if (trip.organizer_id) userIds.add(trip.organizer_id);
    (memberships || []).forEach((m) => {
      if (m.user_id) userIds.add(m.user_id);
    });

    if (userIds.size === 0) return null;

    // 3. Fetch active itinerary to read synced group priorities and member diets
    const { data: itinerary } = await supabase
      .from("itineraries")
      .select("id, cost_breakdown")
      .eq("trip_id", tripId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const costBreakdown = (itinerary?.cost_breakdown as Record<string, any>) || {};
    const tripMemberDiets: Record<string, string> = costBreakdown.member_diets || {};
    const tripMemberAllergies: Record<string, string[]> = costBreakdown.member_allergies || {};
    const tripMemberBudgets: Record<string, number> = costBreakdown.member_budgets || {};
    const tripMemberPriorities: Record<string, any> = costBreakdown.member_priorities || {};
    const tripPriorities = costBreakdown.priorities || {};

    // Also check localStorage fallback for instant responsiveness
    let localPriorities = {};
    try {
      const localStr = localStorage.getItem(`atlas_trip_priorities_${tripId}`);
      if (localStr) localPriorities = JSON.parse(localStr);
    } catch {
      /* ignore */
    }
    const mergedPriorities = { ...localPriorities, ...tripPriorities };

    // 4. Fetch profiles for all members
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name, avatar_url, preferences, travel_personality")
      .in("id", Array.from(userIds));

    if (!profiles || profiles.length === 0) return null;

    const dietCounts: Record<string, number> = {};
    const cuisineSet = new Set<string>();
    const allergySet = new Set<string>();
    const memberProfiles: GroupMemberProfile[] = [];

    profiles.forEach((p) => {
      const prefs = (p.preferences as Record<string, any>) ?? {};
      let rawDiet = (
        tripMemberDiets[p.id] ||
        prefs.dietary_preference ||
        prefs.food_preference ||
        prefs.diet ||
        ""
      ).toLowerCase().trim();

      // Normalize common synonyms
      if (rawDiet === "veg" || rawDiet === "pure veg" || rawDiet === "pure_veg") rawDiet = "vegetarian";
      if (rawDiet === "non-veg" || rawDiet === "non_veg" || rawDiet === "non veg" || rawDiet === "nonvegetarian") rawDiet = "non-vegetarian";
      if (rawDiet === "both" || rawDiet === "mixed" || rawDiet === "balanced" || rawDiet === "balanced_dining" || rawDiet === "flexible") rawDiet = "both";

      if (!rawDiet) {
        rawDiet = "unspecified";
      }

      dietCounts[rawDiet] = (dietCounts[rawDiet] || 0) + 1;

      const userCuisines = Array.isArray(prefs.cuisine_preferences) ? prefs.cuisine_preferences : [];
      userCuisines.forEach((c: string) => cuisineSet.add(c));

      const rawAllergies = Array.isArray(tripMemberAllergies[p.id])
        ? tripMemberAllergies[p.id]
        : Array.isArray(prefs.food_allergies)
          ? prefs.food_allergies
          : [];
      const memberAllergies = rawAllergies
        .map((a: unknown) => String(a).trim())
        .filter(Boolean);
      memberAllergies.forEach((a: string) => allergySet.add(a));

      const rawBudget = tripMemberBudgets[p.id] ?? prefs.individual_budget;
      const memberBudget =
        typeof rawBudget === "number" && rawBudget > 0
          ? rawBudget
          : typeof rawBudget === "string" && Number(rawBudget) > 0
            ? Number(rawBudget)
            : null;

      const isOrganizer = p.id === trip.organizer_id;

      const rawThemePref = Number(prefs.culture_vs_scenery);
      const memberCultureVsScenery: 1 | 2 | 3 | undefined =
        rawThemePref === 1 || rawThemePref === 2 || rawThemePref === 3
          ? rawThemePref
          : undefined;

      memberProfiles.push({
        id: p.id,
        name: p.name || (isOrganizer ? "Trip Creator" : "Member"),
        avatar_url: p.avatar_url,
        role: isOrganizer ? "organizer" : "member",
        diet: rawDiet,
        dietLabel: DIET_LABEL_MAP[rawDiet] || rawDiet,
        cuisines: userCuisines,
        allergies: memberAllergies,
        individualBudget: memberBudget,
        pace: prefs.preferred_pace || "moderate",
        cultureVsScenery: memberCultureVsScenery,
        notes: prefs.dietary_notes || undefined,
        priorities: tripMemberPriorities[p.id] || {},
      });
    });

    const hasVeg = !!(
      dietCounts.vegetarian ||
      dietCounts.vegan ||
      dietCounts.jain ||
      dietCounts.eggetarian ||
      dietCounts.both
    );
    const hasNonVeg = !!(
      dietCounts["non-vegetarian"] ||
      dietCounts.halal ||
      dietCounts.both
    );
    const hasVeganOrJain = !!(dietCounts.vegan || dietCounts.jain);

    return {
      totalTravelers: memberProfiles.length,
      dietCounts,
      hasVeg,
      hasNonVeg,
      hasVeganOrJain,
      cuisines: Array.from(cuisineSet),
      allAllergies: Array.from(allergySet),
      members: memberProfiles,
      savedPriorities: mergedPriorities,
    };
  } catch (err) {
    console.error("Error fetching group preferences:", err);
    return null;
  }
}

// ── Traveler / Group memory context builder ───────────────────────────────────

export function buildGroupDietaryAndAllergyContext(group: GroupPreferenceSummary): string {
  let ctx = `\n\nGROUP TRAVELERS & DIETARY MATRIX (${group.totalTravelers} members):\n`;

  const dietSummaryList = Object.entries(group.dietCounts)
    .map(([diet, count]) => `${count}x ${DIET_LABEL_MAP[diet] || diet}`)
    .join(", ");
  ctx += `- Group Diet Distribution: ${dietSummaryList}\n`;

  if (group.cuisines.length > 0) {
    ctx += `- Group Preferred Cuisines (Preference): ${group.cuisines.join(", ")}\n`;
  }

  if (group.allAllergies && group.allAllergies.length > 0) {
    ctx += `\nHARD SAFETY & ALLERGY CONSTRAINTS (NON-NEGOTIABLE — NOT A PREFERENCE SCORE):\n`;
    ctx += `- Strictly Prohibited Allergens: ${group.allAllergies.join(", ")}\n`;
    ctx += `- HARD DINING CONSTRAINT: NEVER recommend dishes, street food stalls, or restaurants centered around [${group.allAllergies.join(", ")}]. Every meal activity MUST offer verified allergen-safe options and avoid cross-contamination. Never trade off an allergy constraint for budget, convenience, or another traveler's preference.\n`;
  }

  ctx += `- Individual Members:\n`;
  group.members.forEach((m) => {
    let mPrios = "";
    if (m.priorities?.foodPriority || m.priorities?.travelStyle || m.priorities?.tripPace) {
      mPrios = ` [Priorities: Food=${m.priorities.foodPriority || "Group Default"}, Travel=${m.priorities.travelStyle || "Group Default"}, Pace=${m.priorities.tripPace || "Group Default"}]`;
    }
    const allergyText =
      m.allergies && m.allergies.length > 0
        ? `, HARD ALLERGIES = [${m.allergies.join(", ")}]`
        : "";
    ctx += `  * ${m.name} (${m.role}): Diet = ${m.dietLabel}, Pace = ${m.pace}${
      m.cuisines.length > 0 ? `, Likes = ${m.cuisines.join("/")}` : ""
    }${allergyText}${m.notes ? `, Notes = "${m.notes}"` : ""}${mPrios}\n`;
  });

  ctx += `\nCRITICAL REGRET-MINIMIZATION RULES FOR THIS GROUP:\n`;
  if (group.hasVeg && group.hasNonVeg) {
    ctx += `- MANDATORY DUAL-DIET INCLUSIVITY: The group has BOTH Vegetarian and Non-Vegetarian travelers. ALL meal and food activities MUST be scheduled at venues (multi-cuisine restaurants, famous food streets, food courts, or reputable dual-kitchen eateries) offering high-quality dining for both Veg and Non-Veg eaters so nobody feels left out or experiences meal regret.\n`;
  } else if (group.hasVeg) {
    ctx += `- PURE VEG INCLUSION: Prioritize top-rated vegetarian cuisine and popular regional veg eateries.\n`;
  } else if (group.hasNonVeg) {
    ctx += `- NON-VEG SPECIALTIES: Include iconic regional non-veg specialties and top-rated meat/seafood spots.\n`;
  }
  if (group.hasVeganOrJain) {
    ctx += `- SPECIAL DIETARY ACCOMMODATION: Provide clean, customizable options suitable for Vegan/Jain dietary needs.\n`;
  }

  return ctx;
}

async function loadMemoryContext(tripId?: string): Promise<string> {
  try {
    // If tripId is provided, attempt to aggregate all group members' profiles
    if (tripId) {
      const group = await getTripGroupPreferences(tripId);
      if (group && group.members.length > 0) return buildGroupDietaryAndAllergyContext(group);
    }

    // Fallback to current authenticated user profile
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) return "";

    const { data: profile } = await supabase
      .from("profiles")
      .select("preferences, travel_personality, travel_history")
      .eq("id", session.user.id)
      .maybeSingle();

    if (!profile) return "";

    const prefs = (profile.preferences as Record<string, unknown>) ?? {};
    const personality =
      (profile.travel_personality as Record<string, unknown>) ?? {};
    const history = (profile.travel_history as unknown[]) ?? [];

    if (!Object.keys(prefs).length && !Object.keys(personality).length)
      return "";

    let ctx = "\n\nTRAVELER PREFERENCES:\n";
    const p = personality as Record<string, string>;
    if (p.type) ctx += `- Personality: ${p.type}\n`;
    const pref = prefs as Record<string, unknown>;
    if (pref.dietary_preference)
      ctx += `- Diet: ${DIET_LABEL_MAP[String(pref.dietary_preference)] || String(pref.dietary_preference)}\n`;
    if (pref.preferred_pace) ctx += `- Pace: ${pref.preferred_pace}\n`;
    if (
      Array.isArray(pref.favorite_categories) &&
      pref.favorite_categories.length
    )
      ctx += `- Likes: ${(pref.favorite_categories as string[]).join(", ")}\n`;
    if (
      Array.isArray(pref.cuisine_preferences) &&
      pref.cuisine_preferences.length
    )
      ctx += `- Cuisine: ${(pref.cuisine_preferences as string[]).join(", ")}\n`;
    if (pref.dietary_notes) ctx += `- Dietary Notes: ${pref.dietary_notes}\n`;
    if (Array.isArray(pref.food_allergies) && pref.food_allergies.length > 0) {
      ctx += `- HARD SAFETY & ALLERGY CONSTRAINTS (NON-NEGOTIABLE): Strictly exclude [${(pref.food_allergies as string[]).join(", ")}] from all meals and dining venues.\n`;
    }
    if (pref.accommodation_style)
      ctx += `- Stay: ${pref.accommodation_style}\n`;
    if (pref.avg_daily_budget)
      ctx += `- Avg daily budget: ₹${pref.avg_daily_budget}\n`;
    const dests = history
      .map((h) =>
        typeof h === "object" && h !== null
          ? (h as Record<string, string>).destination
          : String(h),
      )
      .filter(Boolean)
      .join(", ");
    if (dests) ctx += `- Past destinations: ${dests}\n`;
    return ctx;
  } catch {
    return "";
  }
}

// ── plan-itinerary ────────────────────────────────────────────────────────────

export async function planItinerary(params: {
  tripId?: string;
  destination: string;
  days: number;
  travelers: number;
  budget: number;
  interests?: string[];
  tripType?: string;
}): Promise<unknown> {
  const {
    tripId,
    destination,
    days,
    travelers,
    budget,
    interests = ["culture", "food", "sightseeing"],
    tripType = "leisure",
  } = params;

  if (!destination) throw new Error("destination is required");
  if (!days) throw new Error("days is required");
  if (!travelers) throw new Error("travelers is required");
  if (!budget) throw new Error("budget is required");

  const startDate = todayIST();
  const memoryContext = await loadMemoryContext(tripId);

  const systemPrompt =
    "You are an expert Indian travel planner specializing in group-inclusive and dietary-aware itineraries. " +
    "Always respond with a single valid JSON object. " +
    "No markdown, no code fences, no explanation — pure JSON only.";

  const perPersonBudget = Math.round(budget / travelers);
  const userPrompt = `Plan a ${days}-day trip to ${destination} for ${travelers} person(s).
Budget: ₹${budget} total (₹${perPersonBudget} per person). Trip type: ${tripType}. Interests: ${interests.join(", ")}.
Start date: ${startDate}.${memoryContext}

Return a JSON object with this exact shape:
{
  "activities": [
    {
      "name": string,
      "description": string,
      "location_name": string,
      "location_lat": number,
      "location_lng": number,
      "start_time": "YYYY-MM-DDTHH:MM:SS+05:30",
      "end_time": "YYYY-MM-DDTHH:MM:SS+05:30",
      "category": "food" | "attraction" | "transport" | "shopping" | "accommodation" | "other",
      "cost": number,
      "estimated_steps": number,
      "review_score": number,
      "priority": number,
      "notes": string
    }
  ],
  "total_cost": number,
  "explanation": string,
  "reasoning": {
    "plan_title": string,
    "selection_summary": string,
    "why_these_activities": string,
    "budget_strategy": string,
    "cost_highlights": [string],
    "best_value_picks": [string],
    "time_optimization": string,
    "traveler_fit": string,
    "local_tips": [string],
    "potential_savings": [string],
    "selection_criteria": [
      {
        "criterion": string,
        "reason": string,
        "icon": string
      }
    ]
  }
}

Rules:
- Aim for ${Math.min(days * 4, 20)} activities spread across ${days} days
- Use real lat/lng for ${destination}
- All costs in INR, total_cost <= ₹${budget}
- start_time and end_time must use +05:30 timezone offset
- If food activities are included, ensure notes highlight both Veg & Non-Veg compatibility if the group is mixed
- reasoning.plan_title: short catchy title for this itinerary (e.g. "Inclusive Explorer", "Balanced Highlights")
- reasoning.selection_summary: 2-3 sentence executive summary of WHY this plan was chosen
- reasoning.why_these_activities: explain the specific logic for activity selection
- reasoning.budget_strategy: explain how budget was allocated
- reasoning.cost_highlights: 3-4 bullet strings about where money is saved or spent well
- reasoning.best_value_picks: 2-3 activity names that offer the best value for money
- reasoning.time_optimization: how activities are sequenced to minimize travel time
- reasoning.traveler_fit: how this plan matches group preferences and dietary needs
- reasoning.local_tips: 3-5 insider tips
- reasoning.potential_savings: 2-3 suggestions for further cost reduction
- reasoning.selection_criteria: array of 4-6 criteria objects explaining plan decisions`;

  try {
    const raw = await callGemini(systemPrompt, userPrompt, 0.7, 8192, true);
    return extractJSON(raw);
  } catch (err) {
    throw new Error(handleGeminiError(err));
  }
}

// ── regret-counterfactual ─────────────────────────────────────────────────────

export async function regretCounterfactual(params: {
  tripId?: string;
  destination: string;
  days: number;
  travelers: number;
  budget: number;
  interests?: string[];
  tripType?: string;
  foodPreference?: string;
  travelStyle?: string;
  tripPace?: string;
  priorityFocus?: string;
  startDate?: string;
}): Promise<unknown> {
  const {
    tripId,
    destination,
    days,
    travelers,
    budget,
    interests = ["culture", "food", "sightseeing"],
    tripType = "leisure",
    foodPreference,
    travelStyle,
    tripPace,
    priorityFocus,
    startDate: customStartDate,
  } = params;

  if (!destination) throw new Error("destination is required");
  if (!days) throw new Error("days is required");
  if (!travelers) throw new Error("travelers is required");
  if (!budget) throw new Error("budget is required");

  const startDate = customStartDate || "2026-12-15";
  const memoryContext = await loadMemoryContext(tripId);

  const systemPrompt =
    "You are an expert travel planner specialising in regret-aware counterfactual planning for group travel. " +
    "You carefully balance budget, experience quality, physical fatigue, and group dietary satisfaction so no individual traveler suffers regret. " +
    "Always respond with a single valid JSON object. " +
    "No markdown, no code fences, no explanation — pure JSON only.";

  const customPreferences = [
    foodPreference ? `Food & Dining Preference: ${foodPreference}` : "",
    travelStyle ? `Travel & Transit Mode: ${travelStyle}` : "",
    tripPace ? `Trip Pace: ${tripPace}` : "",
    priorityFocus ? `Priority Focus: ${priorityFocus}` : "",
  ].filter(Boolean).join(". ");

  const activitiesPerPlan = Math.min(days * 3, 12);

  const userPrompt = `Generate 3 counterfactual trip plans to ${destination} for ${travelers} person(s), ${days} days.
Budget: ₹${budget}. Type: ${tripType}. Interests: ${interests.join(", ")}.
${customPreferences ? `Group Priorities: ${customPreferences}` : ""}
Start date: ${startDate}.${memoryContext}

Plans to generate:
1. "budget" — minimise cost, street food hubs, free attractions, maximum financial peace of mind
2. "balanced" — best value, balanced mix of iconic sights and cultural spots, high satisfaction across all diets
3. "experience" — premium unique experiences, top-rated dual-friendly dining, maximum memories

Return a JSON object:
{
  "plans": [
    {
      "variant": "budget" | "balanced" | "experience",
      "label": string,
      "tagline": string,
      "total_cost": number,
      "fatigue_level": number (0-100),
      "budget_overrun_risk": number (0-100),
      "experience_quality": number (0-100),
      "regret_score": number (0.0-1.0, lower=less regret),
      "traveler_regrets": [
        {
          "name": string,
          "regret_score": number (0.0-1.0, lower=less regret)
        }
      ],
      "dietary_inclusivity_note": string,
      "activities": [
        {
          "name": string,
          "description": string,
          "location_name": string,
          "location_lat": number,
          "location_lng": number,
          "start_time": "YYYY-MM-DDTHH:MM:SS+05:30",
          "end_time": "YYYY-MM-DDTHH:MM:SS+05:30",
          "category": "food" | "attraction" | "transport" | "shopping" | "accommodation" | "other",
          "cost": number,
          "estimated_steps": number,
          "review_score": number,
          "priority": number,
          "notes": string
        }
      ],
      "daily_summary": [string],
      "pros": [string],
      "cons": [string]
    }
  ],
  "recommendation": "budget" | "balanced" | "experience",
  "comparison_note": string
}

Rules:
- Each plan must have ${activitiesPerPlan} activities using real ${destination} places
- Use +05:30 timezone offset in all timestamps
- For food activities, ensure both Veg and Non-Veg preferences in the group are respected
- dietary_inclusivity_note: 1 concise sentence on how this variant satisfies the group's mixed dietary needs
- budget plan: minimise cost, total_cost ~${Math.round(budget * 0.6)} (regret calculated deterministically client-side)
- balanced plan: balanced value, total_cost ~${Math.round(budget * 0.8)} (regret calculated deterministically client-side)
- experience plan: maximize unique experiences, total_cost ~${Math.round(budget * 1.0)} (regret calculated deterministically client-side)`;

  // If requesting Meghalaya / Shillong, prioritize the comprehensive counterfactual benchmark data
  if (
    destination.toLowerCase().includes("meghalaya") ||
    destination.toLowerCase().includes("shillong")
  ) {
    return getMeghalayaPlanData(startDate, days);
  }

  try {
    const raw = await callGemini(systemPrompt, userPrompt, 0.7, 8192, true);
    return extractJSON(raw);
  } catch (err) {
    if (
      destination.toLowerCase().includes("meghalaya") ||
      destination.toLowerCase().includes("shillong")
    ) {
      return getMeghalayaPlanData(startDate, days);
    }
    throw new Error(handleGeminiError(err));
  }
}


// ── extract-intent ────────────────────────────────────────────────────────────

export async function extractIntent(params: {
  transcript: string;
}): Promise<unknown> {
  const { transcript } = params;
  if (!transcript || transcript.trim() === "")
    throw new Error("transcript is required");

  const systemPrompt =
    "You extract structured travel intent from natural language. " +
    "Respond with a single valid JSON object only. No prose, no markdown.";

  const userPrompt = `Extract travel intent from: "${transcript.trim()}"

Return JSON:
{
  "destination": string | null,
  "start_date": "YYYY-MM-DD" | null,
  "duration_days": number | null,
  "travelers_count": number | null,
  "budget_range": { "min": number, "max": number } | null,
  "interests": [string],
  "trip_type": "solo" | "couple" | "friends" | "family" | null,
  "confidence": number (0-1)
}`;

  try {
    const raw = await callGemini(systemPrompt, userPrompt, 0.0, 512, true);
    return extractJSON(raw);
  } catch {
    return {
      destination: null,
      start_date: null,
      duration_days: null,
      travelers_count: null,
      budget_range: null,
      interests: [],
      trip_type: null,
      confidence: 0,
    };
  }
}

// ── Unified action-based dispatcher ──────────────────────────────────────────

export async function aiPlanner(body: {
  action: string;
  [key: string]: unknown;
}): Promise<unknown> {
  const { action, ...params } = body;

  switch (action) {
    case "plan-itinerary":
      return planItinerary(params as Parameters<typeof planItinerary>[0]);
    case "regret-counterfactual":
      return regretCounterfactual(
        params as Parameters<typeof regretCounterfactual>[0],
      );
    case "extract-intent":
      return extractIntent(params as Parameters<typeof extractIntent>[0]);
    default:
      throw new Error(
        `Unknown action: "${action}". Supported: plan-itinerary, regret-counterfactual, extract-intent`,
      );
  }
}
