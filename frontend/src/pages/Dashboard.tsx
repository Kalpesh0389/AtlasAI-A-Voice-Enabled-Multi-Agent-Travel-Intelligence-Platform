import {
  Search,
  Mic,
  MicOff,
  Plus,
  MapPin,
  Calendar,
  Loader2,
  Users,
  User,
  Globe,
  Trash2,
  WifiOff,
  LogOut,
  Crown,
} from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { useAuth } from "@/hooks/useAuth";
import { useTrips } from "@/hooks/useTrips";
import { useState, useRef, useEffect } from "react";
import { useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import TravelMemory from "@/components/TravelMemory";
import TripCreationChat, { cleanDestinationName } from "@/components/TripCreationChat";
import { useOnlineStatus } from "@/hooks/useOfflineTrip";
import { getAllOfflineTrips } from "@/services/offlineTrip";
import { useLanguage } from "@/hooks/useLanguage";
import { useTimeGreeting } from "@/hooks/useTimeGreeting";
import { formatUserName } from "@/lib/greeting";

import destinationAgra from "@/assets/destination-agra.jpg";
import destinationGoa from "@/assets/destination-goa.jpg";
import destinationKerala from "@/assets/destination-kerala.jpg";
import travelBeach from "@/assets/travel-beach.jpg";
import travelBoat from "@/assets/travel-boat.jpg";
import travelOcean from "@/assets/travel-ocean.jpg";
import travelSummit from "@/assets/travel-summit.jpg";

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

const tripImages = [
  destinationAgra,
  destinationGoa,
  destinationKerala,
  travelBeach,
  travelBoat,
  travelOcean,
];

const tripTypes = [
  {
    value: "solo",
    label: "Solo Plan",
    icon: User,
    description: "Travel alone at your own pace",
  },
  {
    value: "group",
    label: "Group Plan",
    icon: Users,
    description: "Plan with friends & family",
  },
  {
    value: "random",
    label: "Meet Travelers",
    icon: Globe,
    description: "Match with random travelers",
  },
];

// Local date helpers to avoid UTC shift
function parseLocalDate(dateStr?: string | null): Date {
  if (!dateStr || typeof dateStr !== "string") return new Date();
  try {
    const clean = dateStr.split("T")[0].split(" ")[0];
    const parts = clean.split("-").map(Number);
    if (parts.length === 3 && parts.every((n) => !isNaN(n))) {
      return new Date(parts[0], parts[1] - 1, parts[2]);
    }
    const fallback = new Date(dateStr);
    return isNaN(fallback.getTime()) ? new Date() : fallback;
  } catch {
    return new Date();
  }
}

function daysBetween(start?: string | null, end?: string | null): number {
  if (!start || !end) return 1;
  try {
    const s = parseLocalDate(start);
    const e = parseLocalDate(end);
    const diff = Math.round((e.getTime() - s.getTime()) / 86400000);
    return isNaN(diff) || diff <= 0 ? 1 : diff;
  } catch {
    return 1;
  }
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data: trips = [], isLoading } = useTrips();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const [showNewTrip, setShowNewTrip] = useState(false);
  const [selectedTripType, setSelectedTripType] = useState("solo");
  const isOnline = useOnlineStatus();
  const [offlineTripIds, setOfflineTripIds] = useState<Set<string>>(new Set());

  // Auto-open trip creation when navigated with ?newTrip=true or state
  useEffect(() => {
    if (
      searchParams.get("newTrip") === "true" ||
      (location.state as any)?.openNewTrip
    ) {
      setShowNewTrip(true);
      // Clean up query param
      const newParams = new URLSearchParams(searchParams);
      newParams.delete("newTrip");
      setSearchParams(newParams, { replace: true });
    }
  }, [searchParams, location.state]);

  // Global event listener for instant open
  useEffect(() => {
    const handleOpenNewTrip = () => {
      setShowNewTrip(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    };
    window.addEventListener("open-new-trip", handleOpenNewTrip);
    return () => window.removeEventListener("open-new-trip", handleOpenNewTrip);
  }, []);

  // Load offline-saved trip IDs on mount
  useEffect(() => {
    getAllOfflineTrips().then((data) => {
      setOfflineTripIds(new Set(data.map((d) => d.tripId)));
    });
  }, []);

  const timeGreeting = useTimeGreeting();
  const rawUserName =
    user?.user_metadata?.name ||
    user?.user_metadata?.full_name ||
    user?.email?.split("@")[0] ||
    "Traveler";
  const userName = formatUserName(rawUserName);

  const upcomingTrips = (trips || []).filter(
    (t) =>
      t &&
      t.start_date &&
      parseLocalDate(t.start_date) > new Date() &&
      t.status !== "completed",
  );

  const getDaysLeft = (dateStr?: string | null) => {
    if (!dateStr) return 0;
    try {
      const target = parseLocalDate(dateStr);
      const now = new Date();
      // Normalize "now" to start of local day for accurate day count
      const todayStart = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
      );
      const diff = target.getTime() - todayStart.getTime();
      return Math.max(0, Math.ceil(diff / 86400000));
    } catch {
      return 0;
    }
  };

  const getTripDuration = (startDate?: string | null, endDate?: string | null) => {
    if (!startDate || !endDate) return 1;
    const days = daysBetween(startDate, endDate);
    return days > 0 ? days : 1;
  };

  const handleDeleteTrip = async (
    tripId: string,
    tripName: string,
    organizerId: string,
    e: React.MouseEvent,
  ) => {
    e.stopPropagation();
    if (organizerId !== user?.id) {
      toast({
        title: "Permission Denied 🚫",
        description: "Only the main trip creator can delete this trip.",
        variant: "destructive",
      });
      return;
    }
    if (!confirm(`Delete "${tripName}"? This trip will be permanently removed for you and all group members.`)) return;
    try {
      // 1. Clean up associated memberships, invites, and join requests
      await supabase.from("trip_memberships").delete().eq("trip_id", tripId);
      await supabase.from("trip_join_requests").delete().eq("trip_id", tripId);
      await supabase.from("trip_invites").delete().eq("trip_id", tripId);

      // 2. Delete main trip record
      const { error } = await supabase.from("trips").delete().eq("id", tripId);
      if (error) throw error;

      // 3. Purge from local joined cache
      if (user) {
        try {
          const cacheKey = `atlas_joined_trips_${user.id}`;
          const localList = JSON.parse(localStorage.getItem(cacheKey) || "[]");
          localStorage.setItem(cacheKey, JSON.stringify(localList.filter((t: any) => t.id !== tripId)));
        } catch (e) {
          /* ignore */
        }
      }

      toast({
        title: "Trip deleted 🗑️",
        description: `"${tripName}" has been removed for everyone.`,
      });
      queryClient.invalidateQueries({ queryKey: ["trips"] });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleLeaveTrip = async (
    tripId: string,
    tripName: string,
    e: React.MouseEvent,
  ) => {
    e.stopPropagation();
    if (!user) return;
    if (!confirm(`Leave "${tripName}"? You will be removed from this group trip.`)) return;
    try {
      await supabase
        .from("trip_memberships")
        .delete()
        .eq("trip_id", tripId)
        .eq("user_id", user.id);

      await supabase
        .from("trip_join_requests")
        .delete()
        .eq("trip_id", tripId)
        .eq("user_id", user.id);

      try {
        const cacheKey = `atlas_joined_trips_${user.id}`;
        const localList = JSON.parse(localStorage.getItem(cacheKey) || "[]");
        localStorage.setItem(cacheKey, JSON.stringify(localList.filter((t: any) => t.id !== tripId)));
      } catch (e) {
        /* ignore */
      }

      toast({
        title: "Left trip 👋",
        description: `You have left "${tripName}".`,
      });
      queryClient.invalidateQueries({ queryKey: ["trips"] });
    } catch (error: any) {
      toast({
        title: "Error leaving trip",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 lg:gap-6 p-4 lg:p-6 min-h-screen w-full">
      <div className="flex-1 space-y-4 lg:space-y-6 min-w-0">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl lg:text-2xl font-bold text-foreground transition-all duration-300">
                {timeGreeting.greeting}, {userName} {timeGreeting.emoji}
              </h1>
              {/* Global online/offline indicator */}
              {!isOnline && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-warning/10 text-warning border border-warning/20">
                  <WifiOff className="w-3 h-3" />
                  Offline Mode
                </span>
              )}
            </div>
            <p className="text-muted-foreground text-sm mt-0.5 transition-all duration-300">
              {isOnline
                ? timeGreeting.subtitle
                : "Viewing cached data — some features unavailable offline"}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative flex-1 sm:flex-none">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder={`${t("search")} destinations...`}
                className="pl-10 pr-4 py-2.5 rounded-xl bg-card border border-border text-sm w-full sm:w-56 lg:w-64 focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-card"
              />
            </div>
          </div>
        </div>

        {/* New Trip Button */}
        {!showNewTrip && (
          <button
            onClick={() => setShowNewTrip(true)}
            className="flex items-center gap-2 px-5 py-3 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-90 transition-opacity shadow-card"
          >
            <Plus className="w-4 h-4" />
            {t("createTrip")}
          </button>
        )}

        {/* Interactive Trip Creation */}
        {showNewTrip && (
          <div className="space-y-4 animate-fade-in">
            {/* Trip Type Selector */}
            <div className="bg-card rounded-2xl p-4 shadow-card">
              <p className="text-sm font-medium text-card-foreground mb-3">
                Choose your travel style
              </p>
              <div className="grid grid-cols-3 gap-3">
                {tripTypes.map((type) => {
                  const Icon = type.icon;
                  return (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => setSelectedTripType(type.value)}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        selectedTripType === type.value
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/30 bg-background"
                      }`}
                    >
                      <Icon
                        className={`w-5 h-5 mb-1.5 ${selectedTripType === type.value ? "text-primary" : "text-muted-foreground"}`}
                      />
                      <p
                        className={`text-sm font-semibold ${selectedTripType === type.value ? "text-primary" : "text-card-foreground"}`}
                      >
                        {type.label}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {type.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Chat-based creation */}
            <TripCreationChat
              key={selectedTripType}
              onClose={() => setShowNewTrip(false)}
              tripType={selectedTripType}
            />
          </div>
        )}

        {/* Trips */}
        <div>
          <div className="flex items-center justify-between mb-3 lg:mb-4">
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                {t("myTrips")}
              </h2>
              <p className="text-sm text-muted-foreground">
                {trips.length === 0
                  ? `${t("create")} your first ${t("trip")} to get started!`
                  : `${trips.length} ${trips.length !== 1 ? t("trips") : t("trip")} planned`}
              </p>
            </div>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : trips.length === 0 ? (
            <div className="bg-card rounded-2xl p-8 text-center shadow-card">
              <MapPin className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <h3 className="font-semibold text-card-foreground">
                {t("noResults")}
              </h3>
              <p className="text-sm text-muted-foreground mt-1">
                {t("create")} your first {t("trip")} to start planning!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:gap-4">
              {(trips || []).map((trip, idx) => {
                if (!trip || !trip.id) return null;
                const duration = getTripDuration(
                  trip.start_date,
                  trip.end_date,
                );
                const daysLeft = getDaysLeft(trip.start_date);
                const cleanDest = cleanDestinationName(trip.destination || "") || trip.destination || "Destination";
                let displayName = trip.name || `${cleanDest} Trip`;
                if (
                  typeof displayName === "string" &&
                  (displayName.toLowerCase().includes("i want to") ||
                  displayName.toLowerCase().includes("persons") ||
                  displayName.toLowerCase().includes("travel goa") ||
                  displayName.length > 40)
                ) {
                  displayName = `${cleanDest} Trip`;
                }

                return (
                  <div
                    key={trip.id}
                    onClick={() => navigate(`/itinerary/${trip.id}`)}
                    className="bg-card rounded-2xl overflow-hidden shadow-card hover:shadow-elevated transition-shadow cursor-pointer group"
                  >
                    <div className="relative h-28 sm:h-32 overflow-hidden">
                      <img
                        src={getTripCoverImage(cleanDest, trip.image_url)}
                        alt={cleanDest}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent" />
                      <div className="absolute bottom-3 right-3 bg-card/90 backdrop-blur-sm px-2.5 py-1 rounded-lg text-xs font-semibold">
                        <span className="text-foreground">
                          {daysLeft > 0 ? `${daysLeft} days left` : "Started"}
                        </span>
                      </div>
                      <div className="absolute top-3 left-3 flex gap-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold text-primary-foreground ${
                            trip.status === "planning"
                              ? "bg-warning"
                              : trip.status === "booked"
                                ? "bg-success"
                                : trip.status === "ongoing"
                                  ? "bg-primary"
                                  : "bg-muted-foreground"
                          }`}
                        >
                          {trip.status}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-card/80 text-card-foreground backdrop-blur-sm">
                          {duration} day{duration > 1 ? "s" : ""}
                        </span>
                        {/* Offline saved badge */}
                        {offlineTripIds.has(trip.id) && (
                          <span className="flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-success/80 text-white backdrop-blur-sm">
                            <WifiOff className="w-2.5 h-2.5" />
                            Offline
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h3 className="font-semibold text-card-foreground text-sm truncate">
                            {displayName}
                          </h3>
                          {trip.organizer_id === user?.id ? (
                            <span
                              className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-primary/10 text-primary shrink-0 flex items-center gap-0.5"
                              title="You are the trip creator"
                            >
                              <Crown className="w-2.5 h-2.5" />
                              Creator
                            </span>
                          ) : (
                            <span
                              className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-secondary text-muted-foreground shrink-0 flex items-center gap-0.5"
                              title="You joined this trip"
                            >
                              <Users className="w-2.5 h-2.5" />
                              Member
                            </span>
                          )}
                        </div>
                        {trip.organizer_id === user?.id ? (
                          <button
                            onClick={(e) =>
                              handleDeleteTrip(
                                trip.id,
                                displayName,
                                trip.organizer_id,
                                e,
                              )
                            }
                            className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors shrink-0"
                            title="Delete trip (Creator only)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            onClick={(e) =>
                              handleLeaveTrip(trip.id, displayName, e)
                            }
                            className="p-1.5 rounded-lg hover:bg-warning/10 text-muted-foreground hover:text-warning transition-colors shrink-0"
                            title="Leave group trip"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        {cleanDest}
                        {trip.country ? `, ${trip.country}` : ""}
                      </p>
                      <div className="flex items-center justify-between mt-3">
                        <div className="flex items-center gap-1">
                          <span className="text-sm font-bold text-card-foreground">
                            {formatCurrency(
                              Number(trip.budget_total),
                              trip.country ?? "India",
                            )}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Calendar className="w-3 h-3" />
                          {trip.start_date
                            ? parseLocalDate(trip.start_date).toLocaleDateString(
                                "en-US",
                                { day: "numeric", month: "short" },
                              )
                            : "Flexible"}
                          {" → "}
                          {trip.end_date
                            ? parseLocalDate(trip.end_date).toLocaleDateString(
                                "en-US",
                                { day: "numeric", month: "short" },
                              )
                            : "Flexible"}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Panel */}
      <div className="w-full lg:w-[320px] xl:w-[340px] shrink-0 space-y-4 lg:space-y-6">
        {/* Quick Stats */}
        <div className="bg-card rounded-2xl p-4 lg:p-5 shadow-card">
          <h3 className="font-semibold text-card-foreground mb-3 lg:mb-4">
            {t("quickStats")}
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 lg:gap-4">
            <div className="text-center p-3 rounded-xl bg-primary/5">
              <p className="text-xl lg:text-2xl font-bold text-primary">
                {trips.length}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t("trips")}
              </p>
            </div>
            <div className="text-center p-3 rounded-xl bg-success/10">
              <p className="text-xl lg:text-2xl font-bold text-foreground">
                {upcomingTrips.length}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t("upcoming")}
              </p>
            </div>
            <div className="text-center p-3 rounded-xl bg-warning/10">
              <p className="text-base lg:text-lg font-bold text-foreground">
                {trips.length > 0
                  ? formatCurrency(
                      trips.reduce(
                        (sum, trip) => sum + Number(trip?.budget_total || 0),
                        0,
                      ),
                      trips[0]?.country ?? "India",
                    )
                  : "₹0"}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t("budget")}
              </p>
            </div>
            <div className="text-center p-3 rounded-xl bg-accent/10">
              <p className="text-xl lg:text-2xl font-bold text-foreground">
                {new Set((trips || []).filter((t) => t?.destination).map((trip) => trip.destination)).size}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t("destinations")}
              </p>
            </div>
          </div>
        </div>

        {/* Upcoming Trip Preview */}
        {upcomingTrips.length > 0 && upcomingTrips[0] && (
          <div className="bg-card rounded-2xl p-4 lg:p-5 shadow-card">
            <h3 className="font-semibold text-card-foreground mb-3">
              {t("nextTrip")}
            </h3>
            <div className="space-y-3">
              <div>
                <p className="text-sm font-semibold text-card-foreground">
                  {upcomingTrips[0].name || "Upcoming Trip"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {upcomingTrips[0].destination || "Destination"}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 lg:gap-3">
                <div className="text-center">
                  <p className="text-xs text-muted-foreground">{t("budget")}</p>
                  <p className="text-sm font-bold text-card-foreground">
                    {formatCurrency(
                      Number(upcomingTrips[0].budget_total || 0),
                      upcomingTrips[0].country ?? "India",
                    )}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground">
                    {t("duration")}
                  </p>
                  <p className="text-sm font-bold text-card-foreground">
                    {getTripDuration(
                      upcomingTrips[0].start_date,
                      upcomingTrips[0].end_date,
                    )}{" "}
                    days
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground">
                    {t("daysLeft")}
                  </p>
                  <p className="text-sm font-bold text-card-foreground">
                    {getDaysLeft(upcomingTrips[0].start_date)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Travel Memory */}
        <TravelMemory />
      </div>
    </div>
  );
}
