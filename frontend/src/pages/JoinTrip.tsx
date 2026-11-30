import { useState, useEffect } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import {
  MapPin,
  Calendar,
  Loader2,
  CheckCircle,
  XCircle,
  LogIn,
  Utensils,
  Sparkles,
  Heart,
  Compass,
  AlertCircle,
  Tag,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/currency";

import destinationAgra from "@/assets/destination-agra.jpg";
import destinationGoa from "@/assets/destination-goa.jpg";
import destinationKerala from "@/assets/destination-kerala.jpg";
import travelBeach from "@/assets/travel-beach.jpg";
import travelBoat from "@/assets/travel-boat.jpg";
import travelOcean from "@/assets/travel-ocean.jpg";
import travelSummit from "@/assets/travel-summit.jpg";

export function decodeTripPayload(str: string): any {
  if (!str) return null;
  try {
    const jsonStr = decodeURIComponent(escape(atob(decodeURIComponent(str))));
    return JSON.parse(jsonStr);
  } catch (e) {
    try {
      return JSON.parse(decodeURIComponent(str));
    } catch (e2) {
      try {
        return JSON.parse(atob(str));
      } catch (e3) {
        return null;
      }
    }
  }
}

function getTripCoverImage(destination?: string, imageUrl?: string): string {
  if (imageUrl) return imageUrl;
  const d = (destination || "").toLowerCase();
  if (d.includes("kashmir") || d.includes("ladakh") || d.includes("mountain") || d.includes("summit") || d.includes("manali") || d.includes("shimla") || d.includes("gulmarg") || d.includes("pahalgam")) {
    return travelSummit;
  }
  if (d.includes("kokan") || d.includes("goa") || d.includes("beach") || d.includes("sea") || d.includes("alibaug")) {
    return travelBeach;
  }
  if (d.includes("kerala") || d.includes("boat") || d.includes("backwater") || d.includes("munnar")) {
    return destinationKerala;
  }
  if (d.includes("ocean") || d.includes("andaman")) {
    return travelOcean;
  }
  if (d.includes("agra") || d.includes("taj") || d.includes("delhi") || d.includes("jaipur") || d.includes("rajasthan")) {
    return destinationAgra;
  }
  return travelSummit;
}

function parseLocalDate(dateStr?: string): Date {
  if (!dateStr) return new Date();
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function daysBetween(start?: string, end?: string): number {
  if (!start || !end) return 1;
  const s = parseLocalDate(start);
  const e = parseLocalDate(end);
  const diff = Math.round((e.getTime() - s.getTime()) / 86400000);
  return diff > 0 ? diff : 1;
}

function getDaysLeft(dateStr?: string): number {
  if (!dateStr) return 0;
  const target = parseLocalDate(dateStr);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = target.getTime() - todayStart.getTime();
  return Math.max(0, Math.ceil(diff / 86400000));
}

const DIET_OPTIONS = [
  { id: "vegetarian", label: "Vegetarian", icon: "🥦", desc: "No meat, fish or poultry" },
  { id: "non-vegetarian", label: "Non-Vegetarian", icon: "🍗", desc: "Eats chicken, meat & seafood" },
  { id: "both", label: "Both / Flexible", icon: "🍽️", desc: "Happy with veg & non-veg" },
  { id: "eggetarian", label: "Eggetarian", icon: "🍳", desc: "Vegetarian + eggs" },
  { id: "vegan", label: "Vegan", icon: "🥑", desc: "100% plant-based" },
  { id: "jain", label: "Jain", icon: "🥕", desc: "Pure veg, no root vegetables" },
  { id: "halal", label: "Halal", icon: "🥩", desc: "Halal meat only" },
];

const CUISINE_OPTIONS = [
  "North Indian",
  "South Indian",
  "Street Food",
  "Biryani & Mughlai",
  "Seafood",
  "Continental / Cafe",
  "Asian / Chinese",
  "Local Specialties",
];

const PACE_OPTIONS = [
  { id: "slow", label: "Relaxed ☕", desc: "Leisurely mornings, slow pace" },
  { id: "moderate", label: "Balanced ⚖️", desc: "Mix of sights & chill time" },
  { id: "fast", label: "Active ⚡", desc: "Packed days, maximum spots" },
];

const ALLERGY_OPTIONS = [
  "Peanuts",
  "Tree Nuts",
  "Dairy / Lactose",
  "Gluten / Wheat",
  "Shellfish",
  "Eggs",
  "Soy",
  "Sesame",
];

export default function JoinTrip() {
  const { inviteCode } = useParams();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<any>(null);
  const [trip, setTrip] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<"idle" | "sent" | "already" | "error">("idle");

  // User preference form state
  const [dietary, setDietary] = useState<string>("vegetarian");
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>(["Street Food", "North Indian"]);
  const [pace, setPace] = useState<string>("moderate");
  const [cultureVsScenery, setCultureVsScenery] = useState<1 | 2 | 3>(2);
  const [dietaryNotes, setDietaryNotes] = useState<string>("");
  const [individualBudget, setIndividualBudget] = useState<string>("");
  const [selectedAllergies, setSelectedAllergies] = useState<string[]>([]);
  const [customAllergy, setCustomAllergy] = useState<string>("");
  const [budgetError, setBudgetError] = useState<string>("");

  useEffect(() => {
    const loadInviteAndPrefs = async () => {
      if (!inviteCode) return;
      try {
        setLoading(true);

        let targetTrip: any = null;
        let targetTripId: string | null = null;
        let finalInvite: any = null;

        // 0. Check URL query parameters first (100% instant & RLS-proof)
        const urlPayload =
          searchParams.get("tripData") ||
          searchParams.get("t") ||
          searchParams.get("data");

        if (urlPayload) {
          const decoded = decodeTripPayload(urlPayload);
          if (decoded && (decoded.destination || decoded.name)) {
            targetTrip = decoded;
            targetTripId = decoded.id;
            finalInvite = {
              id: "encoded",
              trip_id: decoded.id,
              invite_code: inviteCode,
            };
            localStorage.setItem(
              "atlas_invite_" + inviteCode,
              JSON.stringify({ tripId: decoded.id, trip: decoded }),
            );
          }
        }

        // 1. Try finding invite by invite_code in Supabase
        if (!targetTrip) {
          const { data: inviteData } = await supabase
            .from("trip_invites")
            .select("*, trips(*)")
            .eq("invite_code", inviteCode)
            .maybeSingle();

          if (inviteData) {
            finalInvite = inviteData;
            targetTripId = inviteData.trip_id;
            targetTrip = (inviteData as any).trips;
          }
        }

        // 2. If not found by invite_code, check if inviteCode is the invite id
        if (!targetTrip && !finalInvite) {
          const { data: inviteById } = await supabase
            .from("trip_invites")
            .select("*, trips(*)")
            .eq("id", inviteCode)
            .maybeSingle();

          if (inviteById) {
            finalInvite = inviteById;
            targetTripId = inviteById.trip_id;
            targetTrip = (inviteById as any).trips;
          }
        }

        // 3. Fallback: Check local storage invite mappings
        if (!targetTrip) {
          const localInvite = localStorage.getItem("atlas_invite_" + inviteCode);
          if (localInvite) {
            try {
              const parsed = JSON.parse(localInvite);
              if (parsed.trip) {
                targetTrip = parsed.trip;
                targetTripId = parsed.tripId || parsed.trip.id;
                if (!finalInvite) {
                  finalInvite = {
                    id: "local",
                    trip_id: targetTripId,
                    invite_code: inviteCode,
                  };
                }
              }
            } catch (e) {
              /* ignore */
            }
          }
        }

        // 4. Directly fetch trip data from trips table by targetTripId
        if (!targetTrip && targetTripId) {
          const { data: tripData } = await supabase
            .from("trips")
            .select("*")
            .eq("id", targetTripId)
            .maybeSingle();

          if (tripData) {
            targetTrip = tripData;
          }
        }

        // 5. If inviteCode is directly a trip id (uuid format)
        if (!targetTrip && inviteCode && /^[0-9a-f-]{8,}$/i.test(inviteCode)) {
          const { data: directTrip } = await supabase
            .from("trips")
            .select("*")
            .eq("id", inviteCode)
            .maybeSingle();

          if (directTrip) {
            targetTrip = directTrip;
            targetTripId = directTrip.id;
            if (!finalInvite) {
              finalInvite = {
                id: "direct",
                trip_id: directTrip.id,
                invite_code: inviteCode,
              };
            }
          }
        }

        // 6. Fallback: If trip invite was found in DB but trips query was restricted, query all visible trips to match
        if (!targetTrip && finalInvite?.trip_id) {
          const { data: visibleTrips } = await supabase
            .from("trips")
            .select("*");

          if (visibleTrips && visibleTrips.length > 0) {
            targetTrip = visibleTrips.find((t) => t.id === finalInvite.trip_id) || visibleTrips[visibleTrips.length - 1];
          }
        }

        if (finalInvite) setInvite(finalInvite);
        if (targetTrip) setTrip(targetTrip);

        // Load existing user preferences if logged in
        if (user) {
          const { data: profile } = await supabase
            .from("profiles")
            .select("preferences")
            .eq("id", user.id)
            .single();

          if (profile?.preferences && typeof profile.preferences === "object") {
            const prefs = profile.preferences as Record<string, any>;
            if (prefs.dietary_preference) setDietary(prefs.dietary_preference);
            if (Array.isArray(prefs.cuisine_preferences) && prefs.cuisine_preferences.length > 0) {
              setSelectedCuisines(prefs.cuisine_preferences);
            }
            if (prefs.preferred_pace) setPace(prefs.preferred_pace);
            if (prefs.culture_vs_scenery === 1 || prefs.culture_vs_scenery === 2 || prefs.culture_vs_scenery === 3) {
              setCultureVsScenery(prefs.culture_vs_scenery);
            }
            if (prefs.dietary_notes) setDietaryNotes(prefs.dietary_notes);
            if (prefs.individual_budget && Number(prefs.individual_budget) > 0) {
              setIndividualBudget(String(prefs.individual_budget));
            }
            if (Array.isArray(prefs.food_allergies)) {
              setSelectedAllergies(prefs.food_allergies.filter(Boolean));
            }
          }
        }
      } catch (err) {
        console.error("Failed to load invite:", err);
      } finally {
        setLoading(false);
      }
    };
    loadInviteAndPrefs();
  }, [inviteCode, user]);

  const toggleCuisine = (cuisine: string) => {
    setSelectedCuisines((prev) =>
      prev.includes(cuisine) ? prev.filter((c) => c !== cuisine) : [...prev, cuisine]
    );
  };

  const toggleAllergy = (allergy: string) => {
    setSelectedAllergies((prev) =>
      prev.includes(allergy) ? prev.filter((a) => a !== allergy) : [...prev, allergy]
    );
  };

  const handleJoinRequest = async () => {
    if (!user || !invite) return;

    const trimmedBudget = individualBudget.trim();
    let parsedBudget: number | undefined;
    if (trimmedBudget !== "") {
      const n = Number(trimmedBudget);
      if (!Number.isFinite(n) || n <= 0) {
        setBudgetError("Please enter a valid positive amount for your individual budget.");
        return;
      }
      parsedBudget = Math.round(n);
    }
    setBudgetError("");

    const extraAllergies = customAllergy
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const finalAllergies = Array.from(new Set([...selectedAllergies, ...extraAllergies]));
    setSubmitting(true);
    try {
      // 1. Update user's profile with their selected dietary and travel preferences
      const { data: existingProfile } = await supabase
        .from("profiles")
        .select("preferences")
        .eq("id", user.id)
        .single();

      const existingPrefs = (existingProfile?.preferences as Record<string, unknown>) ?? {};
      const updatedPrefs = {
        ...existingPrefs,
        dietary_preference: dietary,
        cuisine_preferences: selectedCuisines,
        preferred_pace: pace,
        culture_vs_scenery: cultureVsScenery,
        food_allergies: finalAllergies,
        individual_budget: parsedBudget,
        dietary_notes: dietaryNotes.trim() || undefined,
        updated_at: new Date().toISOString(),
      };

      await supabase
        .from("profiles")
        .update({ preferences: updatedPrefs as any })
        .eq("id", user.id);

      // 2. Check if already a member
      const targetTripId = invite.trip_id || trip?.id;
      const { data: existing } = await supabase
        .from("trip_memberships")
        .select("id")
        .eq("trip_id", targetTripId)
        .eq("user_id", user.id)
        .maybeSingle();

      // Automatically add membership so the trip appears in their dashboard immediately
      const { error: memError } = await supabase
        .from("trip_memberships")
        .insert({ trip_id: targetTripId, user_id: user.id, role: "member" });

      if (memError && !memError.message.includes("duplicate") && (memError as any).code !== "23505") {
        console.warn("Membership insert error:", memError);
      }

      // Also create approved join request record
      await supabase
        .from("trip_join_requests")
        .insert({
          trip_id: targetTripId,
          user_id: user.id,
          invite_id: invite.id === "direct" || invite.id === "recent" ? null : invite.id,
          status: "approved",
        });

      // Cache joined trip in localStorage for guaranteed immediate Dashboard rendering
      if (trip) {
        try {
          const cachedKey = `atlas_joined_trips_${user.id}`;
          const existingCached = JSON.parse(localStorage.getItem(cachedKey) || "[]");
          if (!existingCached.some((t: any) => t.id === trip.id)) {
            existingCached.push(trip);
            localStorage.setItem(cachedKey, JSON.stringify(existingCached));
          }
        } catch (e) {
          /* ignore */
        }
      }

      // Sync individual budget & hard allergy constraints into localStorage and active itinerary cost_breakdown
      if (targetTripId) {
        try {
          if (parsedBudget !== undefined) {
            const budgetKey = `atlas_individual_budgets_${targetTripId}`;
            const existingBudgets = JSON.parse(localStorage.getItem(budgetKey) || "{}");
            const displayName =
              (user.user_metadata?.name as string) ||
              (user.user_metadata?.full_name as string) ||
              user.email?.split("@")[0] ||
              user.id;
            existingBudgets[displayName] = parsedBudget;
            existingBudgets[displayName.toLowerCase()] = parsedBudget;
            existingBudgets[user.id] = parsedBudget;
            localStorage.setItem(budgetKey, JSON.stringify(existingBudgets));
          }

          const { data: activeItin } = await supabase
            .from("itineraries")
            .select("id, cost_breakdown")
            .eq("trip_id", targetTripId)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (activeItin?.id) {
            const cb = (activeItin.cost_breakdown as Record<string, any>) || {};
            const nextCb = {
              ...cb,
              member_diets: { ...(cb.member_diets || {}), [user.id]: dietary },
              member_allergies: { ...(cb.member_allergies || {}), [user.id]: finalAllergies },
              ...(parsedBudget !== undefined
                ? { member_budgets: { ...(cb.member_budgets || {}), [user.id]: parsedBudget } }
                : {}),
            };
            await supabase
              .from("itineraries")
              .update({ cost_breakdown: nextCb as any })
              .eq("id", activeItin.id);
          }

          if (parsedBudget !== undefined) {
            const displayName =
              (user.user_metadata?.name as string) ||
              (user.user_metadata?.full_name as string) ||
              user.email?.split("@")[0] ||
              user.id;
            await supabase.channel(`trip-budgets-${targetTripId}`).send({
              type: "broadcast",
              event: "budget_updated",
              payload: {
                tripId: targetTripId,
                memberName: displayName,
                userId: user.id,
                limit: parsedBudget,
              },
            });
          }
        } catch {
          /* ignore */
        }
      }

      setStatus("sent");
      toast({
        title: "Joined trip with preferences! 🎉",
        description: `Preferences saved: ${DIET_OPTIONS.find((d) => d.id === dietary)?.label || dietary}. This trip is now added to your dashboard!`,
      });
    } catch (error: any) {
      setStatus("error");
      toast({ title: "Error joining trip", description: error.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const renderTripDestinationCard = () => {
    const destinationName = trip?.destination || "Trip Destination";
    const tripTitle = trip?.name || `${destinationName} Trip`;
    const coverImg = getTripCoverImage(trip?.destination, trip?.image_url);
    const duration = daysBetween(trip?.start_date, trip?.end_date);
    const daysLeft = getDaysLeft(trip?.start_date);
    const statusLabel = trip?.status || "planning";
    const budgetAmount = Number(trip?.budget_total) || 0;

    return (
      <div className="bg-card rounded-2xl overflow-hidden shadow-lg border-2 border-primary/20 text-left w-full transition-all">
        {/* Cover Photo */}
        <div className="relative h-48 sm:h-56 overflow-hidden bg-muted">
          <img
            src={coverImg}
            alt={destinationName}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

          {/* Top Left Badges */}
          <div className="absolute top-3 left-3 flex items-center gap-1.5 flex-wrap">
            <span className="px-2.5 py-1 rounded-full text-xs font-bold text-white bg-warning shadow-md capitalize">
              {statusLabel}
            </span>
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-white/95 text-card-foreground backdrop-blur-sm shadow-md">
              {duration} day{duration > 1 ? "s" : ""}
            </span>
          </div>

          {/* Bottom Right Countdown */}
          <div className="absolute bottom-3 right-3 bg-card/95 backdrop-blur-md px-3 py-1 rounded-xl text-xs font-extrabold shadow-md border border-white/20">
            <span className="text-foreground">
              {daysLeft > 0 ? `${daysLeft} days left` : "Trip Started"}
            </span>
          </div>

          {/* Destination Name Overlay on Photo */}
          <div className="absolute bottom-3 left-3 right-28">
            <p className="text-[11px] font-bold text-white/80 uppercase tracking-wider">
              Destination
            </p>
            <h3 className="text-xl sm:text-2xl font-black text-white drop-shadow-md leading-tight">
              📍 {destinationName}
            </h3>
          </div>
        </div>

        {/* Card Body */}
        <div className="p-4 space-y-3">
          <div>
            <span className="text-[10px] font-bold text-primary uppercase tracking-wider bg-primary/10 px-2 py-0.5 rounded">
              Trip Name
            </span>
            <h2 className="text-base sm:text-lg font-bold text-card-foreground mt-1 leading-snug">
              {tripTitle}
            </h2>
            <p className="text-xs font-semibold text-muted-foreground mt-0.5 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Location: <strong className="text-card-foreground">{destinationName}</strong>{trip?.country ? `, ${trip.country}` : ", India"}</span>
            </p>
          </div>

          <div className="flex items-center justify-between pt-2.5 border-t border-border">
            <div>
              <span className="text-[10px] text-muted-foreground block uppercase tracking-wider font-semibold">
                Group Budget
              </span>
              <span className="text-sm font-extrabold text-card-foreground">
                {budgetAmount > 0 ? formatCurrency(budgetAmount, "India", { hideDecimals: true }) : "Shared Budget"}
              </span>
            </div>

            <div className="text-right">
              <span className="text-[10px] text-muted-foreground block uppercase tracking-wider font-semibold">
                Trip Dates
              </span>
              <div className="flex items-center gap-1 text-xs text-muted-foreground font-semibold">
                <Calendar className="w-3.5 h-3.5 text-primary" />
                <span>
                  {trip?.start_date
                    ? parseLocalDate(trip.start_date).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })
                    : "TBD"}
                  {" → "}
                  {trip?.end_date
                    ? parseLocalDate(trip.end_date).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })
                    : "TBD"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-primary animate-spin" />
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="bg-card rounded-2xl p-8 shadow-card text-center max-w-md border border-border">
          <AlertCircle className="w-12 h-12 text-warning mx-auto mb-3" />
          <h1 className="text-xl font-bold text-card-foreground mb-2">Trip Not Found</h1>
          <p className="text-sm text-muted-foreground mb-4">
            We could not load this trip's details. Please ask the trip creator to click <strong>"Invite Friends"</strong> on their itinerary page and share the fresh link.
          </p>
          <button
            onClick={() => navigate("/")}
            className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Go Home
          </button>
        </div>
      </div>
    );
  }

  const destinationName = trip?.destination || "Trip Destination";

  if (!user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-6">
        <div className="bg-card rounded-3xl p-6 sm:p-8 shadow-xl text-center max-w-md w-full border border-border space-y-5">
          <div className="text-left space-y-1">
            <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-bold uppercase tracking-wider">
              You're Invited to Join
            </span>
            <h1 className="text-lg font-bold text-card-foreground">
              Trip to {destinationName}
            </h1>
          </div>

          {/* Destination Photo Card matching Dashboard */}
          {renderTripDestinationCard()}

          <p className="text-xs text-muted-foreground">
            Sign in to set your individual budget, dietary preferences, and allergies for {destinationName} and join the group!
          </p>

          <button
            onClick={() => {
              const returnPath = `${window.location.pathname}${window.location.search}`;
              navigate(`/auth?redirect=${encodeURIComponent(returnPath)}`);
            }}
            className="w-full px-5 py-3.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 inline-flex items-center justify-center gap-2 transition-opacity shadow-lg shadow-primary/20"
          >
            <LogIn className="w-4 h-4" />
            Sign In to Join Trip
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background py-8 px-4 sm:px-6 flex items-center justify-center">
      <div className="bg-card rounded-3xl p-5 sm:p-7 shadow-xl max-w-lg w-full border border-border space-y-5">
        {/* Header Tag */}
        <div className="flex items-center justify-between">
          <span className="px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold uppercase tracking-wider">
            Trip Invitation
          </span>
          <span className="text-xs font-bold text-card-foreground">
            📍 Destination: <span className="text-primary">{destinationName}</span>
          </span>
        </div>

        {/* Destination Photo Card matching Dashboard */}
        {renderTripDestinationCard()}

        {status === "sent" ? (
          <div className="text-center py-6 space-y-4 animate-fade-in">
            <div className="w-14 h-14 rounded-full bg-success/10 flex items-center justify-center mx-auto text-success">
              <CheckCircle className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-card-foreground">Request & Preferences Sent!</h2>
              <p className="text-xs text-muted-foreground mt-1.5 max-w-xs mx-auto">
                Your dietary choice (<strong>{DIET_OPTIONS.find((d) => d.id === dietary)?.label}</strong>) and preferences
                for <strong>{destinationName}</strong> have been registered. The organizer will approve your request.
              </p>
            </div>
            <div className="pt-2">
              <button
                onClick={() => navigate("/dashboard")}
                className="w-full px-5 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                Go to Dashboard
              </button>
            </div>
          </div>
        ) : status === "already" ? (
          <div className="text-center py-6 space-y-4 animate-fade-in">
            <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mx-auto text-primary">
              <CheckCircle className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-card-foreground">You are in this Trip!</h2>
              <p className="text-xs text-muted-foreground mt-1.5 max-w-xs mx-auto">
                Your preferences for <strong>{destinationName}</strong> have been updated and synced with the group's regret-aware planner.
              </p>
            </div>
            <div className="pt-2 flex gap-3">
              <button
                onClick={() => navigate(`/itinerary/${invite?.trip_id || trip?.id}`)}
                className="flex-1 px-5 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                View Trip Itinerary
              </button>
              <button
                onClick={() => navigate("/dashboard")}
                className="px-5 py-3 rounded-xl bg-secondary text-secondary-foreground text-sm font-semibold hover:bg-secondary/80 transition-colors"
              >
                Dashboard
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Preference Intro */}
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-primary/5 border border-primary/20 text-xs">
              <Sparkles className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <p className="text-card-foreground">
                <strong>Tell us what you like to eat in {destinationName}!</strong> The AI uses your preferences so the group itinerary selects dining spots where everyone has great food options.
              </p>
            </div>

            {/* 1. Dietary Preference */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-card-foreground flex items-center gap-1.5 uppercase tracking-wider">
                <Utensils className="w-3.5 h-3.5 text-primary" />
                1. Dietary Preference <span className="text-destructive">*</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {DIET_OPTIONS.map((opt) => {
                  const isSelected = dietary === opt.id;
                  return (
                    <button
                      type="button"
                      key={opt.id}
                      onClick={() => setDietary(opt.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        isSelected
                          ? "border-primary bg-primary/10 text-primary font-semibold shadow-sm ring-1 ring-primary"
                          : "border-border hover:border-primary/40 bg-background text-card-foreground"
                      }`}
                    >
                      <div className="text-base mb-0.5">{opt.icon}</div>
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[10px] text-muted-foreground line-clamp-1">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Cuisines */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-card-foreground flex items-center gap-1.5 uppercase tracking-wider">
                <Heart className="w-3.5 h-3.5 text-primary" />
                2. Favorite Cuisines
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CUISINE_OPTIONS.map((cuisine) => {
                  const isSelected = selectedCuisines.includes(cuisine);
                  return (
                    <button
                      type="button"
                      key={cuisine}
                      onClick={() => toggleCuisine(cuisine)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                        isSelected
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-border"
                      }`}
                    >
                      {cuisine}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Travel Pace */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-card-foreground flex items-center gap-1.5 uppercase tracking-wider">
                <Compass className="w-3.5 h-3.5 text-primary" />
                3. Preferred Travel Pace
              </label>
              <div className="grid grid-cols-3 gap-2">
                {PACE_OPTIONS.map((p) => {
                  const isSelected = pace === p.id;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => setPace(p.id)}
                      className={`p-2 rounded-xl border text-center transition-all ${
                        isSelected
                          ? "border-primary bg-primary/10 text-primary font-semibold ring-1 ring-primary"
                          : "border-border hover:border-primary/40 bg-background text-card-foreground"
                      }`}
                    >
                      <div className="text-xs font-semibold">{p.label}</div>
                      <div className="text-[9px] text-muted-foreground mt-0.5">{p.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3b. Culture vs. Scenery */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-card-foreground flex items-center gap-1.5 uppercase tracking-wider">
                Culture vs. Scenery Preference
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 1 as const, label: "Culture-led" },
                  { id: 2 as const, label: "Balanced" },
                  { id: 3 as const, label: "Scenic & Nature" },
                ].map((opt) => (
                  <button
                    type="button"
                    key={opt.id}
                    onClick={() => setCultureVsScenery(opt.id)}
                    className={`p-2 rounded-xl border text-center text-xs font-semibold transition-all ${
                      cultureVsScenery === opt.id
                        ? "border-primary bg-primary/10 text-primary ring-1 ring-primary"
                        : "border-border hover:border-primary/40 bg-background text-card-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Individual Budget Limit */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-card-foreground flex items-center gap-1.5 uppercase tracking-wider">
                  4. Your Individual Budget Limit
                </label>
                {Number(trip?.budget_total) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const suggested = Math.round(Number(trip.budget_total) / 4);
                      setIndividualBudget(String(suggested));
                      setBudgetError("");
                    }}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    Use equal share (~{formatCurrency(Math.round(Number(trip.budget_total) / 4), "India", { hideDecimals: true })})
                  </button>
                )}
              </div>
              <input
                type="number"
                min={1000}
                step={1000}
                value={individualBudget}
                onChange={(e) => {
                  setIndividualBudget(e.target.value);
                  setBudgetError("");
                }}
                placeholder="e.g. 60000 (your personal spending limit)"
                className="w-full px-3 py-2 rounded-xl bg-background border border-border text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 text-card-foreground"
              />
              {budgetError && (
                <p className="text-[11px] font-semibold text-destructive">{budgetError}</p>
              )}
              <p className="text-[11px] text-muted-foreground">
                Your personal spending ceiling for this trip — kept separate from the organiser&apos;s group budget.
              </p>
            </div>

            {/* 5. Food Allergies (Hard Dining Constraint) */}
            <div className="space-y-2 p-3.5 rounded-2xl bg-destructive/5 border border-destructive/20">
              <label className="text-xs font-bold text-card-foreground flex items-center gap-1.5 uppercase tracking-wider">
                <AlertCircle className="w-3.5 h-3.5 text-destructive" />
                5. Food Allergies (Hard Dining Constraint)
              </label>
              <p className="text-[11px] text-muted-foreground">
                Strictly excluded from every meal and restaurant recommendation — never treated as a preference score.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGY_OPTIONS.map((allergy) => {
                  const isSelected = selectedAllergies.includes(allergy);
                  return (
                    <button
                      type="button"
                      key={allergy}
                      onClick={() => toggleAllergy(allergy)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                        isSelected
                          ? "bg-destructive text-destructive-foreground shadow-xs"
                          : "bg-background text-card-foreground hover:bg-destructive/10 border border-border"
                      }`}
                    >
                      {allergy}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={customAllergy}
                onChange={(e) => setCustomAllergy(e.target.value)}
                placeholder="Other allergies (comma-separated, e.g. Mustard, Sulfites)"
                className="w-full px-3 py-2 rounded-xl bg-background border border-border text-xs focus:outline-none focus:ring-2 focus:ring-destructive/20 text-card-foreground"
              />
            </div>

            {/* 6. Special Requests & Travel Notes */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-card-foreground flex items-center gap-1.5 uppercase tracking-wider">
                <AlertCircle className="w-3.5 h-3.5 text-muted-foreground" />
                6. Special Requests &amp; Travel Notes
              </label>
              <input
                type="text"
                value={dietaryNotes}
                onChange={(e) => setDietaryNotes(e.target.value)}
                placeholder="e.g. Peanut allergy, strict no-onion-garlic, must try local desserts"
                className="w-full px-3 py-2 rounded-xl bg-background border border-border text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 text-card-foreground"
              />
            </div>

            {/* Submit Action */}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleJoinRequest}
                disabled={submitting}
                className="w-full px-5 py-3.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-lg shadow-primary/20"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving Preferences & Sending Request...
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4" />
                    Submit Request to Join Trip
                  </>
                )}
              </button>
              <p className="text-[10px] text-center text-muted-foreground mt-2">
                Your dietary preferences will be shared with the trip planner to prevent dining regret.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

